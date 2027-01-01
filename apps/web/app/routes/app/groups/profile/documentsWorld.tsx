import type {
  DocumentKind,
  DocumentMime,
  FileAudience,
  FileNoteSubject,
  FileOwner,
  FileText,
  GroupFileAudiences,
  StoredDocumentKind,
} from "@caretook/data/domain";
import type { GroupRole } from "../../../../../test/fixtures";

import {
  audienceChoices,
  defaultAudienceFor,
  DOCUMENT_KINDS,
  fileOwnerColumns,
  fileOwnerKey,
  fileVisibleTo,
  NOTE_FILE_KIND,
  ENTRY_FILE_KIND,
  DISTURBING_REASON_MAX,
  GROUP_STORAGE_LIMIT,
  isImageMime,
  MAX_SEALED_BYTES,
  PENDING_HOLD_MINUTES,
  PERSON_STORAGE_LIMIT,
} from "@caretook/data/domain";
import { isWriterRole } from "@caretook/data/permissions";
import {
  FILE_AAD,
  newFileKey,
  PREVIEW_AAD,
  seal,
  toBase64Url,
  wrapFileKey,
} from "~/lib/documents/documentFile";
import { refusal } from "../../../../../test/api";
import { newId, recipientDocument, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";

// The documents' stand-in server for the profile's component tests (as
// `profileWorld` holds the rest): the group's key, the `documents.*` calls
// with their role rules, and an in-memory file store behind the upload and
// download links. Files are really sealed with the device's envelope, so a
// test that shows a preview has decrypted it. Fictional images and PDFs only.

/** Links point here; `installFileStore` answers them (the origin is never reached). */
export const STORE_ORIGIN = "https://files.example.test";
/** The stand-in's group key (the real one is random, held by the key seam). */
export const GROUP_KEY = new Uint8Array(32).fill(7);
const LINK_SECONDS = 600;
/** How long `begin` holds a pending row for its adder's repeat, as the server does. */
const HOLD_MS = PENDING_HOLD_MINUTES * 60 * 1000;

export type StoredDocument = {
  id: string;
  kind: StoredDocumentKind;
  /** The entry a file of kind `entry` is on. */
  entryId: string | null;
  /** The record a file of kind `note` is on. */
  noteOf: { subject: FileNoteSubject; id: string } | null;
  name: string;
  mime: DocumentMime;
  fileBytes: number;
  previewBytes: number | null;
  fileKey: string;
  previewKey: string | null;
  wrappedKey: string;
  state: "pending" | "ready";
  /** Set, the picture is marked disturbing for this reason. */
  disturbingReason: string | null;
  deletedAt: string | null;
  createdBy: string;
  /** Who last changed it: a removed one's remover. */
  updatedBy?: string;
  /** Who can see it (FILE_AUDIENCES). */
  audience: FileAudience;
  /** The id its file and preview were sealed under, when not its own (`sealedIdOf`). */
  sealedAs: string | null;
  /** When `begin` made it (ms); past `PENDING_HOLD_MINUTES` its bytes no longer count. */
  begunAt?: number;
};

/**
 * What the stand-in holds: the documents' rows and the sealed objects by
 * storage key. `refusePuts`: the HTTP status every upload is answered with,
 * nothing stored (unset, uploads are taken). `entries`: the notes and events
 * an Easy helper's file is checked against, by creator (unset, none).
 * `audiences`: the group's starting audiences (its columns' defaults unless a test sets them).
 */
export type DocumentStore = {
  documents: StoredDocument[];
  objects: Map<string, Uint8Array<ArrayBuffer>>;
  refusePuts?: number;
  /** The texts sent beside the documents, by id. */
  texts?: Map<string, FileText>;
  /** The group's search takes no more words. */
  textFull?: boolean;
  entries?: { id: string; createdBy: string }[];
  audiences: GroupFileAudiences;
};
export const newDocumentStore = (): DocumentStore => ({
  documents: [],
  objects: new Map(),
  audiences: { documentAudience: "writers", entryFileAudience: "everyone" },
});

/**
 * A small drawn JPEG (fictional: two coloured blocks). Encoded at once by
 * `toDataURL`: Chromium starts a `toBlob` encode in the page's idle time, and a
 * tab given none (one of two headless tabs at once, as in CI) waits a second
 * for it, every file a test seals.
 */
export const drawnJpeg = (width = 64, height = 40): Promise<Uint8Array<ArrayBuffer>> => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D canvas");
  context.fillStyle = "#3a7";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#a37";
  context.fillRect(0, 0, width / 2, height / 2);
  const url = canvas.toDataURL("image/jpeg");
  if (!url.startsWith("data:image/jpeg;base64,")) throw new Error("Could not draw a JPEG");
  return Promise.resolve(Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0)));
};

/** A few bytes that sniff as a PDF. */
export const tinyPdf = () =>
  new TextEncoder().encode(
    "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n",
  );

/** A document to seal into the store: a drawn JPEG with its preview unless it says otherwise. */
export type SeededDocument = {
  id?: string;
  kind?: StoredDocumentKind;
  /** The entry it is on (with kind `entry`). */
  entryId?: string;
  /** The record it is on (with kind `note`). */
  noteOf?: StoredDocument["noteOf"];
  name?: string;
  mime?: DocumentMime;
  /** The plain file (default: a drawn JPEG, or a tiny PDF for `application/pdf`). */
  bytes?: Uint8Array<ArrayBuffer>;
  /** The plain preview (default: a drawn JPEG for an image, none for a PDF). */
  preview?: Uint8Array<ArrayBuffer> | null;
  state?: StoredDocument["state"];
  disturbingReason?: string | null;
  deletedAt?: string | null;
  /** Who removed it. */
  updatedBy?: string;
  audience?: FileAudience;
  /** Seal its file and preview under this id instead of its own, as a copy sharing another's stored bytes. */
  sealedAs?: string;
};

/** The document sealed as the device seals it (under `sealedAs` when given), its objects put in the store. */
export const sealDocument = async (store: DocumentStore, seed: SeededDocument = {}) => {
  const id = seed.id ?? newId();
  const mime = seed.mime ?? "image/jpeg";
  const pdf = mime === "application/pdf";
  const fileKey = newFileKey();
  const plain = seed.bytes ?? (pdf ? tinyPdf() : await drawnJpeg(320, 200));
  const plainPreview = seed.preview === undefined ? (pdf ? null : await drawnJpeg()) : seed.preview;
  const sealedId = seed.sealedAs ?? id;
  const file = await seal(fileKey, plain, FILE_AAD(sealedId));
  const preview = plainPreview ? await seal(fileKey, plainPreview, PREVIEW_AAD(sealedId)) : null;
  const stored: StoredDocument = {
    id,
    kind: seed.kind ?? "directive",
    entryId: seed.entryId ?? null,
    noteOf: seed.noteOf ?? null,
    name: seed.name ?? "DNR 2026",
    mime,
    fileBytes: file.byteLength,
    previewBytes: preview?.byteLength ?? null,
    fileKey: `file-${id}`,
    previewKey: preview ? `preview-${id}` : null,
    wrappedKey: await wrapFileKey(GROUP_KEY, fileKey, id),
    state: seed.state ?? "ready",
    disturbingReason: seed.disturbingReason ?? null,
    deletedAt: seed.deletedAt ?? null,
    createdBy: TEST_USER.id,
    ...(seed.updatedBy && { updatedBy: seed.updatedBy }),
    audience: seed.audience ?? "everyone",
    sealedAs: seed.sealedAs ?? null,
  };
  store.objects.set(stored.fileKey, file);
  if (preview && stored.previewKey) store.objects.set(stored.previewKey, preview);
  return stored;
};

/** The device's rows for the documents it is sent: ready ones the role sees (deleted ones with their stamp). */
export const documentRows = (store: DocumentStore, role: GroupRole) =>
  store.documents
    .filter((d) => d.state === "ready" && fileVisibleTo(d, role))
    .map(({ begunAt: _begunAt, noteOf, ...d }) =>
      recipientDocument({ ...d, ...fileOwnerColumns(ownerOf({ entryId: d.entryId, noteOf })) }),
    );

/** What a stored document is on; null for the profile's. */
const ownerOf = ({ entryId, noteOf }: Pick<StoredDocument, "entryId" | "noteOf">): FileOwner | null => {
  if (entryId) return { entryId };
  return noteOf ? { noteOf } : null;
};

type Input = Record<string, unknown>;

/** The `documents.*` procedures, answering as the service does for `role`. */
export const documentHandlers = (store: DocumentStore, role: GroupRole, push: () => Promise<void>) => {
  const find = (input: unknown) => store.documents.find((d) => d.id === (input as Input).id);
  const visible = (input: unknown) => {
    const found = find(input);
    return found && fileVisibleTo(found, role) ? found : undefined;
  };
  /** Ready, or begun within the hold. */
  const held = (d: StoredDocument) => d.state === "ready" || Date.now() - (d.begunAt ?? 0) < HOLD_MS;
  /** The bytes of every document held and not removed, file and preview: what the limits count. */
  const liveBytes = () =>
    store.documents
      .filter((d) => !d.deletedAt && held(d))
      .reduce((sum, d) => sum + d.fileBytes + (d.previewBytes ?? 0), 0);
  const writers = () => (isWriterRole(role) ? null : refusal("documentService:notAllowed"));
  const apiDocument = (d: StoredDocument) => ({
    id: d.id,
    groupId: TEST_GROUP.id,
    kind: d.kind,
    name: d.name,
    mime: d.mime,
    fileBytes: d.fileBytes,
    previewBytes: d.previewBytes,
    wrappedKey: d.wrappedKey,
    state: d.state,
    deletedAt: d.deletedAt,
    audience: d.audience,
  });
  return {
    "documents.groupKey": () => ({
      key: toBase64Url(GROUP_KEY),
    }),
    "documents.links": (input: unknown) => {
      installFileStore(store);
      const found = visible(input);
      if (!found || found.state !== "ready") return refusal("documentService:notFound");
      return {
        fileUrl: `${STORE_ORIGIN}/${found.fileKey}`,
        previewUrl: found.previewKey ? `${STORE_ORIGIN}/${found.previewKey}` : null,
        expiresIn: LINK_SECONDS,
      };
    },
    "documents.previewLinks": (input: unknown) => {
      installFileStore(store);
      const previews = (input as { ids: string[] }).ids.flatMap((id) => {
        const found = visible({ id });
        return found?.state === "ready" && found.previewKey && !found.deletedAt
          ? [{ id, previewUrl: `${STORE_ORIGIN}/${found.previewKey}` }]
          : [];
      });
      return { previews, expiresIn: LINK_SECONDS };
    },
    "documents.begin": (input: unknown) => {
      installFileStore(store);
      const v = input as Input &
        Omit<
          StoredDocument,
          | "kind"
          | "entryId"
          | "noteOf"
          | "fileKey"
          | "previewKey"
          | "state"
          | "disturbingReason"
          | "deletedAt"
          | "createdBy"
          | "audience"
          | "sealedAs"
        > & {
          audience?: FileAudience;
          kind: StoredDocumentKind;
          entryId?: string;
          noteOf?: StoredDocument["noteOf"];
        };
      // A file of a note or event is added by whoever may change it: writers, or an Easy helper on one
      // they created. The profile's by writers.
      const entryFile = v.kind === ENTRY_FILE_KIND;
      const ownEntry = store.entries?.some((e) => e.id === v.entryId && e.createdBy === TEST_USER.id);
      const refused = entryFile && role === "easy_helper" && ownEntry ? null : writers();
      if (refused) return refused;
      const owner = ownerOf({ entryId: v.entryId ?? null, noteOf: v.noteOf ?? null });
      if (
        entryFile !== !!v.entryId ||
        (v.kind === NOTE_FILE_KIND) !== !!v.noteOf ||
        (!owner && !DOCUMENT_KINDS.includes(v.kind as DocumentKind))
      )
        return refusal("documentService:invalid");
      // A picked audience must be one the adder may give the kind; none, the group's start for it.
      if (v.audience && !audienceChoices(v.kind, role).includes(v.audience))
        return refusal("documentService:audienceNotAllowed");
      const audience = v.audience ?? defaultAudienceFor(v.kind, store.audiences, role);
      if (!audience) return refusal("documentService:audienceNotAllowed");
      if (v.fileBytes > MAX_SEALED_BYTES || (v.previewBytes ?? 0) > MAX_SEALED_BYTES)
        return refusal("documentService:tooLarge");
      // A repeat of the adder's own pending row, every field the same, gets fresh links; past the hold, held anew.
      const full = () => liveBytes() + v.fileBytes + (v.previewBytes ?? 0) > GROUP_STORAGE_LIMIT;
      const before = find(input);
      if (before) {
        const same =
          before.createdBy === TEST_USER.id &&
          before.state === "pending" &&
          !before.deletedAt &&
          before.kind === v.kind &&
          fileOwnerKey(ownerOf(before)) === fileOwnerKey(owner) &&
          before.name === v.name &&
          before.mime === v.mime &&
          before.fileBytes === v.fileBytes &&
          before.previewBytes === (v.previewBytes ?? null) &&
          before.wrappedKey === v.wrappedKey &&
          (!v.audience || before.audience === v.audience);
        if (!same) return refusal("documentService:exists");
        if (!held(before)) {
          if (full()) return refusal("documentService:groupFull");
          before.begunAt = Date.now();
        }
        return {
          document: apiDocument(before),
          fileUploadUrl: `${STORE_ORIGIN}/${before.fileKey}`,
          previewUploadUrl: before.previewKey ? `${STORE_ORIGIN}/${before.previewKey}` : null,
          uploadHeaders: {},
        };
      }
      if (full()) return refusal("documentService:groupFull");
      const stored: StoredDocument = {
        id: v.id,
        kind: v.kind,
        entryId: v.entryId ?? null,
        noteOf: v.noteOf ?? null,
        name: v.name,
        mime: v.mime,
        fileBytes: v.fileBytes,
        previewBytes: v.previewBytes ?? null,
        fileKey: `file-${v.id}`,
        previewKey: v.previewBytes ? `preview-${v.id}` : null,
        wrappedKey: v.wrappedKey,
        state: "pending",
        disturbingReason: null,
        deletedAt: null,
        createdBy: TEST_USER.id,
        audience,
        sealedAs: null,
        begunAt: Date.now(),
      };
      store.documents.push(stored);
      return {
        document: apiDocument(stored),
        fileUploadUrl: `${STORE_ORIGIN}/${stored.fileKey}`,
        previewUploadUrl: stored.previewKey ? `${STORE_ORIGIN}/${stored.previewKey}` : null,
        uploadHeaders: {},
      };
    },
    "documents.confirm": async (input: unknown) => {
      const found = find(input);
      if (!found) return refusal("documentService:notFound");
      const sizes = [
        [found.fileKey, found.fileBytes],
        [found.previewKey, found.previewBytes],
      ] as const;
      const matches = sizes.every(([key, bytes]) =>
        key ? store.objects.get(key)?.byteLength === bytes : true,
      );
      if (!matches) {
        store.documents = store.documents.filter((d) => d !== found);
        return refusal("documentService:sizeMismatch");
      }
      found.state = "ready";
      await push();
      return apiDocument(found);
    },
    "documents.setText": (input: unknown) => {
      const found = find(input);
      if (!found || found.state !== "ready") return refusal("documentService:notFound");
      if (store.textFull) return refusal("documentService:textFull");
      const { id, first, ...text } = input as { id: string; first?: boolean } & FileText;
      store.texts ??= new Map();
      if (!first || !store.texts.has(id)) store.texts.set(id, text);
      return { id };
    },
    "documents.remove": async (input: unknown) => {
      const refused = writers();
      const found = visible(input);
      if (refused) return refused;
      if (!found) return refusal("documentService:notFound");
      found.deletedAt = new Date().toISOString();
      await push();
      return { id: found.id };
    },
    "documents.restore": async (input: unknown) => {
      const refused = writers();
      const found = visible(input);
      if (refused) return refused;
      if (!found) return refusal("documentService:notFound");
      found.deletedAt = null;
      await push();
      return apiDocument(found);
    },
    "documents.update": async (input: unknown) => {
      const v = input as Input & { name?: string; disturbingReason?: string | null; audience?: FileAudience };
      const found = visible(input);
      // An entry's file is changed by whoever may change the entry: writers, or an Easy helper on one they
      // created. The profile's by writers.
      const ownEntry = store.entries?.some((e) => e.id === found?.entryId && e.createdBy === TEST_USER.id);
      const refused =
        found?.kind === ENTRY_FILE_KIND && role === "easy_helper" && ownEntry ? null : writers();
      if (refused) return refused;
      if (!found || found.state !== "ready" || found.deletedAt) return refusal("documentService:notFound");
      const reason = typeof v.disturbingReason === "string" ? v.disturbingReason.trim() : v.disturbingReason;
      if (reason !== undefined && reason !== null) {
        if (!isImageMime(found.mime)) return refusal("documentService:notImage");
        if (!reason || reason.length > DISTURBING_REASON_MAX) return refusal("documentService:invalid");
      }
      if (v.audience && !audienceChoices(found.kind, role).includes(v.audience))
        return refusal("documentService:audienceNotAllowed");
      if (v.audience) found.audience = v.audience;
      if (v.name !== undefined) found.name = v.name.trim();
      if (reason !== undefined) found.disturbingReason = reason;
      await push();
      return {
        id: found.id,
        name: found.name,
        disturbingReason: found.disturbingReason,
        audience: found.audience,
      };
    },
    "documents.myUsage": () => ({ bytes: liveBytes(), limit: PERSON_STORAGE_LIMIT }),
    "documents.usage": () => {
      const bytes = liveBytes();
      return {
        group: { bytes, limit: GROUP_STORAGE_LIMIT },
        person: { bytes, limit: PERSON_STORAGE_LIMIT },
      };
    },
  };
};

/** The stores a `window.fetch` answers for, newest last (none: the device's own). */
const answering = new WeakMap<typeof fetch, readonly DocumentStore[]>();

const owns = (store: DocumentStore, key: string) =>
  store.documents.some((d) => d.fileKey === key || d.previewKey === key);

/**
 * Answer the links' PUT and GET from the store's objects, in front of the
 * device's own fetch (until the device closes and puts it back). Once per
 * device and store: the calls that hand out links do it, so it is in place
 * before any link is used. A test can end with a preview's `previewLinks` call still
 * on its way, whose answer then puts that test's store in front of the next
 * device: each store takes only its own documents' keys, so the next test's
 * uploads still reach theirs.
 */
const installFileStore = (store: DocumentStore) => {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- only compared, and called through `bind` below
  const current = window.fetch;
  const others = answering.get(current) ?? [];
  if (others.includes(store)) return;
  const inner = current.bind(window);
  const wrapper: typeof fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith(`${STORE_ORIGIN}/`)) return inner(input, init);
    const key = url.slice(STORE_ORIGIN.length + 1);
    if (!owns(store, key) && others.some((other) => owns(other, key))) return inner(input, init);
    const request = new Request(input, init);
    if (request.method === "PUT") {
      if (store.refusePuts) return new Response(null, { status: store.refusePuts });
      store.objects.set(key, new Uint8Array(await request.arrayBuffer()));
      return new Response(null, { status: 200 });
    }
    const bytes = store.objects.get(key);
    return bytes ? new Response(bytes) : new Response(null, { status: 404 });
  };
  window.fetch = wrapper;
  answering.set(wrapper, [...others, store]);
};
