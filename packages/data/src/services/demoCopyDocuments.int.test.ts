import type { TemplateRow } from "./demoCopyRegistry";

import { createHash } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createUser, ok } from "../../test/fixtures";
import { getDb, withTransaction } from "../db";
import { recipientDocumentSchema, recipientDocumentTextSchema } from "../db/schema";
import { seed } from "../db/seeds";
import { seed as seedSampleDocuments } from "../db/seeds/sampleDocuments";
import type { SampleFile } from "../db/seeds/sampleFiles";
import { FILE_AAD, open, PREVIEW_AAD, sealedIdOf, unwrapFileKey } from "../domain/documents";
import { isError } from "../errors";
import { asLocalFileStore, fileStore, type KeyService, keyService, readLocal } from "../files";
import { copyFor, copyKeys, TEMPLATE_GROUP_IDS } from "./demoCopyService";
import { groupKey, openForAssistant } from "./documentService";
import { purge } from "./documentPurgeService";

// The demo copier's documents: the sample files seeded into the bells template
// (a stub fetch, the local file store), then copied for two visitors.

const DEV = TEMPLATE_GROUP_IDS.bells;
const DAY_MS = 24 * 60 * 60 * 1000;

const bytesFor = (text: string) => new TextEncoder().encode(text);
const hashOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** Starts as a PNG does, so it is taken for a picture. */
const PICTURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, ...bytesFor(" a made-up picture")]);
const LIST = bytesFor("%PDF-1.4 a made-up medication list");
const FILES = new Map([
  ["https://pictures.example/organiser.png", PICTURE],
  ["https://pictures.example/list.pdf", LIST],
]);
const BYTES_BY_NAME = new Map([
  ["Pill organiser", PICTURE],
  ["Medication list", LIST],
]);

const SAMPLES: SampleFile[] = [
  {
    name: "pill-organiser",
    url: "https://pictures.example/organiser.png",
    sha256: hashOf(PICTURE),
    mime: "image/png",
    bytes: PICTURE.byteLength,
    kind: "entry",
    displayName: "Pill organiser",
    slot: "note-pill-organiser",
  },
  {
    name: "medication-list",
    url: "https://pictures.example/list.pdf",
    sha256: hashOf(LIST),
    mime: "application/pdf",
    bytes: LIST.byteLength,
    kind: "other",
    displayName: "Medication list",
    slot: "profile-medication-list",
  },
];

const stubFetch = (url: string) => {
  const bytes = FILES.get(url);
  return Promise.resolve({
    ok: bytes !== undefined,
    status: bytes !== undefined ? 200 : 404,
    arrayBuffer: () => Promise.resolve((bytes ?? new Uint8Array()).slice().buffer),
  });
};

const documentsOf = (groupId: string) =>
  getDb().select().from(recipientDocumentSchema).where(eq(recipientDocumentSchema.groupId, groupId));

const entryOf = async (id: string) =>
  (
    await getDb().execute<{ row: TemplateRow }>(
      sql`SELECT to_json(e) AS row FROM timeline_entry e WHERE id = ${id}`,
    )
  ).rows[0]?.row;

// Each key-service call, and whether a copy's transaction was open at it.
const keyCalls: { open: boolean }[] = [];
let inCopy = false;

/** The stand-in key service, each call recorded. */
const recording = (): KeyService => {
  const real = keyService()!;
  return {
    wrap: (key, groupId) => (keyCalls.push({ open: inCopy }), real.wrap(key, groupId)),
    unwrap: (wrapped, groupId) => (keyCalls.push({ open: inCopy }), real.unwrap(wrapped, groupId)),
  };
};

/**
 * A copy for `userId`, its keys made first with the recording key service.
 * While its transaction is open the stand-in's own key is another, so a
 * key-service call made inside it fails the copy.
 */
const copy = async (userId: string) => {
  const keys = ok(await copyKeys(recording()));
  return ok(
    await withTransaction(async (tx) => {
      inCopy = true;
      vi.stubEnv("FILES_MASTER_KEY", "not the key the templates were wrapped under");
      try {
        return await copyFor(tx, { userId, keys });
      } finally {
        vi.unstubAllEnvs();
        vi.stubEnv("FILES_DIR", dir);
        inCopy = false;
      }
    }),
  );
};

let dir: string;
let visitorA: string;
let copyA: { bells: string; basics: string };
let copyB: { bells: string; basics: string };
let storedBefore: string[];

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "caretook-demo-copy-files-"));
  vi.stubEnv("FILES_DIR", dir);
  const seeded = await seed();
  if (isError(seeded)) throw seeded;
  await getDb().delete(recipientDocumentSchema).where(eq(recipientDocumentSchema.groupId, DEV));
  expect(await seedSampleDocuments({ samples: SAMPLES, fetch: stubFetch })).toMatchObject({ added: 2 });
  // The text read from one of the files, for a copy to bring along.
  const [withText] = await documentsOf(DEV);
  const { id, groupId, kind, audience, createdBy, updatedBy } = withText!;
  await getDb()
    .insert(recipientDocumentTextSchema)
    .values({ id, groupId, kind, audience, createdBy, updatedBy, text: "Made-up words" });
  storedBefore = (await readdir(dir)).sort();
  visitorA = (await createUser("demo-docs-a")).user.id;
  const visitorB = (await createUser("demo-docs-b")).user.id;
  copyA = await copy(visitorA);
  copyB = await copy(visitorB);
}, 120_000);

afterAll(async () => {
  const copies = [copyA, copyB].filter(Boolean).flatMap((c) => [c.bells, c.basics]);
  if (copies.length)
    await getDb().execute(sql`DELETE FROM care_group WHERE id IN (${sql.join(copies, sql`, `)})`);
  await getDb().delete(recipientDocumentSchema).where(eq(recipientDocumentSchema.groupId, DEV));
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("demoCopyService.copyFor, documents", () => {
  it("wraps each copy's file key with the copy group's own key and its own id, and it opens the template's stored bytes", async () => {
    const local = asLocalFileStore(fileStore())!;
    const key = new Uint8Array(
      ok(await groupKey({ authUser: { id: visitorA, roleNames: ["member"] } }, copyA.bells)),
    );
    const templates = await documentsOf(DEV);
    const docs = await documentsOf(copyA.bells);
    expect(docs).toHaveLength(templates.length);
    for (const doc of docs) {
      const fileKey = await unwrapFileKey(key, doc.wrappedKey, doc.id);
      const want = Array.from(BYTES_BY_NAME.get(doc.name)!);
      const file = (await readLocal(local.dir, doc.fileKey))!;
      expect(Array.from(await open(fileKey, file, FILE_AAD(sealedIdOf(doc))))).toEqual(want);
      if (doc.previewKey) {
        const preview = (await readLocal(local.dir, doc.previewKey))!;
        expect(Array.from(await open(fileKey, preview, PREVIEW_AAD(sealedIdOf(doc))))).toEqual(want);
      }
    }
    expect(docs.some((d) => d.previewKey)).toBe(true);

    // The copy's group key is its own, not the template's.
    const [template] = templates;
    await expect(unwrapFileKey(key, template!.wrappedKey, template!.id)).rejects.toThrow();
  });

  it("copies a file's read text onto the copy's own file", async () => {
    const texts = await getDb()
      .select()
      .from(recipientDocumentTextSchema)
      .where(eq(recipientDocumentTextSchema.groupId, copyA.bells));
    expect(texts.map((t) => t.text)).toEqual(["Made-up words"]);
    expect((await documentsOf(copyA.bells)).map((d) => d.id)).toContain(texts[0]!.id);
  });

  it("opens a copy's picture for an assistant, though it was sealed under the template's id", async () => {
    const ctx = { authUser: { id: visitorA, roleNames: ["member" as const] } };
    const [picture] = (await documentsOf(copyA.bells)).filter((d) => d.mime === "image/png");
    expect(picture!.sealedAs).not.toBeNull();
    const opened = ok(await openForAssistant(ctx, copyA.bells, picture!.id));
    expect(Array.from(opened.picture!.bytes)).toEqual(Array.from(PICTURE));
    // Named for another of the visitor's groups, it isn't there.
    expect(await openForAssistant(ctx, copyA.basics, picture!.id)).toMatchObject({
      code: "documentService:notFound",
    });
  });

  it("calls the key service only before a copy's transaction opens", () => {
    // Two copies, each one unwrap and one wrap for the bells template's key.
    expect(keyCalls.length).toBeGreaterThanOrEqual(4);
    expect(keyCalls.filter((c) => c.open)).toEqual([]);
  });

  it("gives two copies the template's store keys and stores no new object", async () => {
    const keysOf = async (groupId: string) =>
      (await documentsOf(groupId)).flatMap((d) => [d.fileKey, d.previewKey]).sort();
    const template = await keysOf(DEV);
    expect(await keysOf(copyA.bells)).toEqual(template);
    expect(await keysOf(copyB.bells)).toEqual(template);
    expect((await readdir(dir)).sort()).toEqual(storedBefore);
  });

  it("keeps each copied file on its copy's entry", async () => {
    const templates = await documentsOf(DEV);
    const docs = (await documentsOf(copyA.bells)).filter((d) => d.entryId);
    expect(docs.length).toBeGreaterThan(0);
    for (const doc of docs) {
      const entry = (await entryOf(doc.entryId!))!;
      expect(entry.group_id).toBe(copyA.bells);
      const original = templates.find((t) => t.name === doc.name)!;
      const templateEntry = (await entryOf(original.entryId!))!;
      expect({ title: entry.title, body: entry.body }).toEqual({
        title: templateEntry.title,
        body: templateEntry.body,
      });
    }
  });

  it("leaves the shared objects in the store when the purge takes a copy's removed documents", async () => {
    const docs = await documentsOf(copyB.bells);
    const ids = docs.map((d) => d.id);
    // Removed when last updated; the purge runs 40 days after.
    const removed = docs[0]!.updatedAt;
    await getDb()
      .update(recipientDocumentSchema)
      .set({ deletedAt: removed })
      .where(inArray(recipientDocumentSchema.id, ids));
    const res = await purge({ now: Date.parse(removed) + 40 * DAY_MS, store: fileStore() });
    if (isError(res) || "skipped" in res) throw new Error("The purge didn't run");
    expect(res.removed).toBeGreaterThanOrEqual(ids.length);
    expect(await documentsOf(copyB.bells)).toEqual([]);
    expect((await readdir(dir)).sort()).toEqual(storedBefore);
  });
});
