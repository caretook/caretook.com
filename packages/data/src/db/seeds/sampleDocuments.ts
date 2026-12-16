import type { SampleFile } from "./sampleFiles";

import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { SYSTEM_USER } from "../../constants";
import {
  FILE_AAD,
  MAX_FILE_BYTES,
  PREVIEW_AAD,
  STORED_DOCUMENT_KINDS,
  defaultAudienceFor,
  isImageMime,
  seal,
  wrapFileKey,
  type StoredDocumentKind,
} from "../../domain/documents";
import { asLocalFileStore, fileStore, writeLocal } from "../../files";
import { isError } from "../../errors";
import { documentService } from "../../services";
import { getDb } from "../client";
import { careGroupMemberSchema, careGroupSchema, recipientDocumentSchema, userSchema } from "../schema";
import { DEV_GROUP_ID, DEV_RECIPIENT_ID } from "./careGroups";
import { SAMPLE_FILES } from "./sampleFiles";
import { SEED_ENTRIES, entryId } from "./timelineEntries";

// The made-up sample files in "All the bells and whistles": each listed file is fetched
// from the public picture store, checked against its hash, sealed as a device would
// (a file key per file, the bytes sealed with it, the key wrapped by the group's key and
// the document id) and stored under a fixed store key, and its row is written with a fixed
// id. A second run finds both and writes nothing. Everything about a file derives from its
// name, so a rerun seals the same file key.

const PROFILE_SLOT = /^profile-/;
const PROFILE_AUTHOR = "caretaker@example.com";
const KEYS_AS = "member@example.com";
/** How long one sample file's download may take before it is skipped. */
const FETCH_MS = 20_000;

type Fetched = Pick<Response, "ok" | "status" | "arrayBuffer">;
export type SampleDocumentOptions = {
  samples?: readonly SampleFile[];
  fetch?: (url: string) => Promise<Fetched>;
  env?: NodeJS.ProcessEnv;
};

const digest = (label: string) => createHash("sha256").update(label).digest("hex");

/** A fixed UUID from a label. */
const idFor = (label: string) => {
  const h = digest(label);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const storeKeyFor = (label: string) => `sample-${digest(label).slice(0, 40)}`;

const bytesOf = (data: Uint8Array) => new Uint8Array(data);

const isStoredKind = (kind: string): kind is StoredDocumentKind =>
  STORED_DOCUMENT_KINDS.some((k) => k === kind);

/** The note a slot names (its `fileSlot`), as `entryId`'s index into the seeded entries, or null. */
const noteIndexOf = (slot: string) => {
  const index = SEED_ENTRIES.findIndex((e) => e.kind === "note" && !e.deleted && e.fileSlot === slot);
  return index < 0 ? null : index;
};

/** A sample the seed passes over: one it couldn't fetch, or whose bytes aren't the listed ones. */
const skipped = (reason: string) => Object.assign(new Error(reason), { skip: true });
const isSkip = (error: unknown): error is Error => error instanceof Error && "skip" in error;

/**
 * Seeds the sample files into the first seeded group; returns the rows added and the files stored.
 * With no manifest entries, no file store, a file it can't fetch or match or one whose adder (a
 * seeded member since removed) may give it no audience, it seeds the rest and says so in one line. Anything else (a manifest entry that fits no seeded note or profile, the
 * database, the file store refusing or failing) fails the seed.
 */
export const seed = async (options: SampleDocumentOptions = {}) => {
  const samples = options.samples ?? SAMPLE_FILES;
  const fetchFile = options.fetch ?? ((url: string) => fetch(url, { signal: AbortSignal.timeout(FETCH_MS) }));
  if (samples.length === 0) {
    console.log("No sample files listed: seeding the groups without them");
    return { added: 0, stored: 0 };
  }
  const store = fileStore(options.env);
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
  const [group] = await db
    .select({
      documentAudience: careGroupSchema.documentAudience,
      entryFileAudience: careGroupSchema.entryFileAudience,
    })
    .from(careGroupSchema)
    .where(eq(careGroupSchema.id, DEV_GROUP_ID));
  if (!keyHolder || !group) {
    console.log("The seeded group or its members are missing: seeding the groups without sample files");
    return { added: 0, stored: 0 };
  }
  const roles = await db
    .select({ userId: careGroupMemberSchema.userId, role: careGroupMemberSchema.role })
    .from(careGroupMemberSchema)
    .where(
      and(
        eq(careGroupMemberSchema.groupId, DEV_GROUP_ID),
        inArray(careGroupMemberSchema.userId, [...userId.values()]),
      ),
    );
  const roleOf = new Map(roles.map((r) => [r.userId, r.role]));
  const groupKey = await documentService.groupKey(
    { authUser: { id: keyHolder, roleNames: ["member"] } },
    DEV_GROUP_ID,
  );
  if (isError(groupKey)) {
    console.log(`No group file key (${groupKey.code}): seeding the groups without sample files`);
    return { added: 0, stored: 0 };
  }
  const groupKeyBytes = bytesOf(groupKey);

  // A key already holding these many bytes is kept; a missing or cut-short one is (re)written.
  const put = async (key: string, bytes: Uint8Array, type: string) => {
    if ((await store.head(key)) === bytes.byteLength) return false;
    const local = asLocalFileStore(store);
    if (local) {
      await writeLocal(local.dir, key, bytes);
      return true;
    }
    const link = await store.uploadUrl(key, { type, bytes: bytes.byteLength, expiresIn: 600 });
    const response = await fetch(link.url, { method: "PUT", headers: link.headers, body: bytes });
    if (!response.ok) throw new Error(`The file store refused ${key} (HTTP ${response.status})`);
    return true;
  };

  let added = 0;
  let stored = 0;
  const skips: string[] = [];
  for (const sample of samples) {
    try {
      if (!isStoredKind(sample.kind)) throw new Error(`no kind ${sample.kind}`);
      const kind = sample.kind;
      let owner: string | null;
      let entry: string | null = null;
      if (kind === "entry") {
        const index = noteIndexOf(sample.slot);
        if (index === null) throw new Error(`no note for ${sample.slot}`);
        entry = entryId(index);
        owner = userId.get(SEED_ENTRIES[index]?.author ?? "") ?? null;
      } else if (PROFILE_SLOT.test(sample.slot)) {
        owner = userId.get(PROFILE_AUTHOR) ?? null;
      } else {
        throw new Error(`no slot ${sample.slot}`);
      }
      const audience = defaultAudienceFor(kind, group, owner ? roleOf.get(owner) : null);
      if (!audience) throw skipped("its adder may give it no audience");

      let bytes: Uint8Array<ArrayBuffer>;
      try {
        const response = await fetchFile(sample.url);
        if (!response.ok) throw skipped(`not fetched (HTTP ${response.status})`);
        bytes = bytesOf(new Uint8Array(await response.arrayBuffer()));
      } catch (error) {
        if (isSkip(error)) throw error;
        const cause =
          error instanceof Error && error.cause instanceof Error ? `: ${error.cause.message}` : "";
        const message = error instanceof Error ? error.message : String(error);
        throw skipped(`not fetched (${message}${cause})`);
      }
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_FILE_BYTES) throw skipped("wrong size");
      if (createHash("sha256").update(bytes).digest("hex") !== sample.sha256.toLowerCase())
        throw skipped("hash differs");

      const id = idFor(`sample-document:${sample.name}`);
      const fileKey = bytesOf(createHash("sha256").update(`sample-file-key:${sample.name}`).digest());
      const sealedFile = await seal(fileKey, bytes, FILE_AAD(id));
      // A picture is its own preview; anything else has none, as on a device.
      const isImage = isImageMime(sample.mime);
      const sealedPreview = isImage ? await seal(fileKey, bytes, PREVIEW_AAD(id)) : null;
      const storeFileKey = storeKeyFor(`file:${sample.name}`);
      const storePreviewKey = isImage ? storeKeyFor(`preview:${sample.name}`) : null;

      if (await put(storeFileKey, sealedFile, sample.mime)) stored += 1;
      if (storePreviewKey && sealedPreview && (await put(storePreviewKey, sealedPreview, sample.mime)))
        stored += 1;

      const by = owner ?? SYSTEM_USER.id;
      const inserted = await db
        .insert(recipientDocumentSchema)
        .values({
          id,
          groupId: DEV_GROUP_ID,
          recipientId: DEV_RECIPIENT_ID,
          kind,
          entryId: entry,
          name: sample.displayName,
          mime: sample.mime,
          fileBytes: sealedFile.byteLength,
          previewBytes: sealedPreview?.byteLength ?? null,
          fileKey: storeFileKey,
          previewKey: storePreviewKey,
          wrappedKey: await wrapFileKey(groupKeyBytes, fileKey, id),
          state: "ready",
          audience,
          createdBy: by,
          updatedBy: by,
        })
        .onConflictDoNothing({ target: recipientDocumentSchema.id })
        .returning({ id: recipientDocumentSchema.id });
      added += inserted.length;
    } catch (error) {
      if (!isSkip(error)) throw new Error(`Seeding sample file ${sample.name} failed`, { cause: error });
      skips.push(`${sample.name}: ${error.message}`);
    }
  }
  if (skips.length) console.log(`Skipped ${skips.length} sample file(s): ${skips.join("; ")}`);
  return { added, stored };
};
