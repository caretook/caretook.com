import type { SyncDb } from "../sync/index";

import { beforeEach, expect, it, vi } from "vitest";
import { addScannedVitals } from "./addScannedVitals";

// The device's writes stand in: a set of entry ids, a create that can fail at one id, a remove that can fail.
const there = vi.hoisted(() => ({
  ids: new Set<string>(),
  failAt: null as string | null,
  removes: true,
  creates: [] as string[],
}));
vi.mock("./timeline.sync", () => ({
  readRows: (_db: unknown, { params }: { params: string[] }) =>
    Promise.resolve(there.ids.has(params[0]!) ? [{ id: params[0] }] : []),
  createEntry: (_db: unknown, _group: string, _input: unknown, id: string) => {
    if (id === there.failAt) return Promise.resolve({ ok: false, error: "no", issues: [] });
    there.creates.push(id);
    there.ids.add(id);
    return Promise.resolve({ ok: true });
  },
}));
vi.mock("../assistant/quickEntry.sync", () => ({
  removeEntries: (_db: unknown, ids: readonly string[]) => {
    if (!there.removes) return Promise.reject(new Error("the device refused"));
    for (const id of ids) there.ids.delete(id);
    return Promise.resolve({ ok: true });
  },
}));
vi.mock("../app-shell/recentActions", () => ({ recordAction: vi.fn() }));

const db = {} as SyncDb;
const photo = (id: string) => ({
  id,
  at: 1_800_000_000_000,
  readings: [{ type: "heartRate" as const, value: 61 }],
});

beforeEach(() => {
  there.ids.clear();
  there.creates = [];
  there.failAt = null;
  there.removes = true;
});

it("a write that fails takes back the ones before it: all or none", async () => {
  there.failAt = "b";
  const said = await addScannedVitals(db, "group", [photo("a"), photo("b")]);
  expect(said).toMatchObject({ row: 1 });
  expect([...there.ids]).toEqual([]);
});

it("a reading left by a rollback that failed is not written twice by the next Save", async () => {
  there.failAt = "b";
  there.removes = false;
  expect(await addScannedVitals(db, "group", [photo("a"), photo("b")])).toMatchObject({ row: 1 });
  expect([...there.ids]).toEqual(["a"]);

  there.failAt = null;
  expect(await addScannedVitals(db, "group", [photo("a"), photo("b")])).toEqual({ ok: true });
  expect(there.creates).toEqual(["a", "b"]);
  expect([...there.ids].sort()).toEqual(["a", "b"]);
});
