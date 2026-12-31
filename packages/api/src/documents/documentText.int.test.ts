import type { Api } from "../testing";

import {
  asLocalFileStore,
  documentPurgeService,
  documentService,
  fileStore,
  getDb,
  recipientDocumentTextModel,
  searchService,
  timelineEntryService,
  writeLocal,
} from "@caretook/data";
import { DOCUMENT_TEXT_MAX, GROUP_TEXT_LIMIT } from "@caretook/data/domain";
import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createWorld, ok } from "../../../data/test/fixtures";
import { clientFor, codesOf } from "../testing";

// The text read from a file: who may store and replace it, and that it is
// seen by whoever sees the file, moves with its audience and goes with it.
// Every paper here is made up.

beforeEach(async () => {
  vi.stubEnv("FILES_DIR", await mkdtemp(join(tmpdir(), "document-text-int-")));
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const NOT_FOUND = "NOT_FOUND:documentService:notFound";
const NOT_ALLOWED = "FORBIDDEN:documentService:notAllowed";
const read = (text = "Drink plenty of water.") => ({ text, pages: 2, pagesRead: 2, cut: false });
const keyOf = (url: string) => new URL(url, "http://x").pathname.split("/").pop()!;

const world = async () => {
  const w = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_helper"],
    extras: ["outsider"],
  });
  const api = (key: keyof typeof w.u) => clientFor(w.u[key].ctx.authUser);
  const paper = async (by: keyof typeof w.u = "owner") =>
    ok(
      await timelineEntryService.create(w.u[by].ctx, {
        groupId: w.groupId,
        kind: "paperwork",
        title: "Visit report",
        occurredAt: "2026-11-17T12:00:00.000Z",
        timeZone: "America/Los_Angeles",
      }),
    )!.id;
  const begin = (by: Api, entryId: string, audience: "everyone" | "writers" | "admins" = "everyone") =>
    by.documents.begin({
      id: randomUUID(),
      groupId: w.groupId,
      kind: "entry",
      entryId,
      name: "Visit report.pdf",
      mime: "application/pdf",
      fileBytes: 300,
      wrappedKey: "wrapped-file-key",
      audience,
    });
  /** A ready file on a paper of `who`'s. */
  const add = async (who: keyof typeof w.u = "owner", audience?: "everyone" | "writers" | "admins") => {
    const by = api(who);
    const entryId = await paper(who);
    const started = await begin(by, entryId, audience);
    await writeLocal(asLocalFileStore(fileStore())!.dir, keyOf(started.fileUploadUrl), new Uint8Array(300));
    return { id: (await by.documents.confirm({ id: started.document.id })).id, entryId };
  };
  /** The text of `id` as `who` reads it, or null. */
  const seen = async (who: keyof typeof w.u, id: string) => {
    const res = await recipientDocumentTextModel.list({
      ...w.u[who].ctx,
      filter: { groupId: { type: "eq", value: w.groupId } },
    });
    return ok(res).data.find((row) => row.id === id)?.text ?? null;
  };
  return { ...w, api, paper, begin, add, seen };
};

const stored = async (id: string) =>
  (
    await getDb().$client.query<{ text: string; kind: string; audience: string }>(
      "SELECT text, kind, audience FROM recipient_document_text WHERE id = $1",
      [id],
    )
  ).rows[0];

describe("documents.setText", () => {
  it("stores a file's text and replaces it, for whoever may change the entry", async () => {
    const w = await world();
    const { id } = await w.add("easy_helper");
    await w.api("easy_helper").documents.setText({ id, ...read("First reading") });
    expect(await w.seen("viewer", id)).toBe("First reading");
    await w.api("caretaker").documents.setText({ id, ...read("Second reading") });
    expect(await stored(id)).toEqual({ text: "Second reading", kind: "entry", audience: "everyone" });
  });

  it("stores a first text sent late only where there is none: a newer reading stands", async () => {
    const w = await world();
    const { id } = await w.add("owner");
    const by = w.api("owner").documents;
    await by.setText({ id, ...read("Came with the file"), first: true });
    expect(await w.seen("viewer", id)).toBe("Came with the file");
    await by.setText({ id, ...read("Read again") });
    expect(await by.setText({ id, ...read("Came with the file"), first: true })).toEqual({ id });
    expect(await w.seen("viewer", id)).toBe("Read again");
  });

  it("refuses a viewer, an outsider, and a helper on another's entry", async () => {
    const w = await world();
    const { id } = await w.add();
    const by = (who: Parameters<typeof w.api>[0]) => codesOf(w.api(who).documents.setText({ id, ...read() }));
    expect(await by("viewer")).toBe(NOT_ALLOWED);
    expect(await by("easy_helper")).toBe(NOT_ALLOWED);
    expect(await by("outsider")).toBe(NOT_FOUND);
    expect(await stored(id)).toBeUndefined();
  });

  it("refuses a file still being added, one the member can't see, and a removed one", async () => {
    const w = await world();
    const pending = await w.begin(w.api("owner"), await w.paper());
    const set = (who: "owner" | "caretaker", id: string) =>
      codesOf(w.api(who).documents.setText({ id, ...read() }));
    expect(await set("owner", pending.document.id)).toBe(NOT_FOUND);
    const hidden = await w.add("owner", "admins");
    expect(await set("caretaker", hidden.id)).toBe(NOT_FOUND);
    await w.api("owner").documents.remove({ id: hidden.id });
    expect(await set("owner", hidden.id)).toBe(NOT_FOUND);
  });

  it("refuses a text over the limit or empty, and more pages read than there are", async () => {
    const w = await world();
    const { id } = await w.add();
    const set = (over: Partial<ReturnType<typeof read>>) =>
      codesOf(w.api("owner").documents.setText({ id, ...read(), ...over }));
    expect(await set({ text: "a".repeat(DOCUMENT_TEXT_MAX) })).toBe("ok");
    for (const wrong of [
      { text: "a".repeat(DOCUMENT_TEXT_MAX + 1) },
      { text: " \n " },
      { pages: 2, pagesRead: 3 },
    ])
      expect(await set(wrong)).not.toBe("ok");
  });

  it("keeps no NUL, which the database can't store", async () => {
    const w = await world();
    const { id } = await w.add();
    await w.api("owner").documents.setText({ id, ...read("Rest\0 at home") });
    expect((await stored(id))?.text).toBe("Rest at home");
  });
});

describe("a group whose texts are full", () => {
  const FULL = "CONFLICT:documentService:textFull";
  const MOST = GROUP_TEXT_LIMIT / DOCUMENT_TEXT_MAX;
  /** `count` more ready files beside `id`, on its entry, each with a text as long as one may be. */
  const fill = async (id: string, count: number) => {
    const { rows } = await getDb().$client.query<{ id: string }>(
      `INSERT INTO recipient_document
       SELECT (jsonb_populate_record(d, jsonb_build_object('id', gen_random_uuid(), 'file_key', gen_random_uuid()::text))).*
       FROM recipient_document d, generate_series(1, $2::int) WHERE d.id = $1
       RETURNING id`,
      [id, count],
    );
    await getDb().$client.query(
      `INSERT INTO recipient_document_text (id, group_id, kind, audience, text, created_by, updated_by)
       SELECT id, group_id, kind, audience, repeat('a', $2), created_by, created_by
       FROM recipient_document WHERE id = ANY($1::uuid[])`,
      [rows.map((row) => row.id), DOCUMENT_TEXT_MAX],
    );
    return rows.map((row) => row.id);
  };

  it("takes a text while there is any room, then none; removing a file makes room, and another group has its own", async () => {
    const w = await world();
    const by = w.api("owner").documents;
    const set = (id: string, text?: string) => codesOf(by.setText({ id, ...read(text) }));
    const [last, late] = [await w.add(), await w.add()];
    const [one] = await fill((await w.add()).id, MOST - 1);
    // The last one may go over by its own length.
    expect(await set(last.id, "a".repeat(DOCUMENT_TEXT_MAX))).toBe("ok");
    expect(await set(late.id)).toBe(FULL);
    expect(await stored(late.id)).toBeUndefined();
    const other = await world();
    expect(
      await codesOf(other.api("owner").documents.setText({ id: (await other.add()).id, ...read() })),
    ).toBe("ok");
    await by.remove({ id: one! });
    expect(await set(late.id)).toBe("ok");
  });

  it("replaces a file's text with one no longer, never with a longer one", async () => {
    const w = await world();
    const { id } = await w.add();
    const set = (text: string) => codesOf(w.api("owner").documents.setText({ id, ...read(text) }));
    expect(await set("Twelve chars")).toBe("ok");
    await fill(id, MOST);
    expect(await set("Twelve chars and more")).toBe(FULL);
    expect((await stored(id))?.text).toBe("Twelve chars");
    expect(await set("Shorter")).toBe("ok");
  });

  it("counts no text of a deleted entry's files, and counts them again after its Undo", async () => {
    const w = await world();
    const { id } = await w.add();
    const full = await w.add();
    await fill(full.id, MOST);
    const set = (text: string) => codesOf(w.api("owner").documents.setText({ id, ...read(text) }));
    expect(await set("Rest")).toBe(FULL);
    ok(await timelineEntryService.remove(w.u.owner.ctx, full.entryId));
    expect(await set("Rest")).toBe("ok");
    ok(await timelineEntryService.restoreOwn(w.u.owner.ctx, full.entryId, {}));
    expect(await set("Rest at home")).toBe(FULL);
  });

  it("gives the last room to one of two texts at once", async () => {
    const w = await world();
    const [one, two] = [await w.add(), await w.add()];
    await fill((await w.add()).id, MOST - 1);
    const text = "a".repeat(DOCUMENT_TEXT_MAX);
    const answers = await Promise.all(
      [one, two].map(({ id }) => codesOf(w.api("owner").documents.setText({ id, ...read(text) }))),
    );
    expect(answers.sort()).toEqual([FULL, "ok"]);
  });
});

describe("a text and its file", () => {
  it("moves with the file's audience: a member below it reads it no more", async () => {
    const w = await world();
    const { id } = await w.add();
    await w.api("owner").documents.setText({ id, ...read() });
    expect(await w.seen("viewer", id)).not.toBeNull();
    await w.api("owner").documents.update({ id, audience: "writers" });
    expect((await stored(id))?.audience).toBe("writers");
    expect(await w.seen("viewer", id)).toBeNull();
    expect(await w.seen("caretaker", id)).not.toBeNull();
    await w.api("owner").documents.update({ id, audience: "admins" });
    expect(await w.seen("caretaker", id)).toBeNull();
    expect(await w.seen("admin", id)).not.toBeNull();
  });

  it("is read by nobody while the file is removed, and comes back with its Undo", async () => {
    const w = await world();
    const { id } = await w.add();
    await w.api("owner").documents.setText({ id, ...read() });
    await w.api("owner").documents.remove({ id });
    expect(await w.seen("owner", id)).toBeNull();
    await w.api("owner").documents.restore({ id });
    expect(await w.seen("owner", id)).not.toBeNull();
  });

  it("goes with the file when the purge takes it", async () => {
    const w = await world();
    const { id } = await w.add();
    await w.api("owner").documents.setText({ id, ...read() });
    await w.api("owner").documents.remove({ id });
    await getDb().$client.query(
      "UPDATE recipient_document SET deleted_at = now() - interval '31 days' WHERE id = $1",
      [id],
    );
    await documentPurgeService.purge({ store: fileStore() });
    expect(await stored(id)).toBeUndefined();
  });

  it("finds its entry for a member who sees the file, and never for a connected assistant", async () => {
    const w = await world();
    const { id, entryId } = await w.add();
    await w.api("owner").documents.setText({ id, ...read("Rest at home, with marigold tea") });
    const q = { groupId: w.groupId, q: "marigold" };
    const by = async (who: "viewer" | "caretaker") => (await w.api(who).search.query(q)).entries;
    expect(await by("viewer")).toMatchObject([
      { id: entryId, title: "Visit report", snippet: "Rest at home, with marigold tea" },
    ]);
    // What the assistant's tool asks: the texts aren't asked for, so they aren't there.
    expect(ok(await searchService.search(w.u.owner.ctx, q)).entries).toEqual([]);
    await w.api("owner").documents.update({ id, audience: "writers" });
    expect(await by("viewer")).toEqual([]);
    expect(await by("caretaker")).toHaveLength(1);
    await w.api("owner").documents.remove({ id });
    expect(await by("caretaker")).toEqual([]);
  });

  it("is never part of what a connected assistant is told of the file", async () => {
    const w = await world();
    const { id } = await w.add();
    await w.api("owner").documents.setText({ id, ...read("Printed words only here") });
    const listed = ok(await documentService.listForAssistant(w.u.owner.ctx, w.groupId));
    expect(listed.map((file) => file.id)).toEqual([id]);
    const opened = ok(await documentService.openForAssistant(w.u.owner.ctx, w.groupId, id));
    expect(JSON.stringify([listed, opened])).not.toContain("Printed words");
  });
});
