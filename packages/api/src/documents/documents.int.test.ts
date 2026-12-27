import type * as DocumentRules from "../../../data/src/domain/documents/documentRules";
import type { Api } from "../testing";

import {
  asLocalFileStore,
  carePeriodService,
  documentService,
  exportService,
  isError,
  fileStore,
  getDb,
  medicationService,
  providerService,
  recipientDocumentModel,
  timelineEntryService,
  todoService,
  writeLocal,
} from "@caretook/data";
import { PREVIEW_LINKS_MAX } from "@caretook/data/domain";
import { DOCUMENT_NAME_MAX } from "@caretook/data/schema";
import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGroup, createWorld, ok } from "../../../data/test/fixtures";
import { clientFor, codesOf } from "../testing";

// Documents through the API, on the local file store and key stand-ins: the
// group's key, adding (begin, upload, confirm), the limits, links by kind,
// remove and its Undo, and the data export. The limits are lowered here so a
// few small files reach them.

const { PERSON_LIMIT } = vi.hoisted(() => ({ PERSON_LIMIT: 15_000 }));

vi.mock("../../../data/src/domain/documents/documentRules", async (importOriginal) => ({
  ...(await importOriginal<typeof DocumentRules>()),
  GROUP_STORAGE_LIMIT: 10_000,
  PERSON_STORAGE_LIMIT: PERSON_LIMIT,
}));

beforeEach(async () => {
  vi.stubEnv("FILES_DIR", await mkdtemp(join(tmpdir(), "documents-int-")));
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const storeDir = () => asLocalFileStore(fileStore())!.dir;
const keyOf = (url: string) => new URL(url, "http://x").pathname.split("/").pop()!;

const world = async () => {
  const w = await createWorld({ extras: ["outsider"] });
  const api = (key: keyof typeof w.u) => clientFor(w.u[key].ctx.authUser);
  return {
    ...w,
    owner: api("owner"),
    caretaker: api("caretaker"),
    viewer: api("viewer"),
    outsider: api("outsider"),
  };
};

type Add = {
  kind?: "id" | "insurance" | "directive" | "other";
  bytes?: number;
  preview?: number;
  mime?: string;
};

const begin = (
  api: Api,
  groupId: string,
  { kind = "directive", bytes = 100, preview, mime = "image/jpeg" }: Add = {},
) =>
  api.documents.begin({
    id: randomUUID(),
    groupId,
    kind,
    name: kind === "directive" ? "DNR for Grandma Edie" : "Insurance card",
    mime,
    fileBytes: bytes,
    previewBytes: preview ?? null,
    wrappedKey: "wrapped-file-key",
    // Visible to the viewer where the kind allows, so these tests are about kinds.
    audience: kind === "directive" || kind === "other" ? "everyone" : "writers",
  });

/** Begin, store exactly the declared bytes (`short` stores fewer), and confirm. */
const add = async (api: Api, groupId: string, options: Add & { short?: boolean } = {}) => {
  const started = await begin(api, groupId, options);
  const bytes = started.document.fileBytes - (options.short ? 1 : 0);
  await writeLocal(storeDir(), keyOf(started.fileUploadUrl), new Uint8Array(bytes));
  if (started.previewUploadUrl)
    await writeLocal(
      storeDir(),
      keyOf(started.previewUploadUrl),
      new Uint8Array(started.document.previewBytes!),
    );
  return { started, confirm: () => api.documents.confirm({ id: started.document.id }) };
};

describe("documents.groupKey", () => {
  it("makes the group's key once, for any member, and refuses a non-member", async () => {
    const w = await world();
    const first = await w.viewer.documents.groupKey({ groupId: w.groupId });
    expect(Buffer.from(first.key, "base64url")).toHaveLength(32);
    expect(await w.owner.documents.groupKey({ groupId: w.groupId })).toEqual(first);
    expect(await w.viewer.documents.groupKey({ groupId: w.groupId })).toEqual(first);
    expect(await codesOf(w.outsider.documents.groupKey({ groupId: w.groupId }))).toBe(
      "NOT_FOUND:documentService:notFound",
    );
  });

  it("keeps the key service's failure as the cause when the key won't open", async () => {
    const w = await world();
    await w.owner.documents.groupKey({ groupId: w.groupId });
    vi.stubEnv("FILES_MASTER_KEY", "another-master-key");
    const res = await documentService.groupKey(w.u.owner.ctx, w.groupId);
    expect(isError(res) && res.code).toBe("documentService:keyUnavailable");
    expect(isError(res) && res.cause).toBeInstanceOf(Error);
  });
});

describe("adding a document", () => {
  it("is begin, upload, confirm for a writer; a viewer is refused", async () => {
    const w = await world();
    const { started, confirm } = await add(w.caretaker, w.groupId, { bytes: 300, preview: 40 });
    expect(started.document.state).toBe("pending");
    expect(JSON.stringify(started.document)).not.toContain(keyOf(started.fileUploadUrl));
    expect(await confirm()).toMatchObject({ id: started.document.id, state: "ready", kind: "directive" });
    expect(await codesOf(begin(w.viewer, w.groupId))).toBe("FORBIDDEN:documentService:notAllowed");
  });

  it("removes the row and its objects when a stored size doesn't match", async () => {
    const w = await world();
    const { started, confirm } = await add(w.caretaker, w.groupId, { bytes: 300, preview: 40, short: true });
    expect(await codesOf(confirm())).toBe("CONFLICT:documentService:sizeMismatch");
    const store = fileStore()!;
    expect(await store.head(keyOf(started.fileUploadUrl))).toBeNull();
    expect(await store.head(keyOf(started.previewUploadUrl!))).toBeNull();
    expect(await codesOf(confirm())).toBe("NOT_FOUND:documentService:notFound");
  });

  it("leaves the objects of a file another confirm made ready while this one found a mismatch", async () => {
    const w = await world();
    const { started, confirm } = await add(w.caretaker, w.groupId, { bytes: 300, preview: 40 });
    const fileKey = keyOf(started.fileUploadUrl);
    const previewKey = keyOf(started.previewUploadUrl!);
    // The preview still uploading as this confirm heads it.
    await writeLocal(storeDir(), previewKey, new Uint8Array(39));
    // The winner: its ready mark committed only once this confirm waits on the row.
    const winner = await getDb().$client.connect();
    try {
      await winner.query("BEGIN");
      await winner.query(`UPDATE recipient_document SET state = 'ready' WHERE id = $1`, [
        started.document.id,
      ]);
      const losing = confirm();
      await expect
        .poll(async () => {
          const { rows } = await getDb().$client.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM pg_stat_activity
              WHERE datname = current_database() AND wait_event_type = 'Lock'`,
          );
          return rows[0]!.n;
        })
        .toBe(1);
      await winner.query("COMMIT");
      expect(await losing).toMatchObject({ id: started.document.id, state: "ready" });
    } finally {
      winner.release();
    }
    const store = fileStore()!;
    expect(await store.head(fileKey)).toBe(300);
    expect(await store.head(previewKey)).toBe(39);
  });

  it("refuses a file over 20 MB and a type off the list", async () => {
    const w = await world();
    expect(await codesOf(begin(w.caretaker, w.groupId, { bytes: 21 * 1024 * 1024 }))).toBe(
      "BAD_REQUEST:documentService:tooLarge",
    );
    expect(await codesOf(begin(w.caretaker, w.groupId, { mime: "image/heic" }))).toBe(
      "BAD_REQUEST:documentService:notAllowedType",
    );
  });

  it("refuses past the group's limit, counting a pending file, until a removal frees its bytes", async () => {
    const w = await world();
    const { started, confirm } = await add(w.caretaker, w.groupId, { bytes: 5000 });
    await confirm();
    await begin(w.owner, w.groupId, { bytes: 3000 });
    expect(await codesOf(begin(w.caretaker, w.groupId, { bytes: 2500 }))).toBe(
      "CONFLICT:documentService:groupFull",
    );
    expect((await w.viewer.documents.usage({ groupId: w.groupId })).group).toEqual({
      bytes: 8000,
      limit: 10_000,
    });
    await w.caretaker.documents.remove({ id: started.document.id });
    expect(await codesOf(begin(w.caretaker, w.groupId, { bytes: 2500 }))).toBe("ok");
  });

  it("refuses past the person's limit, across their groups", async () => {
    const w = await world();
    const other = await createGroup(w.u.owner, [{ user: w.u.caretaker.user, role: "caretaker" }]);
    await (await add(w.caretaker, w.groupId, { bytes: 8000 })).confirm();
    expect(await codesOf(begin(w.caretaker, other.group.id, { bytes: 8000 }))).toBe(
      "CONFLICT:documentService:personFull",
    );
    expect(await codesOf(begin(w.owner, other.group.id, { bytes: 8000 }))).toBe("ok");
    expect((await w.caretaker.documents.usage({ groupId: other.group.id })).person.bytes).toBe(8000);
  });

  it("is storageUnavailable deployed with no store", async () => {
    const w = await world();
    vi.stubEnv("APP_ENV", "staging");
    vi.stubEnv("FILES_MASTER_KEY", "");
    expect(await codesOf(begin(w.caretaker, w.groupId))).toBe("CONFLICT:documentService:storageUnavailable");
  });
});

describe("documents.myUsage", () => {
  it("answers 0 bytes of the person limit for someone in no group", async () => {
    const w = await world();
    expect(await w.outsider.documents.myUsage()).toEqual({ bytes: 0, limit: PERSON_LIMIT });
  });

  it("counts the caller's documents across two groups, and only theirs", async () => {
    const w = await world();
    const other = await createGroup(w.u.owner, [{ user: w.u.caretaker.user, role: "caretaker" }]);
    await (await add(w.caretaker, w.groupId, { bytes: 3000, preview: 100 })).confirm();
    await begin(w.caretaker, other.group.id, { bytes: 2000 });
    await (await add(w.owner, other.group.id, { bytes: 500 })).confirm();
    expect(await w.caretaker.documents.myUsage()).toEqual({ bytes: 5100, limit: PERSON_LIMIT });
  });
});

describe("a repeated begin", () => {
  const input = (groupId: string) => ({
    id: randomUUID(),
    groupId,
    kind: "directive" as const,
    name: "DNR for Grandma Edie",
    mime: "image/jpeg",
    fileBytes: 300,
    previewBytes: 40,
    wrappedKey: "wrapped-file-key",
  });

  it("gives the adder fresh links for the same row, and the upload through them confirms", async () => {
    const w = await world();
    const sent = input(w.groupId);
    const first = await w.caretaker.documents.begin(sent);
    const again = await w.caretaker.documents.begin(sent);
    expect(again.document.id).toBe(first.document.id);
    expect(keyOf(again.fileUploadUrl)).toBe(keyOf(first.fileUploadUrl));
    expect(keyOf(again.previewUploadUrl!)).toBe(keyOf(first.previewUploadUrl!));
    await writeLocal(storeDir(), keyOf(again.fileUploadUrl), new Uint8Array(300));
    await writeLocal(storeDir(), keyOf(again.previewUploadUrl!), new Uint8Array(40));
    expect(await w.caretaker.documents.confirm({ id: sent.id })).toMatchObject({ state: "ready" });
    expect((await w.caretaker.documents.usage({ groupId: w.groupId })).group.bytes).toBe(340);
  });

  it("is exists for another writer, another size or name, and once ready or removed", async () => {
    const w = await world();
    const exists = "CONFLICT:documentService:exists";
    const sent = input(w.groupId);
    await w.caretaker.documents.begin(sent);
    expect(await codesOf(w.owner.documents.begin(sent))).toBe(exists);
    expect(await codesOf(w.caretaker.documents.begin({ ...sent, fileBytes: 301 }))).toBe(exists);
    expect(await codesOf(w.caretaker.documents.begin({ ...sent, name: "Insurance card" }))).toBe(exists);

    const done = input(w.groupId);
    const started = await w.caretaker.documents.begin(done);
    await writeLocal(storeDir(), keyOf(started.fileUploadUrl), new Uint8Array(300));
    await writeLocal(storeDir(), keyOf(started.previewUploadUrl!), new Uint8Array(40));
    await w.caretaker.documents.confirm({ id: done.id });
    expect(await codesOf(w.caretaker.documents.begin(done))).toBe(exists);

    await w.caretaker.documents.remove({ id: sent.id });
    expect(await codesOf(w.caretaker.documents.begin(sent))).toBe(exists);
  });

  describe("once the hold has run out", () => {
    /** Begun two hours ago: past the hold, so its bytes no longer count. */
    const pastHold = async (id: string) => {
      await getDb().$client.query(
        "UPDATE recipient_document SET created_at = now() - interval '2 hours' WHERE id = $1",
        [id],
      );
    };
    const bytesOf = async (w: Awaited<ReturnType<typeof world>>) =>
      (await w.owner.documents.usage({ groupId: w.groupId })).group.bytes;

    it("holds the adder's own row anew, and the upload through its links confirms", async () => {
      const w = await world();
      const sent = input(w.groupId);
      const first = await w.caretaker.documents.begin(sent);
      await pastHold(sent.id);
      expect(await bytesOf(w)).toBe(0);
      const again = await w.caretaker.documents.begin(sent);
      expect(again.document.id).toBe(sent.id);
      expect(keyOf(again.fileUploadUrl)).toBe(keyOf(first.fileUploadUrl));
      expect(await bytesOf(w)).toBe(340);
      await writeLocal(storeDir(), keyOf(again.fileUploadUrl), new Uint8Array(300));
      await writeLocal(storeDir(), keyOf(again.previewUploadUrl!), new Uint8Array(40));
      expect(await w.caretaker.documents.confirm({ id: sent.id })).toMatchObject({ state: "ready" });
    });

    it("is exists with another field, by someone else, or once removed", async () => {
      const w = await world();
      const sent = input(w.groupId);
      await w.caretaker.documents.begin(sent);
      await pastHold(sent.id);
      const exists = "CONFLICT:documentService:exists";
      expect(await codesOf(w.caretaker.documents.begin({ ...sent, wrappedKey: "another-key" }))).toBe(exists);
      expect(await codesOf(w.owner.documents.begin(sent))).toBe(exists);
      await w.caretaker.documents.remove({ id: sent.id });
      expect(await codesOf(w.caretaker.documents.begin(sent))).toBe(exists);
    });

    it("is refused as full when the group filled up meanwhile", async () => {
      const w = await world();
      const sent = { ...input(w.groupId), fileBytes: 3000 };
      await w.caretaker.documents.begin(sent);
      await pastHold(sent.id);
      await (await add(w.owner, w.groupId, { bytes: 8000 })).confirm();
      expect(await codesOf(w.caretaker.documents.begin(sent))).toBe("CONFLICT:documentService:groupFull");
    });
  });
});

describe("documents.links", () => {
  it("gives a viewer a directive's links but not an insurance card's; a writer gets both", async () => {
    const w = await world();
    const dnr = (await add(w.caretaker, w.groupId, { kind: "directive", preview: 20 })).started.document.id;
    const card = (await add(w.caretaker, w.groupId, { kind: "insurance" })).started.document.id;
    await w.caretaker.documents.confirm({ id: dnr });
    await w.caretaker.documents.confirm({ id: card });

    const links = await w.viewer.documents.links({ id: dnr });
    expect(links.fileUrl).toMatch(/^\/dev\/files\//);
    expect(links.previewUrl).toMatch(/^\/dev\/files\//);
    expect(await codesOf(w.viewer.documents.links({ id: card }))).toBe("NOT_FOUND:documentService:notFound");
    expect(await codesOf(w.owner.documents.links({ id: card }))).toBe("ok");
    expect(await codesOf(w.outsider.documents.links({ id: dnr }))).toBe("NOT_FOUND:documentService:notFound");
  });
});

describe("documents.previewLinks", () => {
  const idsOf = async (api: Api, ids: string[]) =>
    (await api.documents.previewLinks({ ids })).previews.map((p) => p.id).sort();

  it("gives each caller the previews they may see, and leaves out the rest", async () => {
    const w = await world();
    const ready = async (options: Add) => {
      const { started, confirm } = await add(w.caretaker, w.groupId, options);
      await confirm();
      return started.document.id;
    };
    const dnr = await ready({ kind: "directive", preview: 20 });
    const card = await ready({ kind: "insurance", preview: 20 });
    const plain = await ready({ kind: "directive" });
    const removed = await ready({ kind: "directive", preview: 20 });
    await w.caretaker.documents.remove({ id: removed });
    const pending = (await add(w.caretaker, w.groupId, { preview: 20 })).started.document.id;
    const ids = [dnr, card, plain, removed, pending, randomUUID(), dnr];

    expect(await idsOf(w.viewer, ids)).toEqual([dnr]);
    expect(await idsOf(w.owner, ids)).toEqual([dnr, card].sort());
    expect(await idsOf(w.outsider, ids)).toEqual([]);

    const { previews } = await w.viewer.documents.previewLinks({ ids });
    expect(previews).toEqual([{ id: dnr, previewUrl: expect.stringMatching(/^\/dev\/files\//) as string }]);
    // Its preview's link, not its file's.
    const links = await w.viewer.documents.links({ id: dnr });
    expect(keyOf(previews[0]!.previewUrl)).toBe(keyOf(links.previewUrl!));
  });

  it("refuses no ids and more than its most, a repeated one counted once", async () => {
    const w = await world();
    const many = Array.from({ length: PREVIEW_LINKS_MAX + 1 }, () => randomUUID());
    expect(await codesOf(w.owner.documents.previewLinks({ ids: [] }))).toMatch(/^BAD_REQUEST/);
    expect(await codesOf(w.owner.documents.previewLinks({ ids: many }))).toMatch(/^BAD_REQUEST/);
    const most = many.slice(1);
    expect(await codesOf(w.owner.documents.previewLinks({ ids: [...most, most[0]!] }))).toBe("ok");
  });
});

describe("documents.remove and restore", () => {
  it("brings back the remover's own removal", async () => {
    const w = await world();
    const { started, confirm } = await add(w.caretaker, w.groupId);
    await confirm();
    const id = started.document.id;

    await w.caretaker.documents.remove({ id });
    expect(await codesOf(w.caretaker.documents.links({ id }))).toBe("NOT_FOUND:documentService:notFound");
    expect(await w.caretaker.documents.restore({ id })).toMatchObject({
      id,
      deletedAt: null,
      state: "ready",
    });
    expect(await codesOf(w.viewer.documents.links({ id }))).toBe("ok");
    expect(await codesOf(w.viewer.documents.remove({ id }))).toBe("FORBIDDEN:documentService:notAllowed");
  });

  it("lets an owner or admin bring back another's removal within 30 days, and no other writer", async () => {
    const w = await createWorld({ members: ["admin", "caretaker", "viewer"] });
    const api = (key: keyof typeof w.u) => clientFor(w.u[key].ctx.authUser);
    const { started, confirm } = await add(api("caretaker"), w.groupId);
    await confirm();
    const { id } = started.document;
    for (const [remover, manager] of [
      ["caretaker", "owner"],
      ["owner", "admin"],
    ] as const) {
      await api(remover).documents.remove({ id });
      expect(await codesOf(api("viewer").documents.restore({ id }))).not.toBe("ok");
      if (remover !== "caretaker")
        expect(await codesOf(api("caretaker").documents.restore({ id }))).toBe(
          "FORBIDDEN:documentService:notYours",
        );
      expect(await api(manager).documents.restore({ id })).toMatchObject({
        id,
        deletedAt: null,
        state: "ready",
        createdBy: w.u.caretaker.user.id,
      });
    }

    await api("caretaker").documents.remove({ id });
    await getDb().$client.query(
      "UPDATE recipient_document SET deleted_at = now() - interval '31 days' WHERE id = $1",
      [id],
    );
    expect(await codesOf(api("owner").documents.restore({ id }))).toBe("NOT_FOUND:documentService:notFound");
  });
});

describe("the data export", () => {
  it("lists a viewer's documents by name, kind, type and dates, with no card and no key", async () => {
    const w = await world();
    const dnr = await add(w.caretaker, w.groupId, { kind: "directive", mime: "application/pdf" });
    await dnr.confirm();
    await (await add(w.caretaker, w.groupId, { kind: "insurance" })).confirm();

    const file = ok(await exportService.forAccount(w.u.viewer.ctx));
    const rows = file.groups.find((g) => g.group.id === w.groupId)!.tables.recipientDocumentSchema;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: dnr.started.document.id,
      name: "DNR for Grandma Edie",
      kind: "directive",
      mime: "application/pdf",
    });
    expect(rows[0]).toHaveProperty("createdAt");
    for (const key of ["wrappedKey", "fileKey", "previewKey"]) expect(rows[0]).not.toHaveProperty(key);
  });
});

describe("files on an entry", () => {
  const entryWorld = async () => {
    const w = await createWorld({ members: ["caretaker", "viewer", "easy_helper"] });
    const api = (key: keyof typeof w.u) => clientFor(w.u[key].ctx.authUser);
    const note = async (by: keyof typeof w.u, groupId = w.groupId) =>
      ok(
        await timelineEntryService.create(w.u[by].ctx, {
          groupId,
          kind: "note",
          title: "Rash on the left arm",
          occurredAt: "2026-11-17T12:00:00.000Z",
          timeZone: "America/Los_Angeles",
        }),
      )!.id;
    const logged = () => ({
      groupId: w.groupId,
      occurredAt: "2026-11-17T12:00:00.000Z",
      timeZone: "America/Los_Angeles",
    });
    const symptom = async (by: keyof typeof w.u) =>
      ok(
        await timelineEntryService.create(w.u[by].ctx, {
          ...logged(),
          kind: "symptom",
          details: { name: "Rash" },
        }),
      )!.id;
    const vital = async (by: keyof typeof w.u) =>
      ok(
        await timelineEntryService.create(w.u[by].ctx, {
          ...logged(),
          kind: "vital",
          details: { readings: [{ type: "heartRate", value: 72 }] },
        }),
      )!.id;
    const nutrition = async () =>
      ok(
        await timelineEntryService.create(w.u.caretaker.ctx, {
          ...logged(),
          kind: "nutrition",
          title: "Oatmeal",
          details: { item: "food", portion: "half" },
        }),
      )!.id;
    const dose = async () => {
      const medication = ok(
        await medicationService.create(w.u.caretaker.ctx, {
          groupId: w.groupId,
          name: "Zinc",
          schedule: { type: "asNeeded" },
        }),
      )!;
      return ok(
        await timelineEntryService.create(w.u.caretaker.ctx, {
          ...logged(),
          kind: "dose",
          details: { medicationId: medication.id, status: "given" },
        }),
      )!.id;
    };
    return {
      ...w,
      note,
      symptom,
      vital,
      nutrition,
      dose,
      owner: api("owner"),
      caretaker: api("caretaker"),
      viewer: api("viewer"),
      helper: api("easy_helper"),
    };
  };

  const beginOn = (api: Api, groupId: string, entryId: string | undefined, kind = "entry" as const) =>
    api.documents.begin({
      id: randomUUID(),
      groupId,
      kind,
      entryId,
      name: "Rash photo",
      mime: "image/jpeg",
      fileBytes: 300,
      previewBytes: 40,
      wrappedKey: "wrapped-file-key",
    });

  /** Begin on the entry, store the declared bytes, and confirm. */
  const addOn = async (api: Api, groupId: string, entryId: string) => {
    const started = await beginOn(api, groupId, entryId);
    await writeLocal(storeDir(), keyOf(started.fileUploadUrl), new Uint8Array(300));
    await writeLocal(storeDir(), keyOf(started.previewUploadUrl!), new Uint8Array(40));
    return api.documents.confirm({ id: started.document.id });
  };

  it("a writer adds one; every member gets its links", async () => {
    const w = await entryWorld();
    const entryId = await w.note("caretaker");
    const file = await addOn(w.caretaker, w.groupId, entryId);
    expect(file).toMatchObject({ kind: "entry", entryId, state: "ready" });
    expect(await codesOf(w.viewer.documents.links({ id: file.id }))).toBe("ok");
    expect(await codesOf(w.helper.documents.links({ id: file.id }))).toBe("ok");
  });

  it("lets an Easy helper add only to a note they may change, and never a viewer", async () => {
    const w = await entryWorld();
    const theirs = await w.note("caretaker");
    expect(await codesOf(beginOn(w.helper, w.groupId, await w.note("easy_helper")))).toBe("ok");
    expect(await codesOf(beginOn(w.helper, w.groupId, theirs))).toBe("FORBIDDEN:documentService:notAllowed");
    expect(await codesOf(beginOn(w.viewer, w.groupId, theirs))).toBe("FORBIDDEN:documentService:notAllowed");
  });

  it("refuses an entry's kind without its entry, a profile kind with one, and another group's or a deleted entry", async () => {
    const w = await entryWorld();
    const entryId = await w.note("caretaker");
    expect(await codesOf(beginOn(w.caretaker, w.groupId, undefined))).toMatch(/^BAD_REQUEST:/);
    expect(
      await codesOf(beginOn(w.caretaker, w.groupId, entryId, "directive" as unknown as "entry")),
    ).toMatch(/^BAD_REQUEST:/);

    const other = await createGroup(w.u.owner);
    const elsewhere = await w.note("owner", other.group.id);
    expect(await codesOf(beginOn(w.owner, w.groupId, elsewhere))).toBe("NOT_FOUND:documentService:notFound");
    ok(await timelineEntryService.remove(w.u.caretaker.ctx, entryId));
    expect(await codesOf(beginOn(w.caretaker, w.groupId, entryId))).toBe(
      "NOT_FOUND:documentService:notFound",
    );
  });

  it("lets an Easy helper add, remove and Undo a file on their note, counted as theirs", async () => {
    const w = await entryWorld();
    const file = await addOn(w.helper, w.groupId, await w.note("easy_helper"));
    expect(file.createdBy).toBe(w.u.easy_helper.user.id);
    expect(await w.helper.documents.usage({ groupId: w.groupId })).toMatchObject({
      group: { bytes: 340 },
      person: { bytes: 340 },
    });

    await w.helper.documents.remove({ id: file.id });
    expect(await codesOf(w.viewer.documents.links({ id: file.id }))).toBe(
      "NOT_FOUND:documentService:notFound",
    );
    expect((await w.helper.documents.usage({ groupId: w.groupId })).person.bytes).toBe(0);
    expect(await codesOf(w.caretaker.documents.restore({ id: file.id }))).toBe(
      "FORBIDDEN:documentService:notYours",
    );
    expect(await w.helper.documents.restore({ id: file.id })).toMatchObject({ id: file.id, deletedAt: null });
    expect((await w.helper.documents.usage({ groupId: w.groupId })).person.bytes).toBe(340);
  });

  it("lets an owner bring back a file another removed from an entry, until the entry is deleted", async () => {
    const w = await entryWorld();
    const entryId = await w.note("caretaker");
    const file = await addOn(w.caretaker, w.groupId, entryId);
    await w.caretaker.documents.remove({ id: file.id });
    expect(await w.owner.documents.restore({ id: file.id })).toMatchObject({ entryId, deletedAt: null });
    await w.caretaker.documents.remove({ id: file.id });
    ok(await timelineEntryService.remove(w.u.caretaker.ctx, entryId));
    expect(await codesOf(w.owner.documents.restore({ id: file.id }))).toBe(
      "NOT_FOUND:documentService:notFound",
    );
  });

  it("refuses an Easy helper's remove of a file on another member's note", async () => {
    const w = await entryWorld();
    const file = await addOn(w.caretaker, w.groupId, await w.note("caretaker"));
    expect(await codesOf(w.helper.documents.remove({ id: file.id }))).toBe(
      "FORBIDDEN:documentService:notAllowed",
    );
    expect(await codesOf(w.viewer.documents.remove({ id: file.id }))).toBe(
      "FORBIDDEN:documentService:notAllowed",
    );
  });

  it("hides a deleted note's files from links, and from previews asked for with another's", async () => {
    const w = await entryWorld();
    const entryId = await w.note("caretaker");
    const file = await addOn(w.caretaker, w.groupId, entryId);
    const kept = await addOn(w.caretaker, w.groupId, await w.note("caretaker"));
    ok(await timelineEntryService.remove(w.u.caretaker.ctx, entryId));
    const { previews } = await w.caretaker.documents.previewLinks({ ids: [file.id, kept.id] });
    expect(previews.map((p) => p.id)).toEqual([kept.id]);
    expect(await codesOf(w.caretaker.documents.links({ id: file.id }))).toBe(
      "NOT_FOUND:documentService:notFound",
    );
  });

  it("lets a writer add to a symptom; a viewer gets its links but may not remove it", async () => {
    const w = await entryWorld();
    const entryId = await w.symptom("caretaker");
    const file = await addOn(w.caretaker, w.groupId, entryId);
    expect(file).toMatchObject({ kind: "entry", entryId, state: "ready" });
    expect(await codesOf(w.viewer.documents.links({ id: file.id }))).toBe("ok");
    expect(await codesOf(w.viewer.documents.remove({ id: file.id }))).toBe(
      "FORBIDDEN:documentService:notAllowed",
    );
  });

  it("lets an Easy helper add to a symptom they logged, never to another member's", async () => {
    const w = await entryWorld();
    const own = await w.symptom("easy_helper");
    expect(await addOn(w.helper, w.groupId, own)).toMatchObject({ entryId: own, state: "ready" });
    expect(await codesOf(beginOn(w.helper, w.groupId, await w.symptom("caretaker")))).toBe(
      "FORBIDDEN:documentService:notAllowed",
    );
  });

  it("takes files on a vital and a dose, and refuses food and drink", async () => {
    const w = await entryWorld();
    for (const entryId of [await w.vital("caretaker"), await w.dose()])
      expect(await addOn(w.caretaker, w.groupId, entryId)).toMatchObject({ entryId, state: "ready" });
    expect(await codesOf(beginOn(w.caretaker, w.groupId, await w.nutrition()))).toBe(
      "NOT_FOUND:documentService:notFound",
    );
  });

  it("hides a deleted symptom's files from links", async () => {
    const w = await entryWorld();

    const entryId = await w.symptom("caretaker");
    const file = await addOn(w.caretaker, w.groupId, entryId);
    ok(await timelineEntryService.remove(w.u.caretaker.ctx, entryId));
    expect(await codesOf(w.caretaker.documents.links({ id: file.id }))).toBe(
      "NOT_FOUND:documentService:notFound",
    );
  });
});

describe("files on a record's notes", () => {
  const SUBJECTS = ["provider", "medication", "carePeriod", "todo"] as const;
  type Subject = (typeof SUBJECTS)[number];

  const recordWorld = async () => {
    const w = await createWorld({ members: ["caretaker", "viewer", "easy_helper"] });
    const api = (key: keyof typeof w.u) => clientFor(w.u[key].ctx.authUser);
    const { ctx } = w.u.owner;
    const make = {
      provider: async (groupId: string) =>
        ok(await providerService.create(ctx, { groupId, type: "clinician", name: "Dr. Imogen Vale" }))!.id,
      medication: async (groupId: string) =>
        ok(
          await medicationService.create(ctx, {
            groupId,
            name: "Lisinopril",
            schedule: { type: "asNeeded" },
          }),
        )!.id,
      carePeriod: async (groupId: string) =>
        ok(
          await carePeriodService.create(ctx, {
            groupId,
            type: "hospital",
            placeDetail: "Fernhill Hospital",
            startedAt: "2026-11-17T12:00:00.000Z",
          }),
        )!.id,
      todo: async (groupId: string) =>
        ok(await todoService.create(ctx, { groupId, title: "Call the pharmacy" }))!.id,
    } satisfies Record<Subject, (groupId: string) => Promise<string>>;
    const remove = {
      provider: (id: string) => providerService.remove(ctx, id),
      medication: (id: string) => medicationService.remove(ctx, id),
      carePeriod: (id: string) => carePeriodService.remove(ctx, id),
      todo: (id: string) => todoService.remove(ctx, id),
    };
    return {
      ...w,
      make: (subject: Subject, groupId = w.groupId) => make[subject](groupId),
      removeRecord: async (subject: Subject, id: string) => ok(await remove[subject](id)),
      owner: api("owner"),
      caretaker: api("caretaker"),
      viewer: api("viewer"),
      helper: api("easy_helper"),
    };
  };

  const beginOn = (api: Api, groupId: string, noteOf?: { subject: Subject; id: string }) =>
    api.documents.begin({
      id: randomUUID(),
      groupId,
      kind: "note",
      noteOf,
      name: "Parking entrance",
      mime: "image/jpeg",
      fileBytes: 300,
      wrappedKey: "wrapped-file-key",
    });

  const addOn = async (api: Api, groupId: string, noteOf: { subject: Subject; id: string }) => {
    const started = await beginOn(api, groupId, noteOf);
    await writeLocal(storeDir(), keyOf(started.fileUploadUrl), new Uint8Array(300));
    return api.documents.confirm({ id: started.document.id });
  };

  it.each(SUBJECTS)("on a %s: writers add, rename, remove and restore; others only look", async (subject) => {
    const w = await recordWorld();
    const noteOf = { subject, id: await w.make(subject) };
    const file = await addOn(w.caretaker, w.groupId, noteOf);
    expect(file).toMatchObject({ kind: "note", noteOf, entryId: null, state: "ready" });
    const { id } = file;
    for (const api of [w.viewer, w.helper]) {
      expect(await codesOf(api.documents.links({ id }))).toBe("ok");
      for (const refused of [
        () => beginOn(api, w.groupId, noteOf),
        () => api.documents.update({ id, name: "Mine now" }),
        () => api.documents.remove({ id }),
      ])
        expect(await codesOf(refused())).toBe("FORBIDDEN:documentService:notAllowed");
    }
    expect((await w.owner.documents.update({ id, name: "Side entrance" })).name).toBe("Side entrance");
    await w.caretaker.documents.remove({ id });
    expect(await w.caretaker.documents.restore({ id })).toMatchObject({ noteOf, deletedAt: null });
  });

  it.each(SUBJECTS)("is not found on another group's or a deleted %s", async (subject) => {
    const w = await recordWorld();
    const notFound = "NOT_FOUND:documentService:notFound";
    const other = await createGroup(w.u.owner);
    const elsewhere = { subject, id: await w.make(subject, other.group.id) };
    expect(await codesOf(beginOn(w.owner, w.groupId, elsewhere))).toBe(notFound);

    const noteOf = { subject, id: await w.make(subject) };
    const { id } = await addOn(w.caretaker, w.groupId, noteOf);
    await w.removeRecord(subject, noteOf.id);
    expect(await codesOf(beginOn(w.caretaker, w.groupId, noteOf))).toBe(notFound);
    expect(await codesOf(w.caretaker.documents.links({ id }))).toBe(notFound);
    expect(await codesOf(w.caretaker.documents.remove({ id }))).toBe(notFound);
    const file = ok(await exportService.forAccount(w.u.owner.ctx));
    expect(file.groups.find((g) => g.group.id === w.groupId)!.tables.recipientDocumentSchema).toEqual([]);
  });

  it("refuses the kind without its record", async () => {
    const w = await recordWorld();
    expect(await codesOf(beginOn(w.caretaker, w.groupId))).toMatch(/^BAD_REQUEST:/);
  });
});

describe("documents.update", () => {
  const updateWorld = async () => {
    const w = await createWorld({ members: ["caretaker", "viewer", "easy_helper"] });
    const api = (key: keyof typeof w.u) => clientFor(w.u[key].ctx.authUser);
    const note = async (by: keyof typeof w.u) =>
      ok(
        await timelineEntryService.create(w.u[by].ctx, {
          groupId: w.groupId,
          kind: "note",
          title: "Rash on the left arm",
          occurredAt: "2026-11-17T12:00:00.000Z",
          timeZone: "America/Los_Angeles",
        }),
      )!.id;
    /** A ready file on the profile (`kind`) or on `entryId`, added by `by`. */
    const file = async (
      by: Api,
      { entryId, mime = "image/jpeg" }: { entryId?: string; mime?: string } = {},
    ) => {
      const started = await by.documents.begin({
        id: randomUUID(),
        groupId: w.groupId,
        kind: entryId ? "entry" : "directive",
        entryId,
        name: "Rash photo",
        mime,
        fileBytes: 300,
        previewBytes: null,
        wrappedKey: "wrapped-file-key",
        // Every member sees it, so a viewer's refusal is about the role, not the audience.
        audience: "everyone",
      });
      await writeLocal(storeDir(), keyOf(started.fileUploadUrl), new Uint8Array(300));
      return (await by.documents.confirm({ id: started.document.id })).id;
    };
    const updatedBy = async (id: string) =>
      ok(await recipientDocumentModel.getById(id, w.u.owner.ctx))!.updatedBy;
    return {
      ...w,
      note,
      file,
      updatedBy,
      owner: api("owner"),
      caretaker: api("caretaker"),
      viewer: api("viewer"),
      helper: api("easy_helper"),
    };
  };

  it("lets a writer rename a profile document and set and clear an image's mark, as the writer", async () => {
    const w = await updateWorld();
    const id = await w.file(w.owner);
    expect(await w.caretaker.documents.update({ id, name: "  Advance directive  " })).toEqual({
      id,
      name: "Advance directive",
      disturbingReason: null,
      audience: "everyone",
    });
    expect(await w.updatedBy(id)).toBe(w.u.caretaker.user.id);
    expect(await w.caretaker.documents.update({ id, disturbingReason: "Wound before cleaning" })).toEqual({
      id,
      name: "Advance directive",
      disturbingReason: "Wound before cleaning",
      audience: "everyone",
    });
    expect((await w.caretaker.documents.update({ id, disturbingReason: null })).disturbingReason).toBeNull();
  });

  it("refuses a viewer on a profile document and on a note's file", async () => {
    const w = await updateWorld();
    const onProfile = await w.file(w.caretaker);
    const onNote = await w.file(w.caretaker, { entryId: await w.note("caretaker") });
    for (const id of [onProfile, onNote])
      expect(await codesOf(w.viewer.documents.update({ id, name: "Mine now" }))).toBe(
        "FORBIDDEN:documentService:notAllowed",
      );
  });

  it("lets an Easy helper rename and mark a file on their own note, never on another member's", async () => {
    const w = await updateWorld();
    const theirs = await w.file(w.helper, { entryId: await w.note("easy_helper") });
    expect(
      await w.helper.documents.update({ id: theirs, name: "Rash, day two", disturbingReason: "Open wound" }),
    ).toEqual({ id: theirs, name: "Rash, day two", disturbingReason: "Open wound", audience: "everyone" });
    expect(await w.updatedBy(theirs)).toBe(w.u.easy_helper.user.id);

    const other = await w.file(w.caretaker, { entryId: await w.note("caretaker") });
    expect(await codesOf(w.helper.documents.update({ id: other, name: "Rash, day two" }))).toBe(
      "FORBIDDEN:documentService:notAllowed",
    );
  });

  it("refuses a mark on a PDF, a bad name, nothing to change, and a removed file", async () => {
    const w = await updateWorld();
    const pdf = await w.file(w.caretaker, { mime: "application/pdf" });
    expect(await codesOf(w.caretaker.documents.update({ id: pdf, disturbingReason: "Graphic" }))).toBe(
      "BAD_REQUEST:documentService:notImage",
    );
    for (const name of ["   ", "x".repeat(DOCUMENT_NAME_MAX + 1)])
      expect(await codesOf(w.caretaker.documents.update({ id: pdf, name }))).toMatch(/^BAD_REQUEST:/);
    expect(await codesOf(w.caretaker.documents.update({ id: pdf }))).toMatch(/^BAD_REQUEST:/);

    await w.caretaker.documents.remove({ id: pdf });
    expect(await codesOf(w.caretaker.documents.update({ id: pdf, name: "Back again" }))).toBe(
      "NOT_FOUND:documentService:notFound",
    );
  });
});
