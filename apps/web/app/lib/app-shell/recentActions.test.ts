import type { ToastOptions } from "~/components/ui/toastQueue";
import type { RecordInput, UndoOutcome } from "./recentActions";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  amendAction,
  clearRecentActions,
  dropAction,
  RECENT_ACTION_CAP,
  RECENT_ACTION_MS,
  RECENT_UNDO_TOAST_MS,
  recentActions,
  recentActionsSnapshot,
  recordAction,
  setRecentActionsDeps,
  subscribeRecentActions,
  undoAction,
} from "./recentActions";

/** A fake toast queue: what's shown, by id; closing one runs its onClose. */
let shown: Map<string, ToastOptions>;
let clock: number;
let toastSeq: number;

const close = (id: string) => {
  const t = shown.get(id);
  if (!t) return;
  shown.delete(id);
  t.onClose?.();
};
const messages = () => [...shown.values()].map((t) => t.message);
const onlyToast = () => {
  expect(shown.size).toBe(1);
  return [...shown.entries()][0]!;
};

beforeEach(() => {
  shown = new Map();
  clock = 1_000_000;
  toastSeq = 0;
  setRecentActionsDeps({
    toast: (options) => {
      const id = `t${++toastSeq}`;
      shown.set(id, options);
      return id;
    },
    dismissToast: close,
    now: () => clock,
  });
});

afterEach(() => {
  clearRecentActions();
  setRecentActionsDeps();
});

const ok = () => Promise.resolve<UndoOutcome>({ ok: true });
const record = (label: string, groupId = "g", extra: Partial<RecordInput> = {}) =>
  recordAction({ groupId, label, undo: ok, ...extra });
const labels = (groupId = "g") => recentActions(groupId).map((a) => a.label);

/** A todo tick, joined as `useTodoTick` joins them. */
const tick = (todoId: string, groupId = "g") => {
  const fields = (ticks: readonly string[]) => ({
    label: ticks.length === 1 ? `Done: ${ticks[0]}` : `Done: ${ticks.length} to-dos`,
    data: ticks,
    undo: ok,
  });
  return recordAction<readonly string[]>({
    groupId,
    ...fields([todoId]),
    join: {
      key: "todo-tick",
      merge: (previous) => fields([...(previous.data ?? []).filter((t) => t !== todoId), todoId]),
    },
  });
};

describe("recentActions", () => {
  it("records an action, shows its toast for 20 s with Undo, and lists the group's newest first", () => {
    record("Note deleted");
    clock += 1000;
    record("Event deleted");
    record("Elsewhere", "other");
    expect(labels()).toEqual(["Event deleted", "Note deleted"]);
    expect(labels("other")).toEqual(["Elsewhere"]);
    const [, toast] = [...shown.entries()].at(-1)!;
    expect(toast.timeout).toBe(RECENT_UNDO_TOAST_MS);
    expect(toast.undo).toBeTypeOf("function");
  });

  it("a prompt follows the label in the toast, beside its action, but isn't the entry's label", () => {
    const onAction = vi.fn();
    record("Done: Order the cake", "g", {
      prompt: "Mark “Plan the birthday” done too?",
      action: { label: "Mark done", onAction },
    });
    const [, toast] = onlyToast();
    expect(toast.message).toBe("Done: Order the cake. Mark “Plan the birthday” done too?");
    expect(toast.action?.label).toBe("Mark done");
    expect(labels()).toEqual(["Done: Order the cake"]);
  });

  it("an action expires after 30 min", () => {
    record("Note deleted");
    expect(recentActions("g", clock + RECENT_ACTION_MS - 1)).toHaveLength(1);
    expect(recentActions("g", clock + RECENT_ACTION_MS)).toEqual([]);
  });

  it("keeps at most 20 per group, dropping the oldest", () => {
    for (let i = 0; i < RECENT_ACTION_CAP + 2; i++) {
      record(`a${i}`);
      clock += 1;
    }
    record("b", "other");
    expect(RECENT_ACTION_CAP).toBe(20);
    expect(labels()).toHaveLength(RECENT_ACTION_CAP);
    expect(labels().at(-1)).toBe("a2");
    expect(labels("other")).toEqual(["b"]);
  });

  it("ticks within 20 s share one entry and label, the newest restarting the time", () => {
    const first = tick("a");
    clock += RECENT_UNDO_TOAST_MS - 1;
    tick("b");
    clock += RECENT_UNDO_TOAST_MS - 1;
    const third = tick("c");
    expect(third.id).toBe(first.id);
    expect(recentActions("g")).toHaveLength(1);
    expect(third.label).toBe("Done: 3 to-dos");
    expect(third.data).toEqual(["a", "b", "c"]);
    // The joined toast replaces the one shown.
    expect(onlyToast()[1].message).toBe("Done: 3 to-dos");
  });

  it("ticking the same todo twice lists it once", () => {
    tick("a");
    tick("b");
    expect(tick("a").data).toEqual(["b", "a"]);
  });

  it("a tick in another group starts afresh", () => {
    const first = tick("a", "g");
    const other = tick("x", "other");
    expect(other.id).not.toBe(first.id);
    expect(other.label).toBe("Done: x");
    expect(labels()).toEqual(["Done: a"]);
  });

  it("a tick after the toast went (its x, its time up) starts afresh", () => {
    const first = tick("a");
    close(onlyToast()[0]);
    const next = tick("b");
    expect(next.id).not.toBe(first.id);
    expect(next.label).toBe("Done: b");
    expect(labels()).toEqual(["Done: b", "Done: a"]);
  });

  it("undoAction runs the undo once and drops the entry", async () => {
    const undo = vi.fn(ok);
    const action = record("Note deleted", "g", { undo });
    const [first, second] = await Promise.all([undoAction(action.id), undoAction(action.id)]);
    expect(first).toEqual({ ok: true });
    expect(second).toBeNull();
    expect(undo).toHaveBeenCalledTimes(1);
    expect(labels()).toEqual([]);
    expect(shown.size).toBe(0);
  });

  it("the toast's Undo undoes its entry", async () => {
    const undo = vi.fn(ok);
    record("Note deleted", "g", { undo });
    onlyToast()[1].undo!();
    await vi.waitFor(() => expect(undo).toHaveBeenCalledTimes(1));
    expect(labels()).toEqual([]);
  });

  it("a failed undo says so in a new toast that offers Undo again", async () => {
    const undo = vi
      .fn<() => Promise<UndoOutcome>>()
      .mockResolvedValueOnce({ ok: false, error: "Couldn't save that." })
      .mockResolvedValueOnce({ ok: true });
    const action = record("Note deleted", "g", { undo });
    expect(await undoAction(action.id)).toEqual({ ok: false, error: "Couldn't save that." });
    const [, retry] = onlyToast();
    expect(retry.message).toBe("Couldn't save that.");
    expect(labels()).toEqual(["Note deleted"]);

    retry.undo!();
    await vi.waitFor(() => expect(undo).toHaveBeenCalledTimes(2));
    expect(labels()).toEqual([]);
  });

  it("a failed undo's retry covers what it says is left; one that throws counts as failed", async () => {
    const left = vi.fn(ok);
    const action = record("Done: 2 to-dos", "g", {
      undo: () =>
        Promise.resolve({ ok: false as const, error: "Failed", retry: { label: "Done: b", undo: left } }),
    });
    await undoAction(action.id);
    expect(labels()).toEqual(["Done: b"]);
    await undoAction(recentActions("g")[0]!.id);
    expect(left).toHaveBeenCalledTimes(1);

    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const throws = record("Note deleted", "g", { undo: () => Promise.reject(new Error("disk")) });
    expect(await undoAction(throws.id)).toMatchObject({ ok: false });
    expect(labels()).toEqual(["Note deleted"]);
    vi.restoreAllMocks();
  });

  it("a final failure says so with no Undo and leaves the entry in its place, undoable later", async () => {
    const undo = vi
      .fn<() => Promise<UndoOutcome>>()
      .mockResolvedValueOnce({ ok: false, error: "Changed since.", final: true })
      .mockResolvedValueOnce({ ok: true });
    record("Older");
    const action = record("Saved: Dialysis", "g", { undo });
    record("Newer");
    expect(await undoAction(action.id)).toEqual({ ok: false, error: "Changed since." });
    const refusal = [...shown.values()].find((t) => t.message === "Changed since.")!;
    expect(refusal.undo).toBeUndefined();
    expect(labels()).toEqual(["Newer", "Saved: Dialysis", "Older"]);

    expect(await undoAction(action.id)).toEqual({ ok: true });
    expect(labels()).toEqual(["Newer", "Older"]);
  });

  it("subscribers hear each change; the snapshot is stable between them", () => {
    const heard = vi.fn();
    const stop = subscribeRecentActions(heard);
    record("Note deleted");
    const snapshot = recentActionsSnapshot();
    expect(recentActionsSnapshot()).toBe(snapshot);
    expect(heard).toHaveBeenCalled();
    stop();
    heard.mockClear();
    record("Event deleted");
    expect(heard).not.toHaveBeenCalled();
  });

  it("clearRecentActions forgets every action and closes their toasts", () => {
    record("Note deleted");
    record("Elsewhere", "other");
    clearRecentActions();
    expect(labels()).toEqual([]);
    expect(labels("other")).toEqual([]);
    expect(messages()).toEqual([]);
  });

  it("a quiet action is recorded without a toast and joins nothing", () => {
    tick("Call the pharmacy");
    record("Morning logged", "g", { quiet: true, join: { key: "todo-tick", merge: (p) => p } });
    expect(labels()).toEqual(["Morning logged", "Done: Call the pharmacy"]);
    expect(messages()).toEqual(["Done: Call the pharmacy"]);
  });

  it("an amended action's toast says the new label and is still joined; one whose toast went gets none", () => {
    tick("a");
    const { id } = tick("b");
    amendAction(id, { label: "Done: b", data: ["b"], undo: ok });
    expect(messages()).toEqual(["Done: b"]);
    expect(tick("c").data).toEqual(["b", "c"]);

    close(onlyToast()[0]);
    amendAction(id, { label: "Done: c", data: ["c"], undo: ok });
    expect(labels()).toEqual(["Done: c"]);
    expect(messages()).toEqual([]);
  });

  it("drops an action without undoing it, closing its toast", async () => {
    const undo = vi.fn(ok);
    const { id } = record("Note deleted", "g", { undo });
    dropAction(id);
    expect(labels()).toEqual([]);
    expect(shown.size).toBe(0);
    expect(await undoAction(id)).toBeNull();
    expect(undo).not.toHaveBeenCalled();
  });
});
