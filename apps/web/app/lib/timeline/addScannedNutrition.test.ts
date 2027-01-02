import type { SyncDb } from "../sync/index";

import { beforeEach, expect, it, vi } from "vitest";
import { addScannedNutrition } from "./addScannedNutrition";

// The device's write stands in: it takes the entry, refuses it, or fails.
const there = vi.hoisted(() => ({
  written: [] as { input: unknown; id: string }[],
  answer: "ok",
  actions: [] as { undo: () => unknown }[],
  removed: [] as string[],
}));
vi.mock("./timeline.sync", () => ({
  createEntry: (_db: unknown, _group: string, input: unknown, id: string) => {
    if (there.answer === "fails") return Promise.reject(new Error("the device refused"));
    if (there.answer === "refuses") return Promise.resolve({ ok: false, error: "No", issues: [] });
    there.written.push({ input, id });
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
  recordAction: (action: { undo: () => unknown }) => {
    there.actions.push(action);
    return action;
  },
}));

const db = {} as SyncDb;
const FOOD = {
  title: "Oat Crunch",
  at: "2027-01-01T12:00:00.000Z",
  details: { item: "food" as const, portion: "all" as const, energy: 230 },
};

beforeEach(() => {
  Object.assign(there, { written: [], answer: "ok", actions: [], removed: [] });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

it("one entry is written, and its Undo removes that one", async () => {
  expect(await addScannedNutrition(db, "group", FOOD)).toMatchObject({ ok: true });
  expect(there.written).toHaveLength(1);
  expect(there.written[0]!.input).toMatchObject({
    kind: "nutrition",
    title: "Oat Crunch",
    occurredAt: FOOD.at,
    details: FOOD.details,
  });
  await there.actions[0]!.undo();
  expect(there.removed).toEqual([there.written[0]!.id]);
});

it("a write that is refused or fails says so and leaves no Undo", async () => {
  for (const answer of ["refuses", "fails"] as const) {
    there.answer = answer;
    expect(await addScannedNutrition(db, "group", FOOD)).toHaveProperty("failed");
  }
  expect(there.actions).toEqual([]);
});
