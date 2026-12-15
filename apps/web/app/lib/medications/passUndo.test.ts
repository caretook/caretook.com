import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearRecentActions,
  RECENT_ACTION_MS,
  recentActions,
  recordAction,
  setRecentActionsDeps,
  undoAction,
} from "~/lib/app-shell/recentActions";
import {
  clearUndo,
  doseUndoLabel,
  endUndo,
  isOffered,
  offerUndo,
  subscribeUndo,
  UNDO_MS,
  UNDO_TOAST_PLACE,
  undoFor,
  undoSnapshot,
} from "./passUndo";

const round = { groupId: "g", label: "Morning logged", doseIds: ["a", "b"] };

const toast = vi.fn(() => "t");

// The sync modules are loaded on use; these stand in for the device's copy.
const writes = vi.hoisted(() => ({
  removeEntries: vi.fn(),
  removeDoses: vi.fn(),
  restorePassLog: vi.fn(),
}));
vi.mock("~/lib/sync", () => ({ getSync: () => "db" }));
vi.mock("~/lib/assistant/quickEntry.sync", () => ({ removeEntries: writes.removeEntries }));
vi.mock("~/lib/medications/medications.sync", () => ({
  removeDoses: writes.removeDoses,
  liveDoses: (_db: unknown, ids: string[]) =>
    Promise.resolve(ids.map((id) => ({ id, details: { note: `note ${id}` } }))),
}));
vi.mock("~/lib/medications/passLogs.sync", () => ({ restorePassLog: writes.restorePassLog }));
vi.mock("~/lib/timeline/entryMemberNames.sync", () => ({
  typedNames: (_db: unknown, ids: string[]) =>
    Promise.resolve(ids.slice(0, 1).map((entryId) => ({ id: "n1", entryId, name: "Rosa" }))),
}));

describe("passUndo", () => {
  beforeEach(() => setRecentActionsDeps({ toast, dismissToast: () => {} }));
  afterEach(() => {
    clearUndo();
    clearRecentActions();
    setRecentActionsDeps();
    toast.mockClear();
    Object.values(writes).forEach((write) => write.mockReset());
  });

  it("offers Undo for 20 s", () => {
    expect(UNDO_MS).toBe(20_000);
  });

  it("offers Undo for its group until it expires", () => {
    offerUndo(round, 1000);
    expect(undoFor("g", { now: 1000 })?.doseIds).toEqual(["a", "b"]);
    expect(undoFor("g", { now: 1000 + UNDO_MS - 1 })).not.toBeNull();
    expect(undoFor("g", { now: 1000 + UNDO_MS })).toBeNull();
    expect(undoFor("other", { now: 1000 })).toBeNull();
  });

  it("a newer round replaces it, and clearing an older key leaves the newer", () => {
    offerUndo(round, 1000);
    const first = undoSnapshot()!.key;
    offerUndo({ ...round, label: "Evening logged", doseIds: ["c"] }, 2000);
    clearUndo(first);
    expect(undoFor("g", { now: 2000 })?.label).toBe("Evening logged");
    clearUndo();
    expect(undoSnapshot()).toBeNull();
  });

  it("toasts' offers each stand beside the others and a line's, and each undo is its own", async () => {
    writes.removeDoses.mockResolvedValue({ ok: true });
    writes.removeEntries.mockResolvedValue({ ok: true });
    const line = offerUndo(round, 1000);
    const a = offerUndo({ groupId: "g", label: "A", doseIds: ["x"], place: UNDO_TOAST_PLACE }, 1000);
    const b = offerUndo({ groupId: "g", label: "B", doseIds: ["y"], place: UNDO_TOAST_PLACE }, 1000);
    const entry = { groupId: "g", label: "C", doseIds: [], place: UNDO_TOAST_PLACE };
    const c = offerUndo({ ...entry, entryIds: ["n"] }, 1000);
    const d = offerUndo({ ...entry, entryIds: ["m"] }, 1000);
    const offered = () => [line, a, b, c, d].map((offer) => isOffered(offer.key));
    expect(offered()).toEqual([true, true, true, true, true]);
    expect(undoFor("g", { now: 1000 })).toBe(line);

    const idOf = (offer: unknown) => recentActions("g", 1000).find((x) => x.data === offer)!.id;
    setRecentActionsDeps({ toast, dismissToast: () => {}, now: () => 1000 });
    vi.spyOn(Date, "now").mockReturnValue(1000);
    try {
      await undoAction(idOf(a));
      expect(offered()).toEqual([true, false, true, true, true]);
      await undoAction(idOf(c));
      expect(offered()).toEqual([true, false, true, false, true]);
    } finally {
      vi.mocked(Date.now).mockRestore();
    }
    expect(writes.removeDoses.mock.calls).toEqual([["db", ["x"]]]);
    expect(writes.removeEntries.mock.calls).toEqual([["db", ["n"]]]);
  });

  it("one dose is a round of its own, and the offer comes back to its caller", () => {
    const offer = offerUndo({ groupId: "g", label: doseUndoLabel("Tylenol", "given"), doseIds: ["d"] }, 1000);
    expect(offer).toBe(undoSnapshot());
    expect(offer).toMatchObject({ label: "Tylenol logged", doseIds: ["d"], expiresAt: 1000 + UNDO_MS });
  });

  it("names one dose by what it was", () => {
    expect(doseUndoLabel("Tylenol", "given")).toBe("Tylenol logged");
    expect(doseUndoLabel("Tylenol", "skipped")).toBe("Tylenol marked skipped");
    expect(doseUndoLabel("Tylenol", "refused")).toBe("Tylenol marked refused");
  });

  it("an offer with a place is shown only there", () => {
    offerUndo({ ...round, entryIds: ["n"], place: "quickEntry" }, 1000);
    expect(undoFor("g", { now: 1000 })).toBeNull();
    expect(undoFor("g", { now: 1000, place: "quickEntry" })?.entryIds).toEqual(["n"]);
    expect(undoFor("g", { now: 1000, place: "now" })).toBeNull();
  });

  it("tells subscribers", () => {
    const listener = vi.fn();
    const stop = subscribeUndo(listener);
    offerUndo(round);
    clearUndo();
    stop();
    offerUndo(round);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("is a recent action of its group, with its label and no toast of the store's", () => {
    const offer = offerUndo({ ...round, entryIds: ["n"], place: "quickEntry" }, 1000);
    const [action] = recentActions("g");
    expect(action).toMatchObject({ label: "Morning logged", data: offer });
    expect(action?.data).toMatchObject({ doseIds: ["a", "b"], entryIds: ["n"], place: "quickEntry" });
    expect(recentActions("other")).toEqual([]);
    expect(toast).not.toHaveBeenCalled();
  });

  it("a newer round hides the older one, which stays in the store", () => {
    offerUndo(round, 1000);
    const newer = offerUndo({ ...round, label: "Evening logged", doseIds: ["c"] }, 2000);
    expect(recentActions("g").map((a) => a.label)).toEqual(["Evening logged", "Morning logged"]);
    expect(undoSnapshot()).toBe(newer);
    expect(undoFor("g", { now: 2000 })).toBe(newer);
  });

  it("the newer one undone, the older doesn't show again but stays", async () => {
    writes.removeDoses.mockResolvedValue({ ok: true });
    offerUndo(round);
    const newer = offerUndo({ ...round, label: "Evening logged", doseIds: ["c"] });
    await undoAction(recentActions("g")[0]!.id);
    expect(writes.removeDoses).toHaveBeenCalledWith("db", ["c"]);
    expect(isOffered(newer.key)).toBe(false);
    expect(undoSnapshot()).toBeNull();
    expect(recentActions("g").map((a) => a.label)).toEqual(["Morning logged"]);
  });

  it("endUndo hides a dose offer and keeps it, and tells subscribers", () => {
    const { key } = offerUndo(round, 1000);
    expect(undoSnapshot()).not.toBeNull();
    const listener = vi.fn();
    const stop = subscribeUndo(listener);
    endUndo(key);
    stop();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(undoSnapshot()).toBeNull();
    expect(undoFor("g", { now: 1000 })).toBeNull();
    expect(isOffered(key)).toBe(true);
    expect(recentActions("g")).toHaveLength(1);
  });

  it("endUndo drops an offer with other entries; a newer offer drops it at once", () => {
    const first = offerUndo({ ...round, entryIds: ["n"] }, 1000);
    endUndo(first.key);
    expect(isOffered(first.key)).toBe(false);
    const second = offerUndo({ ...round, entryIds: ["n"] }, 2000);
    offerUndo(round, 3000);
    expect(isOffered(second.key)).toBe(false);
    expect(recentActions("g")).toHaveLength(1);
  });

  it("clearUndo(key) drops an older one", () => {
    const older = offerUndo(round, 1000);
    const newer = offerUndo({ ...round, doseIds: ["c"] }, 2000);
    clearUndo(older.key);
    expect(isOffered(older.key)).toBe(false);
    expect(undoSnapshot()).toBe(newer);
  });

  it("another kind of action neither replaces it nor is taken for it", () => {
    recordAction({
      groupId: "g",
      label: "Done: Call the pharmacy",
      undo: () => Promise.resolve({ ok: true }),
    });
    expect(undoSnapshot()).toBeNull();
    offerUndo(round, 1000);
    recordAction({ groupId: "g", label: "Done: Pack the bag", undo: () => Promise.resolve({ ok: true }) });
    expect(undoFor("g", { now: 1000 })?.label).toBe("Morning logged");
    clearUndo();
    expect(recentActions("g").map((a) => a.label)).toEqual(["Done: Pack the bag", "Done: Call the pharmacy"]);
  });

  it("clearUndo removes it from the store; an older key's leaves it", () => {
    const { key } = offerUndo(round, 1000);
    clearUndo("older");
    expect(recentActions("g")).toHaveLength(1);
    clearUndo(key);
    expect(recentActions("g")).toEqual([]);
    expect(undoSnapshot()).toBeNull();
  });

  it("clearing the recent actions (sign-out) ends it", () => {
    offerUndo(round, 1000);
    clearRecentActions();
    expect(undoSnapshot()).toBeNull();
    expect(undoFor("g", { now: 1000 })).toBeNull();
  });

  it("keeps one snapshot until the store changes", () => {
    offerUndo(round, 1000);
    expect(undoSnapshot()).toBe(undoSnapshot());
  });

  describe("as time passes", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      writes.removeDoses.mockResolvedValue({ ok: true });
      writes.removeEntries.mockResolvedValue({ ok: true });
      writes.restorePassLog.mockResolvedValue({ ok: true });
    });
    afterEach(() => vi.useRealTimers());

    it("an offer with other entries leaves the store after 20 s with nothing mounted", () => {
      offerUndo({ ...round, entryIds: ["n"], place: "quickEntry" });
      vi.advanceTimersByTime(UNDO_MS - 1);
      expect(recentActions("g")).toHaveLength(1);
      vi.advanceTimersByTime(1);
      expect(recentActions("g")).toEqual([]);
    });

    it("one shown as a toast stays until it's ended (its toast gone)", () => {
      const { key } = offerUndo({ ...round, entryIds: ["n"], place: UNDO_TOAST_PLACE });
      vi.advanceTimersByTime(UNDO_MS * 3);
      expect(isOffered(key)).toBe(true);
      endUndo(key);
      expect(isOffered(key)).toBe(false);
    });

    it("before the end, undo removes the doses, or the whole line, and records nothing", async () => {
      offerUndo(round);
      await undoAction(recentActions("g")[0]!.id);
      expect(writes.removeDoses).toHaveBeenCalledWith("db", ["a", "b"]);
      offerUndo({ ...round, entryIds: ["n"] });
      await undoAction(recentActions("g")[0]!.id);
      expect(writes.removeEntries).toHaveBeenCalledWith("db", ["a", "b", "n"]);
      expect(recentActions("g")).toEqual([]);
    });

    const restorable = async () => {
      await undoAction(recentActions("g")[0]!.id);
      expect(writes.removeDoses).toHaveBeenCalledWith("db", ["a", "b"]);
      const [deleted, ...rest] = recentActions("g");
      expect(deleted?.label).toBe("Dose deleted");
      expect(rest).toEqual([]);
      await undoAction(deleted!.id);
      expect(writes.restorePassLog).toHaveBeenCalledWith("db", [
        { id: "a", details: { note: "note a" }, names: [{ id: "n1", entryId: "a", name: "Rosa" }] },
        { id: "b", details: { note: "note b" }, names: [] },
      ]);
      expect(recentActions("g")).toEqual([]);
    };

    it("an ended dose offer's undo can itself be undone", async () => {
      endUndo(offerUndo(round).key);
      await restorable();
    });

    it("so can a toast's, undone after 20 s with nothing mounted", async () => {
      offerUndo({ ...round, place: "toast" });
      vi.advanceTimersByTime(UNDO_MS);
      expect(undoSnapshot()).toBeNull();
      await restorable();
    });

    it("and one whose timer is late", async () => {
      offerUndo(round);
      vi.setSystemTime(Date.now() + UNDO_MS);
      await restorable();
    });

    it("a refused undo of an ended offer records no delete", async () => {
      writes.removeDoses.mockResolvedValue({ ok: false, error: "No" });
      endUndo(offerUndo(round).key);
      expect(await undoAction(recentActions("g")[0]!.id)).toEqual({ ok: false, error: "No" });
      expect(recentActions("g").map((a) => a.label)).toEqual(["Morning logged"]);
      expect(undoSnapshot()).toBeNull();
    });

    it("an expired line's undo writes nothing and isn't listed again", async () => {
      offerUndo({ ...round, entryIds: ["n"] });
      vi.setSystemTime(Date.now() + UNDO_MS);
      expect(await undoAction(recentActions("g")[0]!.id)).toEqual({ ok: true });
      expect(writes.removeEntries).not.toHaveBeenCalled();
      expect(writes.removeDoses).not.toHaveBeenCalled();
      expect(recentActions("g")).toEqual([]);
    });

    it("after 30 min none is left", () => {
      offerUndo(round);
      offerUndo({ ...round, doseIds: ["c"] });
      vi.advanceTimersByTime(RECENT_ACTION_MS - 1);
      expect(recentActions("g")).toHaveLength(2);
      vi.advanceTimersByTime(1);
      expect(recentActions("g")).toEqual([]);
    });
  });
});
