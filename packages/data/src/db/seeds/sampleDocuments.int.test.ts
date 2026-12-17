import { createHash } from "node:crypto";
import { mkdtemp, readdir, rm, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { FILE_AAD, open, unwrapFileKey } from "../../domain/documents";
import { asLocalFileStore, fileStore, readLocal } from "../../files";
import { documentService } from "../../services";
import { ok } from "../../../test/fixtures";
import { getDb } from "../client";
import { recipientDocumentSchema, userSchema } from "../schema";
import { DEV_GROUP_ID } from "./careGroups";
import * as careGroups from "./careGroups";
import { seed } from "./sampleDocuments";
import type { SampleFile } from "./sampleFiles";
import * as timelineEntries from "./timelineEntries";
import * as users from "./users";

// The sample files in "All the bells and whistles", with a stub fetch and the local file store.

const bytesFor = (text: string) => new TextEncoder().encode(text);
const hashOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

const PICTURE = bytesFor("a made-up picture, pretend these are PNG bytes");
const LIST = bytesFor("%PDF-1.4 a made-up medication list");
const FILES = new Map([
  ["https://pictures.example/organiser.png", PICTURE],
  ["https://pictures.example/list.pdf", LIST],
]);

const sample = (over: Partial<SampleFile>): SampleFile => ({
  name: "pill-organiser",
  url: "https://pictures.example/organiser.png",
  sha256: hashOf(PICTURE),
  mime: "image/png",
  bytes: PICTURE.byteLength,
  kind: "entry",
  displayName: "Pill organiser",
  slot: "note-pill-organiser",
  ...over,
});

const SAMPLES = [
  sample({}),
  sample({
    name: "medication-list",
    url: "https://pictures.example/list.pdf",
    sha256: hashOf(LIST),
    mime: "application/pdf",
    bytes: LIST.byteLength,
    kind: "other",
    displayName: "Medication list",
    slot: "profile-medication-list",
  }),
];

const stubFetch = (url: string) => {
  const bytes = FILES.get(url);
  return Promise.resolve({
    ok: bytes !== undefined,
    status: bytes !== undefined ? 200 : 404,
    arrayBuffer: () => Promise.resolve((bytes ?? new Uint8Array()).slice().buffer),
  });
};

const rows = () =>
  getDb().select().from(recipientDocumentSchema).where(eq(recipientDocumentSchema.groupId, DEV_GROUP_ID));

let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "caretook-sample-files-"));
  vi.stubEnv("FILES_DIR", dir);
  await users.seed();
  const now = Date.UTC(2026, 11, 15, 12);
  await careGroups.seed(now);
  await timelineEntries.seed(now);
});

beforeEach(async () => {
  await getDb().delete(recipientDocumentSchema).where(eq(recipientDocumentSchema.groupId, DEV_GROUP_ID));
  await rm(dir, { recursive: true, force: true });
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("sample documents seed", () => {
  it("stores each file sealed so the group's key opens it, and its row is ready", async () => {
    expect(await seed({ samples: SAMPLES, fetch: stubFetch })).toMatchObject({ added: 2 });
    const found = await rows();
    // Each starts at the group's audience for its target, as a device's add would.
    expect(found.map((r) => [r.kind, r.state, r.audience]).sort()).toEqual([
      ["entry", "ready", "everyone"],
      ["other", "ready", "writers"],
    ]);
    expect(found.find((r) => r.kind === "entry")?.entryId).not.toBeNull();

    const [member] = await getDb()
      .select()
      .from(userSchema)
      .where(eq(userSchema.email, "member@example.com"));
    const groupKey = ok(
      await documentService.groupKey({ authUser: { id: member!.id, roleNames: ["member"] } }, DEV_GROUP_ID),
    );
    const local = asLocalFileStore(fileStore())!;
    for (const row of found) {
      const fileKey = await unwrapFileKey(new Uint8Array(groupKey), row.wrappedKey, row.id);
      const sealed = (await readLocal(local.dir, row.fileKey))!;
      expect(sealed.byteLength).toBe(row.fileBytes);
      const plain = await open(fileKey, sealed, FILE_AAD(row.id));
      expect(Array.from(plain)).toEqual(Array.from(row.kind === "entry" ? PICTURE : LIST));
    }
  });

  it("a second run stores nothing new and adds no row", async () => {
    await seed({ samples: SAMPLES, fetch: stubFetch });
    const before = { rows: await rows(), files: (await readdir(dir)).sort() };
    expect(await seed({ samples: SAMPLES, fetch: stubFetch })).toEqual({ added: 0, stored: 0 });
    expect({ rows: await rows(), files: (await readdir(dir)).sort() }).toEqual(before);
  });

  it("skips a file whose hash differs and seeds the rest", async () => {
    const wrong = sample({ sha256: hashOf(bytesFor("something else")) });
    expect(await seed({ samples: [wrong, SAMPLES[1]!], fetch: stubFetch })).toMatchObject({ added: 1 });
    expect((await rows()).map((r) => r.name)).toEqual(["Medication list"]);
  });

  it("seeds nothing from an empty manifest, and does not fail", async () => {
    expect(await seed({ samples: [], fetch: stubFetch })).toEqual({ added: 0, stored: 0 });
    expect(await rows()).toEqual([]);
  });

  it("rewrites a stored file cut short", async () => {
    await seed({ samples: [SAMPLES[1]!], fetch: stubFetch });
    const [row] = await rows();
    const local = asLocalFileStore(fileStore())!;
    await truncate(join(local.dir, row!.fileKey), 3);
    expect(await seed({ samples: [SAMPLES[1]!], fetch: stubFetch })).toEqual({ added: 0, stored: 1 });
    expect((await readLocal(local.dir, row!.fileKey))?.byteLength).toBe(row!.fileBytes);
  });

  it("fails when the file store fails, rather than skipping the file", async () => {
    // A store folder that is a file: every read and write of the store errors.
    const notADir = join(await mkdtemp(join(tmpdir(), "caretook-not-a-store-")), "file");
    await writeFile(notADir, "");
    await expect(
      seed({ samples: SAMPLES, fetch: stubFetch, env: { ...process.env, FILES_DIR: notADir } }),
    ).rejects.toThrow();
    await rm(dirname(notADir), { recursive: true, force: true });
  });

  it("skips a file that can't be fetched", async () => {
    const gone = sample({ url: "https://pictures.example/missing.png" });
    expect(await seed({ samples: [gone], fetch: stubFetch })).toMatchObject({ added: 0 });
  });
});
