import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearRecentActions,
  recentActions,
  recordAction,
  setRecentActionsDeps,
} from "~/lib/app-shell/recentActions";
import {
  clearUndo,
  doseUndoLabel,
  offerUndo,
  subscribeUndo,
  UNDO_MS,
  undoFor,
  undoSnapshot,
} from "./passUndo";

const round = { groupId: "g", label: "Morning logged", doseIds: ["a", "b"] };

const toast = vi.fn(() => "t");

describe("passUndo", () => {
  beforeEach(() => setRecentActionsDeps({ toast, dismissToast: () => {} }));
  afterEach(() => {
    clearUndo();
    clearRecentActions();
    setRecentActionsDeps();
    toast.mockClear();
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

  it("a newer round takes the older one's place in the store", () => {
    offerUndo(round, 1000);
    offerUndo({ ...round, label: "Evening logged", doseIds: ["c"] }, 2000);
    expect(recentActions("g").map((a) => a.label)).toEqual(["Evening logged"]);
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
});
