import type { InsurancePlan } from "@caretook/data/schema";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// What the server took of a group's insurance plans ahead of the device's
// copy outlives a reload (B-3111): a module loaded afresh, as after one,
// still reads it from the tab's storage. All names and numbers are made up.

/** A sessionStorage stand-in, with `length` and `key` as the real one has them. */
const memoryStorage = () => {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, String(value)),
    removeItem: (key: string) => void items.delete(key),
    key: (i: number) => [...items.keys()][i] ?? null,
    get length() {
      return items.size;
    },
  };
};

const throwingStorage = () => {
  const fail = () => {
    throw new Error("denied");
  };
  return { getItem: fail, setItem: fail, removeItem: fail, key: fail, length: 0 };
};

const plan = (id: string, insurer: string): InsurancePlan => ({
  id,
  rank: "other",
  insurer,
  planName: null,
  memberId: "XJ-000-1111",
  groupNumber: null,
  phone: null,
});
const before = [plan("0b6f3c1e-5d1a-4c2e-9a77-3f1d2bc00001", "Northwind Health")];
const sent = [...before, plan("0b6f3c1e-5d1a-4c2e-9a77-3f1d2bc00002", "Contoso Mutual")];
const taken = { sent, known: [JSON.stringify(before)] };

/** The module as a fresh page load has it: nothing in memory. */
const reload = async () => {
  vi.resetModules();
  return import("./takenPlans");
};

let storage: ReturnType<typeof memoryStorage>;
const warned = vi.spyOn(console, "warn");
beforeEach(() => {
  warned.mockReset();
  storage = memoryStorage();
  vi.stubGlobal("sessionStorage", storage);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("takenPlans", () => {
  it("outlives a reload, per user and group, until the device catches up", async () => {
    const first = await reload();
    first.keepTakenPlans("u-1", "g-1", taken);
    const after = await reload();
    expect(after.takenPlans("u-1", "g-1")).toEqual(taken);
    expect(after.takenPlans("u-2", "g-1")).toBeUndefined();
    expect(after.takenPlans("u-1", "g-2")).toBeUndefined();
    after.keepTakenPlans("u-1", "g-1", undefined);
    expect((await reload()).takenPlans("u-1", "g-1")).toBeUndefined();
  });

  it("reads nothing from a stored value that isn't a record", async () => {
    const { takenPlans } = await reload();
    const key = "caretook:takenPlans:u-1:g-1";
    for (const raw of [
      "not json",
      "null",
      JSON.stringify({ sent, known: [1] }),
      JSON.stringify({ known: [] }),
    ]) {
      storage.setItem(key, raw);
      expect(takenPlans("u-1", "g-1")).toBeUndefined();
    }
    storage.setItem(key, JSON.stringify({ sent: [{ ...sent[0], id: 7 }], known: [] }));
    expect(takenPlans("u-1", "g-1")).toBeUndefined();
  });

  it("is forgotten at sign-out, everyone's, leaving the tab's other storage", async () => {
    const { keepTakenPlans, forgetTakenPlans, takenPlans } = await reload();
    storage.setItem("caretook:other", "kept");
    keepTakenPlans("u-1", "g-1", taken);
    keepTakenPlans("u-2", "g-2", taken);
    forgetTakenPlans();
    expect(takenPlans("u-1", "g-1")).toBeUndefined();
    expect(takenPlans("u-2", "g-2")).toBeUndefined();
    expect(storage.length).toBe(1);
  });

  it("keeps it in memory when storage refuses", async () => {
    vi.stubGlobal("sessionStorage", throwingStorage());
    const { keepTakenPlans, forgetTakenPlans, takenPlans } = await reload();
    keepTakenPlans("u-1", "g-1", taken);
    expect(takenPlans("u-1", "g-1")).toEqual(taken);
    expect(() => forgetTakenPlans()).not.toThrow();
    expect(takenPlans("u-1", "g-1")).toBeUndefined();
  });

  it("says when storage fails, without the plans or whose they are", async () => {
    const quoting = () => {
      throw new Error(`can't store ${JSON.stringify(taken)}`);
    };
    const { takenPlans, keepTakenPlans, forgetTakenPlans } = await reload();
    expect(takenPlans("u-1", "g-1")).toBeUndefined();
    expect(warned).not.toHaveBeenCalled(); // nothing stored is no failure

    storage.setItem("caretook:takenPlans:u-1:g-1", `{"sent":"${sent[0]!.insurer}`);
    takenPlans("u-1", "g-1");
    storage.setItem("caretook:takenPlans:u-1:g-1", JSON.stringify({ sent }));
    takenPlans("u-1", "g-1");
    expect(warned).toHaveBeenCalledTimes(2);

    vi.stubGlobal("sessionStorage", { getItem: quoting, setItem: quoting, key: quoting, length: 1 });
    takenPlans("u-1", "g-1");
    keepTakenPlans("u-1", "g-1", taken);
    forgetTakenPlans();
    expect(warned).toHaveBeenCalledTimes(5);
    expect(JSON.stringify(warned.mock.calls)).not.toMatch(/Northwind|XJ-000|u-1|g-1/);
  });
});
