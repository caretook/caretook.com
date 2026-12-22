import type { FileStore } from "@caretook/data";
import type { Api } from "../testing";

import {
  asLocalFileStore,
  careGroupService,
  carePeriodService,
  documentPurgeService,
  fileStore,
  getDb,
  medicationService,
  providerService,
  timelineEntryService,
  todoService,
  writeLocal,
} from "@caretook/data";
import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createWorld, ok } from "../../../data/test/fixtures";
import { clientFor } from "../testing";

// The purge on the local file store: removed files after 30 days, the files
// of notes deleted 30 days ago, and uploads never confirmed after a day go,
// row and stored objects; anything newer, live or restored stays. An object
// that fails to go stays queued and goes on a later run. An object another
// document row still names stays in the store, unqueued.

beforeEach(async () => {
  vi.stubEnv("FILES_DIR", await mkdtemp(join(tmpdir(), "documents-purge-int-")));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const DAY = 24 * 60 * 60 * 1000;
const store = () => fileStore()!;
const keyOf = (url: string) => new URL(url, "http://x").pathname.split("/").pop()!;

const world = async () => {
  const w = await createWorld();
  const caretaker = clientFor(w.u.caretaker.ctx.authUser);
  const note = async () =>
    ok(
      await timelineEntryService.create(w.u.caretaker.ctx, {
        groupId: w.groupId,
        kind: "note",
        title: "Bruise on the right knee",
        occurredAt: "2026-11-17T12:00:00.000Z",
        timeZone: "America/Los_Angeles",
      }),
    )!.id;
  return { ...w, caretaker, note };
};

/** Begin, store both objects, and confirm unless `pending`. Returns the id and the storage keys. */
const add = async (api: Api, groupId: string, { entryId, noteOf, pending = false } = {} as AddOptions) => {
  const started = await api.documents.begin({
    id: randomUUID(),
    groupId,
    kind: entryId ? "entry" : noteOf ? "note" : "directive",
    entryId,
    noteOf,
    name: "POLST for Grandpa Arlo",
    mime: "image/jpeg",
    fileBytes: 300,
    previewBytes: 40,
    wrappedKey: "wrapped-file-key",
  });
  const keys = [keyOf(started.fileUploadUrl), keyOf(started.previewUploadUrl!)];
  const dir = asLocalFileStore(store())!.dir;
  await writeLocal(dir, keys[0]!, new Uint8Array(300));
  await writeLocal(dir, keys[1]!, new Uint8Array(40));
  if (!pending) await api.documents.confirm({ id: started.document.id });
  return { id: started.document.id, keys };
};
type AddOptions = {
  entryId?: string;
  noteOf?: { subject: "provider" | "medication" | "carePeriod" | "todo"; id: string };
  pending?: boolean;
};

const sqlOf = (text: string, values: unknown[]) => getDb().$client.query(text, values);

/** The database's clock, in ms: the rows' `created_at` and the purge's `now` both read it. */
const dbNow = async () => {
  const { rows } = await getDb().$client.query<{ ms: number | string }>(
    `SELECT floor(extract(epoch FROM now()) * 1000)::float8 AS ms`,
  );
  return Number(rows[0]!.ms);
};
const ago = async (ms: number) => new Date((await dbNow()) - ms).toISOString();

const backdate = (id: string, column: "deleted_at" | "created_at", at: string) =>
  sqlOf(`UPDATE recipient_document SET ${column} = $2 WHERE id = $1`, [id, at]);

const rowExists = async (id: string) =>
  (await sqlOf(`SELECT id FROM recipient_document WHERE id = $1`, [id])).rows.length > 0;

const stored = async (keys: string[]) => Promise.all(keys.map((key) => store().head(key)));

/** Whether the row and both its objects are still there (all or none, else it throws). */
const kept = async ({ id, keys }: { id: string; keys: string[] }) => {
  const objects = (await stored(keys)).map((size) => size !== null);
  const all = [await rowExists(id), ...objects];
  if (new Set(all).size !== 1) throw new Error(`Row and objects disagree: ${all.join(",")}`);
  return all[0];
};

/** Which of `keys` wait in the removal queue. */
const queued = async (keys: string[]) =>
  (await sqlOf(`SELECT storage_key FROM stored_file_removal WHERE storage_key = ANY($1)`, [keys])).rows.map(
    (row: { storage_key: string }) => row.storage_key,
  );

const purge = async (over?: FileStore, later = 0) => {
  const result = ok(
    await documentPurgeService.purge({ now: (await dbNow()) + later, store: over ?? store() }),
  );
  if ("skipped" in result) throw new Error("The purge skipped");
  return result;
};

describe("the documents purge", () => {
  it("takes a file removed 31 days ago, row and objects, and keeps one removed 29 days ago", async () => {
    const w = await world();
    const old = await add(w.caretaker, w.groupId);
    const recent = await add(w.caretaker, w.groupId);
    for (const file of [old, recent]) await w.caretaker.documents.remove({ id: file.id });
    await backdate(old.id, "deleted_at", await ago(31 * DAY));
    await backdate(recent.id, "deleted_at", await ago(29 * DAY));

    const result = await purge();
    expect(result.removed).toBeGreaterThanOrEqual(1);
    expect(await kept(old)).toBe(false);
    expect(await kept(recent)).toBe(true);
  });

  it("takes the files of a note deleted 31 days ago, and keeps a live note's", async () => {
    const w = await world();
    const goneNote = await w.note();
    const liveNote = await w.note();
    const onGone = await add(w.caretaker, w.groupId, { entryId: goneNote });
    const onLive = await add(w.caretaker, w.groupId, { entryId: liveNote });
    ok(await timelineEntryService.remove(w.u.caretaker.ctx, goneNote));
    await sqlOf(`UPDATE timeline_entry SET deleted_at = $2 WHERE id = $1`, [goneNote, await ago(31 * DAY)]);

    const result = await purge();
    expect(result.entryDeleted).toBeGreaterThanOrEqual(1);
    expect(await kept(onGone)).toBe(false);
    expect(await kept(onLive)).toBe(true);
  });

  it("takes the files of a provider, medication, care period and todo deleted 31 days ago, and keeps newer and live ones", async () => {
    const w = await world();
    const { ctx } = w.u.caretaker;
    const { groupId } = w;
    const records = {
      provider: {
        table: "provider",
        make: async () =>
          ok(await providerService.create(ctx, { groupId, type: "clinician", name: "Dr. Imogen Vale" }))!.id,
        remove: (id: string) => providerService.remove(ctx, id),
      },
      medication: {
        table: "medication",
        make: async () =>
          ok(
            await medicationService.create(ctx, {
              groupId,
              name: "Lisinopril",
              schedule: { type: "asNeeded" },
            }),
          )!.id,
        remove: (id: string) => medicationService.remove(ctx, id),
      },
      carePeriod: {
        table: "care_period",
        make: async () =>
          ok(
            await carePeriodService.create(ctx, {
              groupId,
              type: "hospital",
              placeDetail: "Fernhill Hospital",
              startedAt: "2026-11-17T12:00:00.000Z",
            }),
          )!.id,
        remove: (id: string) => carePeriodService.remove(ctx, id),
      },
      todo: {
        table: "todo",
        make: async () => ok(await todoService.create(ctx, { groupId, title: "Call the pharmacy" }))!.id,
        remove: (id: string) => todoService.remove(ctx, id),
      },
    } as const;
    const files = [];
    for (const subject of ["provider", "medication", "carePeriod", "todo"] as const)
      for (const days of [31, 29, null]) {
        const { table, make, remove } = records[subject];
        const id = await make();
        const file = await add(w.caretaker, groupId, { noteOf: { subject, id } });
        if (days !== null) {
          ok(await remove(id));
          await sqlOf(`UPDATE ${table} SET deleted_at = $2 WHERE id = $1`, [id, await ago(days * DAY)]);
        }
        files.push({ file, subject, days });
      }

    expect((await purge()).entryDeleted).toBeGreaterThanOrEqual(4);
    for (const { file, subject, days } of files)
      expect({ subject, days, kept: await kept(file) }).toEqual({ subject, days, kept: days !== 31 });
  });

  it("takes the files of the longest-deleted notes first when a run's cap is reached", async () => {
    const w = await world();
    const laterNote = await w.note();
    const earlierNote = await w.note();
    const onLater = await add(w.caretaker, w.groupId, { entryId: laterNote });
    const onEarlier = await add(w.caretaker, w.groupId, { entryId: earlierNote });
    for (const [entry, days] of [
      [laterNote, 300],
      [earlierNote, 400],
    ] as const) {
      ok(await timelineEntryService.remove(w.u.caretaker.ctx, entry));
      await sqlOf(`UPDATE timeline_entry SET deleted_at = $2 WHERE id = $1`, [entry, await ago(days * DAY)]);
    }

    const result = ok(
      await documentPurgeService.purge({
        now: await dbNow(),
        store: store(),
        limits: { batchSize: 1, maxBatches: 1 },
      }),
    );
    expect(result).toMatchObject({ entryDeleted: 1 });
    expect(await kept(onEarlier)).toBe(false);
    expect(await kept(onLater)).toBe(true);
  });

  it("takes an upload begun 25 hours ago and never confirmed, and keeps one begun an hour ago", async () => {
    const w = await world();
    const stale = await add(w.caretaker, w.groupId, { pending: true });
    const fresh = await add(w.caretaker, w.groupId, { pending: true });
    await backdate(stale.id, "created_at", await ago(25 * 60 * 60 * 1000));
    await backdate(fresh.id, "created_at", await ago(60 * 60 * 1000));

    const result = await purge();
    expect(result.unconfirmed).toBeGreaterThanOrEqual(1);
    expect(await kept(stale)).toBe(false);
    expect(await kept(fresh)).toBe(true);
  });

  it("keeps a file removed 29 days ago and restored before the run", async () => {
    const w = await world();
    const file = await add(w.caretaker, w.groupId);
    await w.caretaker.documents.remove({ id: file.id });
    await backdate(file.id, "deleted_at", await ago(29 * DAY));
    await w.caretaker.documents.restore({ id: file.id });

    await purge();
    expect(await kept(file)).toBe(true);
  });

  it("finishes when one object fails to go, keeping it queued, and removes it on a later run", async () => {
    const w = await world();
    const files = [await add(w.caretaker, w.groupId), await add(w.caretaker, w.groupId)];
    for (const file of files) {
      await w.caretaker.documents.remove({ id: file.id });
      await backdate(file.id, "deleted_at", await ago(31 * DAY));
    }
    const stuck = files[0]!.keys[0]!;
    const real = store();
    const failing: FileStore = {
      ...real,
      remove: (key) => (key === stuck ? Promise.reject(new Error("store down")) : real.remove(key)),
    };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await purge(failing);
    expect(result.objectsFailed).toBe(1);
    for (const file of files) expect(await rowExists(file.id)).toBe(false);
    expect(await stored([stuck, files[0]!.keys[1]!, ...files[1]!.keys])).toEqual([300, null, null, null]);
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0]![0])).toContain(stuck);
    const keys = files.flatMap((file) => file.keys);
    expect(await queued(keys)).toEqual([stuck]);

    const retried = await purge(real, documentPurgeService.QUEUED_PURGE_AFTER_MS + 1000);
    expect(retried.objectsFailed).toBe(0);
    expect(await stored([stuck])).toEqual([null]);
    expect(await queued(keys)).toEqual([]);
  });

  it("keeps a purged file's object while another document names its key, and removes its unnamed preview", async () => {
    const w = await world();
    const purged = await add(w.caretaker, w.groupId);
    const sharer = await add(w.caretaker, w.groupId);
    await sqlOf(`UPDATE recipient_document SET file_key = $2 WHERE id = $1`, [sharer.id, purged.keys[0]]);
    await w.caretaker.documents.remove({ id: purged.id });
    await backdate(purged.id, "deleted_at", await ago(31 * DAY));

    await purge();
    expect(await rowExists(purged.id)).toBe(false);
    expect(await stored(purged.keys)).toEqual([300, null]);
    expect(await queued(purged.keys)).toEqual([]);
  });

  it("keeps a deleted group's object while another group's document names its key", async () => {
    const deleted = await world();
    const other = await world();
    const file = await add(deleted.caretaker, deleted.groupId);
    const sharer = await add(other.caretaker, other.groupId);
    await sqlOf(`UPDATE recipient_document SET file_key = $2 WHERE id = $1`, [sharer.id, file.keys[0]]);
    ok(
      await careGroupService.remove(deleted.u.owner.ctx, {
        groupId: deleted.groupId,
        confirmName: deleted.group.name,
      }),
    );

    await purge(undefined, documentPurgeService.QUEUED_PURGE_AFTER_MS + 1000);
    expect(await stored(file.keys)).toEqual([300, null]);
    expect(await queued(file.keys)).toEqual([]);
  });

  it("does nothing without a store", async () => {
    const w = await world();
    const file = await add(w.caretaker, w.groupId);
    await w.caretaker.documents.remove({ id: file.id });
    await backdate(file.id, "deleted_at", await ago(31 * DAY));

    expect(await documentPurgeService.purge({ store: null })).toEqual({ skipped: true });
    expect(await kept(file)).toBe(true);
  });
});
