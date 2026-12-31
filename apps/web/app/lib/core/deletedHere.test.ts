import { afterEach, beforeEach, expect, it, vi } from "vitest";

const ID = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2bc00001";

/** The module as a fresh page load has it: nothing in memory. */
const reload = async () => {
  vi.resetModules();
  return import("./deletedHere");
};

beforeEach(() => {
  const items = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("knows a record deleted here after a reload, until sign-out", async () => {
  (await reload()).keepDeletedHere(ID);
  const after = await reload();
  expect(after.isDeletedHere(ID)).toBe(true);
  after.forgetDeletedHere();
  expect(after.isDeletedHere(ID)).toBe(false);
  expect((await reload()).isDeletedHere(ID)).toBe(false);
});

it("still knows it in this page where storage is refused", async () => {
  const fail = () => {
    throw new Error("denied");
  };
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("sessionStorage", { getItem: fail, setItem: fail, removeItem: fail });
  const here = await reload();
  here.keepDeletedHere(ID);
  expect(here.isDeletedHere(ID)).toBe(true);
});
