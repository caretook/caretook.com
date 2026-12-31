import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { feltSave } from "../core/savedTap";
import { changedPrior, editUndoGuard, recordEdit, sameValue } from "./editUndo";
import { clearRecentActions, recentActions, setRecentActionsDeps, undoAction } from "./recentActions";

vi.mock("../core/savedTap", () => ({ feltSave: vi.fn() }));

const GROUP = "group-1";
let toasts: string[];

beforeEach(() => {
  toasts = [];
  setRecentActionsDeps({
    toast: ({ message }) => {
      toasts.push(message);
      return `t${toasts.length}`;
    },
    dismissToast: () => {},
    now: () => 1_000_000,
  });
});
afterEach(() => {
  clearRecentActions();
  setRecentActionsDeps();
});

describe("sameValue", () => {
  it("takes blank text and null alike, times by instant, arrays and objects by value", () => {
    expect(sameValue("", null)).toBe(true);
    expect(sameValue(undefined, null)).toBe(true);
    expect(sameValue("2026-01-02T10:00:00.000Z", "2026-01-02T10:00:00+00:00")).toBe(true);
    expect(sameValue(new Date("2026-01-02T10:00:00Z"), "2026-01-02T10:00:00.000Z")).toBe(true);
    expect(sameValue(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameValue(["a", "b"], ["b", "a"])).toBe(false);
    expect(sameValue({ a: 1, b: { c: "" } }, { b: { c: null }, a: 1 })).toBe(true);
    expect(sameValue("Dizzy", "Dizzy ")).toBe(false);
  });
});

describe("changedPrior", () => {
  it("gives the changed fields at their values before, skipping unset ones", () => {
    expect(
      changedPrior({ title: "Old", body: null, place: "Home" }, { title: "New", body: "", place: undefined }),
    ).toEqual({ title: "Old" });
    expect(changedPrior({ body: "x" }, { body: null })).toEqual({ body: "x" });
    expect(changedPrior({}, { body: "x" })).toEqual({ body: null });
  });

  it("leaves out a before key that after doesn't set, so a rename's Undo resends no audience", () => {
    expect(changedPrior({ name: "Old", audience: "all" }, { name: "New" })).toEqual({ name: "Old" });
  });
});

describe("recordEdit", () => {
  it("is felt once a save changed something, unless quiet", () => {
    vi.mocked(feltSave).mockClear();
    const edit = {
      groupId: GROUP,
      name: "A",
      key: "t:1",
      before: { title: "A" },
      write: () => Promise.resolve({ ok: true }),
    };
    recordEdit({ ...edit, after: { title: "A" } });
    recordEdit({ ...edit, after: { title: "B" }, quiet: true });
    expect(feltSave).not.toHaveBeenCalled();
    recordEdit({ ...edit, after: { title: "B" } });
    expect(feltSave).toHaveBeenCalledTimes(1);
  });

  it("records nothing when nothing changed", () => {
    const write = vi.fn(() => Promise.resolve({ ok: true }));
    expect(
      recordEdit({
        groupId: GROUP,
        name: "A",
        key: "t:1",
        before: { title: "A" },
        after: { title: "A" },
        write,
      }),
    ).toBeNull();
    expect(recentActions(GROUP)).toEqual([]);
    expect(toasts).toEqual([]);
  });

  it("says Saved, and its Undo writes back only the changed fields", async () => {
    const write = vi.fn(() => Promise.resolve({ ok: true }));
    const action = recordEdit({
      groupId: GROUP,
      name: "New",
      key: "t:1",
      before: { title: "Old", body: "Same" },
      after: { title: "New", body: "Same" },
      write,
    });
    expect(toasts).toEqual(["Saved: New"]);
    expect(await undoAction(action!.id)).toEqual({ ok: true });
    expect(write).toHaveBeenCalledWith({ title: "Old" });
  });

  it("joins saves to one record, keeping the earliest prior of each field", async () => {
    const write = vi.fn(() => Promise.resolve({ ok: true }));
    recordEdit({
      groupId: GROUP,
      name: "B",
      key: "t:1",
      before: { title: "A" },
      after: { title: "B" },
      write,
    });
    recordEdit({
      groupId: GROUP,
      name: "C",
      key: "t:1",
      before: { title: "B", body: "x" },
      after: { title: "C", body: "y" },
      write,
    });
    recordEdit({
      groupId: GROUP,
      name: "Other",
      key: "t:2",
      before: { title: "P" },
      after: { title: "Q" },
      write,
    });
    const [other, joined] = recentActions(GROUP);
    expect(joined?.label).toBe("Saved: C");
    expect(other?.label).toBe("Saved: Other");
    await undoAction(joined!.id);
    expect(write).toHaveBeenCalledWith({ title: "A", body: "x" });
  });

  it("a quiet save shows no toast and joins no other save to its record: each keeps its own Undo", async () => {
    const write = vi.fn(() => Promise.resolve({ ok: true }));
    const save = (before: Record<string, string>, after: Record<string, string>) =>
      recordEdit({ groupId: GROUP, name: "B", key: "t:1", before, after, write, quiet: true });
    const first = save({ refills: "1" }, { refills: "2" });
    const second = save({ quantity: "30" }, { quantity: "60" });
    expect(toasts).toEqual([]);
    expect(second?.id).not.toBe(first?.id);
    await undoAction(second!.id);
    expect(write).toHaveBeenCalledWith({ quantity: "30" });
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("fails with the store's error when the write fails (the record gone)", async () => {
    const write = vi.fn(() => Promise.resolve({ ok: false }));
    const action = recordEdit({
      groupId: GROUP,
      name: "B",
      key: "t:1",
      before: { title: "A" },
      after: { title: "B" },
      write,
    });
    expect(await undoAction(action!.id)).toEqual({ ok: false, error: "Couldn't undo that. Try again." });
  });
});

describe("editUndoGuard", () => {
  let cached: string | null;
  beforeEach(() => {
    cached = JSON.stringify({ id: "user-a" });
    vi.stubGlobal("localStorage", { getItem: () => cached });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("holds while the save's user keeps the device; not once another signs in or the actions are cleared", () => {
    expect(editUndoGuard("user-a")()).toBe(true);
    expect(editUndoGuard("user-b")()).toBe(false);

    const signedIn = editUndoGuard("user-a");
    cached = JSON.stringify({ id: "user-b" });
    expect(signedIn()).toBe(false);

    cached = JSON.stringify({ id: "user-a" });
    const cleared = editUndoGuard("user-a");
    clearRecentActions();
    expect(cleared()).toBe(false);

    cached = null;
    expect(editUndoGuard("user-a")()).toBe(false);
  });
});
