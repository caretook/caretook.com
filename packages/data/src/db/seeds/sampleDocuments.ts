import type { RecipientDocumentInsert } from "../schema";
import type { SampleFile } from "./sampleFiles";

import { createHash } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { SYSTEM_USER } from "../../constants";
import { FILE_AAD, MAX_FILE_BYTES, PREVIEW_AAD, seal, wrapFileKey } from "../../domain/documents";
import { asLocalFileStore, fileStore, writeLocal } from "../../files";
import { isError } from "../../errors";
import { documentService } from "../../services";
import { getDb } from "../client";
import { recipientDocumentSchema, userSchema } from "../schema";
import { DEV_GROUP_ID, DEV_RECIPIENT_ID } from "./careGroups";
import { SAMPLE_FILES } from "./sampleFiles";
import { SEED_ENTRIES, entryId } from "./timelineEntries";

// The made-up sample files in "All the bells and whistles": each listed file is fetched
// from the public picture store, checked against its hash, sealed as a device would
// (a file key per file, the bytes sealed with it, the key wrapped by the group's key and
// the document id) and stored under a fixed store key, and its row is written with a fixed
// id. A second run finds both and writes nothing. Everything about a file derives from its
// name, so a rerun seals the same file key.

/** The slots that sit on a seeded note: the note's text starts as given. */
const NOTE_SLOTS: Record<string, string> = {
  "note-pill-organiser": "Reorganized the pill organizer",
  "note-walker": "Afternoon walk to the park bench",
};

const PROFILE_SLOT = /^profile-/;
const PROFILE_AUTHOR = "caretaker@example.com";
const KEYS_AS = "member@example.com";

type Fetched = Pick<Response, "ok" | "arrayBuffer">;
export type SampleDocumentOptions = {
  samples?: readonly SampleFile[];
  fetch?: (url: string) => Promise<Fetched>;
};

const digest = (label: string) => createHash("sha256").update(label).digest("hex");

/** A fixed UUID from a label. */
const idFor = (label: string) => {
  const h = digest(label);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const storeKeyFor = (label: string) => `sample-${digest(label).slice(0, 40)}`;

const bytesOf = (data: Uint8Array) => new Uint8Array(data) as Uint8Array<ArrayBuffer>;

/** The note a slot names, as `entryId`'s index into the seeded entries, or null. */
const noteIndexOf = (slot: string) => {
  const start = NOTE_SLOTS[slot];
  if (!start) return null;
  const index = SEED_ENTRIES.findIndex(
    (e) => e.kind === "note" && !e.deleted && typeof e.body === "string" && e.body.startsWith(start),
  );
  return index < 0 ? null : index;
};

/**
 * Seeds the sample files into the first seeded group; returns how many rows it added.
 * With no manifest entries, no network or no file store, it seeds nothing and says so.
 */
export const seed = async (options: SampleDocumentOptions = {}) => {
  const samples = options.samples ?? SAMPLE_FILES;
  const fetchFile = options.fetch ?? ((url: string) => fetch(url));
  if (samples.length === 0) {
    console.log("No sample files listed: seeding the groups without them");
    return { added: 0, stored: 0 };
  }
  const store = fileStore();
  if (!store) {
    console.log("No file store here: seeding the groups without sample files");
    return { added: 0, stored: 0 };
  }

  const db = getDb();
  const emails = [KEYS_AS, PROFILE_AUTHOR, ...new Set(SEED_ENTRIES.map((e) => e.author))];
  const users = await db
    .select({ id: userSchema.id, email: userSchema.email })
    .from(userSchema)
    .where(inArray(userSchema.email, emails));
  const userId = new Map(users.map((u) => [u.email, u.id]));
  const keyHolder = userId.get(KEYS_AS);
  if (!keyHolder) {
    console.log("The seeded members are missing: seeding the groups without sample files");
    return { added: 0, stored: 0 };
  }
  const groupKey = await documentService.groupKey(
    { authUser: { id: keyHolder, roleNames: ["member"] } },
    DEV_GROUP_ID,
  );
  if (isError(groupKey)) {
    console.log("No group file key: seeding the groups without sample files");
    return { added: 0, stored: 0 };
  }
  const groupKeyBytes = bytesOf(groupKey);

  const put = async (key: string, bytes: Uint8Array, type: string) => {
    if ((await store.head(key)) !== null) return false;
    const local = asLocalFileStore(store);
    if (local) {
      await writeLocal(local.dir, key, bytes);
      return true;
    }
    const link = await store.uploadUrl(key, { type, bytes: bytes.byteLength, expiresIn: 600 });
    const response = await fetch(link.url, { method: "PUT", headers: link.headers, body: bytes });
    if (!response.ok) throw new Error(`The file store refused a sample (${response.status})`);
    return true;
  };

  let added = 0;
  let stored = 0;
  const skipped: string[] = [];
  for (const sample of samples) {
    try {
      let owner: string | null;
      let entry: string | null = null;
      if (sample.kind === "entry") {
        const index = noteIndexOf(sample.slot);
        if (index === null) throw new Error("no such note");
        entry = entryId(index);
        owner = userId.get(SEED_ENTRIES[index]?.author ?? "") ?? null;
      } else if (PROFILE_SLOT.test(sample.slot)) {
        owner = userId.get(PROFILE_AUTHOR) ?? null;
      } else {
        throw new Error("unknown slot");
      }

      const response = await fetchFile(sample.url);
      if (!response.ok) throw new Error("not fetched");
      const bytes = bytesOf(new Uint8Array(await response.arrayBuffer()));
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_FILE_BYTES) throw new Error("wrong size");
      if (createHash("sha256").update(bytes).digest("hex") !== sample.sha256.toLowerCase())
        throw new Error("hash differs");

      const id = idFor(`sample-document:${sample.name}`);
      const fileKey = bytesOf(createHash("sha256").update(`sample-file-key:${sample.name}`).digest());
      const sealedFile = await seal(fileKey, bytes, FILE_AAD(id));
      // An image is its own preview; a PDF has none.
      const isImage = sample.mime !== "application/pdf";
      const sealedPreview = isImage ? await seal(fileKey, bytes, PREVIEW_AAD(id)) : null;
      const storeFileKey = storeKeyFor(`file:${sample.name}`);
      const storePreviewKey = isImage ? storeKeyFor(`preview:${sample.name}`) : null;

      if (await put(storeFileKey, sealedFile, sample.mime)) stored += 1;
      if (storePreviewKey && sealedPreview && (await put(storePreviewKey, sealedPreview, sample.mime)))
        stored += 1;

      const [existing] = await db
        .select({ id: recipientDocumentSchema.id })
        .from(recipientDocumentSchema)
        .where(eq(recipientDocumentSchema.id, id));
      if (existing) continue;
      const by = owner ?? SYSTEM_USER.id;
      const row: RecipientDocumentInsert = {
        id,
        groupId: DEV_GROUP_ID,
        recipientId: DEV_RECIPIENT_ID,
        kind: sample.kind as RecipientDocumentInsert["kind"],
        entryId: entry,
        name: sample.displayName,
        mime: sample.mime,
        fileBytes: sealedFile.byteLength,
        previewBytes: sealedPreview?.byteLength ?? null,
        fileKey: storeFileKey,
        previewKey: storePreviewKey,
        wrappedKey: await wrapFileKey(groupKeyBytes, fileKey, id),
        state: "ready",
        createdBy: by,
        updatedBy: by,
      };
      await db
        .insert(recipientDocumentSchema)
        .values(row)
        .onConflictDoNothing({ target: recipientDocumentSchema.id });
      added += 1;
    } catch {
      skipped.push(sample.name);
    }
  }
  if (skipped.length) console.log(`Skipped ${skipped.length} sample file(s) (${skipped.join(", ")})`);
  return { added, stored };
};
