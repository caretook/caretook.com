import type { SyncDb } from "../sync/index";

import { beforeEach, expect, it, vi } from "vitest";
import { addScannedVitals } from "./addScannedVitals";

// The device's one write stands in: it takes every entry or none, refuses one by its row, or fails whole.
const there = vi.hoisted(() => ({
  written: [] as string[][],
  refuse: null as number | null,
  fails: false,
  actions: [] as { undo: () => unknown }[],
  removed: [] as string[],
}));
vi.mock("./timeline.sync", () => ({
  createEntries: (_db: unknown, _group: string, entries: readonly { id: string }[]) => {
    if (there.fails) return Promise.reject(new Error("the device refused"));
    if (there.refuse !== null)
      return Promise.resolve({ ok: false, error: "no", issues: [], row: there.refuse });
    there.written.push(entries.map((entry) => entry.id));
    return Promise.resolve({ ok: true });
  },
}));
vi.mock("../assistant/quickEntry.sync", () => ({
  removeEntries: (_db: unknown, ids: readonly string[]) => {
    there.removed.push(...ids);
    return Promise.resolve({ ok: true });
  },
}));
vi.mock("../app-shell/recentActions", () => ({
  recordAction: (action: { undo: () => unknown }) => void there.actions.push(action),
}));

const db = {} as SyncDb;
const photo = (value: number) => ({
  at: 1_800_000_000_000,
  readings: [{ type: "heartRate" as const, value }],
});

beforeEach(() => {
  Object.assign(there, { written: [], refuse: null, fails: false, actions: [], removed: [] });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

it("every photo's reading goes in one write, and one Undo takes them all back", async () => {
  expect(await addScannedVitals(db, "group", [photo(61), photo(72)])).toEqual({ ok: true });
  expect(there.written).toHaveLength(1);
  expect(there.written[0]).toHaveLength(2);
  await there.actions[0]!.undo();
  expect(there.removed).toEqual(there.written[0]);
});

it("a refused reading names its row, a write that fails says so, and neither leaves an Undo", async () => {
  there.refuse = 1;
  expect(await addScannedVitals(db, "group", [photo(61), photo(72)])).toMatchObject({ row: 1 });
  there.refuse = null;
  there.fails = true;
  const failed = await addScannedVitals(db, "group", [photo(61)]);
  expect("failed" in failed && failed.row).toBeUndefined();
  expect(there.actions).toEqual([]);
  // Tried again, it is one whole write under new ids.
  there.fails = false;
  expect(await addScannedVitals(db, "group", [photo(61)])).toEqual({ ok: true });
  expect(there.written).toHaveLength(1);
});
