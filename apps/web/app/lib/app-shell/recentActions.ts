// The recent-actions store: every Undo on this device. Each action done here
// (a todo ticked, …) is recorded with the function that undoes it, and shown
// as the shared toast ("Done: Call the pharmacy · Undo") for about 20 s.
// Actions close together can join one entry (`join`: "Done: 3 to-dos"),
// whose toast replaces the shown one. An action whose screen shows its Undo
// itself (`quiet`: Given all's status line) gets no toast. An entry stays undoable for 30 min,
// newest first, at most 20 per group; the store holds only this device's
// signed-in user's (sign-out clears it, `clearRecentActions`). Memory only,
// never storage: a reload forgets it. Module state, like the toast queue;
// pure apart from the clock and the toast calls, which tests inject
// (`setRecentActionsDeps`).

import { frame } from "@caretook/data/i18n";
import { textOf } from "../i18n/text";
import type { ToastAction, ToastOptions } from "~/components/ui/toastQueue";

import { dismissToast, toast } from "~/components/ui/toastQueue";

/** How long an action's toast offers Undo; actions joining it restart the time. */
export const RECENT_UNDO_TOAST_MS = 20_000;
/** How long an action stays undoable. */
export const RECENT_ACTION_MS = 30 * 60_000;
/** The most actions kept per group; the oldest goes first. */
export const RECENT_ACTION_CAP = 20;

export type UndoResult = { ok: true } | { ok: false; error: string };

/** What a failed undo leaves to try again (its default: the whole action). */
export type UndoRetry<D = unknown> = { label?: string; data?: D; undo: () => Promise<UndoResult> };

/**
 * An undo's result; a failure may say what's left to retry (a joined action's still-done todos), or be
 * `final`: trying again at once gives the same answer (someone changed the record since).
 */
export type UndoOutcome<D = unknown> =
  UndoResult | { ok: false; error: string; retry?: UndoRetry<D> } | { ok: false; error: string; final: true };

export type RecentAction<D = unknown> = {
  /** One id per entry, kept while actions join it. */
  id: string;
  groupId: string;
  /** "Done: Call the pharmacy". */
  label: string;
  /** Epoch ms it was recorded, or last joined. */
  at: number;
  data?: D;
  undo: () => Promise<UndoOutcome<D>>;
};

export type ActionJoin<D> = {
  /** Actions with the same key, in the same group, join while the entry's toast is up. */
  key: string;
  /** The joined entry's label, data and undo, from the entry it joins. */
  merge: (previous: RecentAction<D>) => Pick<RecordInput<D>, "label" | "data" | "undo">;
};

export type RecordInput<D = unknown> = {
  groupId: string;
  label: string;
  undo: () => Promise<UndoOutcome<D>>;
  data?: D;
  join?: ActionJoin<D>;
  /** One more toast action after Undo (Mark done). */
  action?: ToastAction;
  /** What the toast says after the label, for `action` ("Mark “Pack the bag” done too?"); not the entry's label. */
  prompt?: string;
  /** Data hooks on the toast (`data-*`). */
  toastData?: ToastOptions["data"];
  /** No toast: a screen shows its Undo itself (Given all's status line). It joins nothing. */
  quiet?: boolean;
};

type Deps = {
  toast: (options: ToastOptions) => string;
  dismissToast: (id: string) => void;
  now: () => number;
};

const DEFAULT_DEPS: Deps = { toast, dismissToast, now: () => Date.now() };
let deps: Deps = DEFAULT_DEPS;

/** Swap the toast calls or the clock (tests); with none, the defaults. */
export function setRecentActionsDeps(next?: Partial<Deps>) {
  deps = { ...DEFAULT_DEPS, ...next };
}

/** An entry with what the store keeps beside it. */
type Entry = {
  action: RecentAction;
  /** Its `join` key, while its toast is up and others may join it. */
  joinKey: string | null;
  /** Its toast, while shown (or waiting). */
  toastId: string | null;
  toastData?: ToastOptions["data"];
};

/** Newest first. Replaced, never changed in place, so the snapshot is stable. */
let entries: readonly Entry[] = [];
let actions: readonly RecentAction[] = [];
const listeners = new Set<() => void>();
let seq = 0;
/** How many times the store was cleared: a save that began before a clear records nothing after it. */
let clears = 0;

const commit = (next: readonly Entry[]) => {
  entries = next;
  actions = next.map((e) => e.action);
  listeners.forEach((l) => l());
};

const live = (e: Entry, now: number) => e.action.at + RECENT_ACTION_MS > now;

/** Keep the live entries, at most the cap per group. */
const pruned = (list: readonly Entry[], now: number) => {
  const counts = new Map<string, number>();
  return list.filter((e) => {
    if (!live(e, now)) return false;
    const n = (counts.get(e.action.groupId) ?? 0) + 1;
    counts.set(e.action.groupId, n);
    return n <= RECENT_ACTION_CAP;
  });
};

/** Clear an entry's toast hooks once its toast went while still its own (its x, its time up). */
const toastGone = (id: string, toastId: string) => {
  const entry = entries.find((e) => e.action.id === id);
  if (!entry || entry.toastId !== toastId) return;
  commit(entries.map((e) => (e === entry ? { ...e, toastId: null, joinKey: null } : e)));
};

function showToast(entry: Entry, message: string, extra?: ToastAction): string {
  const id = entry.action.id;
  const toastId = deps.toast({
    message,
    timeout: RECENT_UNDO_TOAST_MS,
    data: entry.toastData,
    // The toast closes itself (with its fade), so the undo leaves it be.
    undo: () => void runUndo(id, false),
    action: extra,
    onClose: () => toastGone(id, toastId),
  });
  return toastId;
}

/** Put an entry first and show its toast, unless `message` is null (a joined entry's replaces the one shown). */
function place(entry: Entry, replacing: Entry | null, message: string | null, extra?: ToastAction) {
  const now = deps.now();
  const rest = entries.filter((e) => e !== replacing);
  if (replacing?.toastId) {
    const old = replacing.toastId;
    replacing.toastId = null;
    deps.dismissToast(old);
  }
  // The entry goes in before its toast, so a toast closed at once finds it.
  commit(pruned([entry, ...rest], now));
  if (message === null) return entry.action;
  const toastId = showToast(entry, message, extra);
  if (entries.includes(entry)) commit(entries.map((e) => (e === entry ? { ...e, toastId } : e)));
  return entry.action;
}

/**
 * Record an action just done on this device and show its toast: the label,
 * Undo and `action`, for 20 s. With `join`, it joins the group's entry with
 * the same key while that entry's toast is up (the time restarts); else it
 * starts afresh. `quiet`: no toast. Returns the entry.
 */
export function recordAction<D = unknown>(input: RecordInput<D>): RecentAction<D> {
  const now = deps.now();
  const joined =
    input.join && !input.quiet
      ? (entries.find(
          (e) => e.joinKey === input.join!.key && e.action.groupId === input.groupId && live(e, now),
        ) ?? null)
      : null;
  const fields = joined && input.join ? input.join.merge(joined.action as RecentAction<D>) : input;
  const action: RecentAction<D> = {
    id: joined?.action.id ?? `${now}-${++seq}`,
    groupId: input.groupId,
    label: fields.label,
    at: now,
    data: fields.data,
    undo: fields.undo,
  };
  const entry: Entry = {
    action: action,
    joinKey: input.quiet ? null : (input.join?.key ?? null),
    toastId: null,
    toastData: input.toastData,
  };
  const message = input.prompt ? `${action.label}. ${input.prompt}` : action.label;
  return place(entry, joined, input.quiet ? null : message, input.action) as RecentAction<D>;
}

/**
 * Undo an entry: once (it's dropped first, its toast closed). A failure says
 * so in a new toast that offers Undo again, for what the undo says is left; a
 * `final` one offers none, and the entry stays listed as it was.
 * Null when there's no such entry (already undone, expired or cleared).
 */
export const undoAction = (id: string) => runUndo(id, true);

/** Forget an entry without undoing it (its Undo used or ended elsewhere), closing its toast. */
export function dropAction(id: string) {
  const entry = entries.find((e) => e.action.id === id);
  if (!entry) return;
  commit(entries.filter((e) => e !== entry));
  if (entry.toastId) deps.dismissToast(entry.toastId);
}

/**
 * Change what an entry covers (part of it was undone elsewhere): its label,
 * data and undo. Its toast, while up, is replaced by one with the new label,
 * which actions still join; a toast already gone doesn't come back.
 */
export function amendAction<D>(id: string, fields: Pick<RecordInput<D>, "label" | "data" | "undo">) {
  const entry = entries.find((e) => e.action.id === id);
  if (!entry) return;
  const amended: Entry = {
    ...entry,
    action: { ...entry.action, ...fields },
    toastId: null,
  };
  // In place before the old toast closes, so its closing doesn't end the joining.
  commit(entries.map((e) => (e === entry ? amended : e)));
  if (!entry.toastId) return;
  deps.dismissToast(entry.toastId);
  const toastId = showToast(amended, fields.label);
  commit(entries.map((e) => (e === amended ? { ...e, toastId } : e)));
}

async function runUndo(id: string, closeToast: boolean): Promise<UndoResult | null> {
  const entry = entries.find((e) => e.action.id === id);
  if (!entry) return null;
  const older = entries.slice(entries.indexOf(entry) + 1);
  const cleared = clears;
  commit(entries.filter((e) => e !== entry));
  if (closeToast && entry.toastId) deps.dismissToast(entry.toastId);
  let outcome: UndoOutcome;
  try {
    outcome = await entry.action.undo();
  } catch (e) {
    console.error("Couldn't undo", e);
    outcome = { ok: false, error: textOf(frame)("undoFailed") };
  }
  if (outcome.ok) return outcome;
  if ("final" in outcome) {
    // Back in its place, unless the store was cleared meanwhile (a sign-out).
    if (clears === cleared) {
      const at = entries.findIndex((e) => older.includes(e));
      const kept: Entry = { ...entry, joinKey: null, toastId: null };
      const place = at < 0 ? entries.length : at;
      commit(pruned([...entries.slice(0, place), kept, ...entries.slice(place)], deps.now()));
    }
    deps.toast({ message: outcome.error });
    return { ok: false, error: outcome.error };
  }
  const retry = "retry" in outcome ? outcome.retry : undefined;
  const again: Entry = {
    action: {
      id: `${deps.now()}-${++seq}`,
      groupId: entry.action.groupId,
      label: retry?.label ?? entry.action.label,
      at: deps.now(),
      data: retry ? retry.data : entry.action.data,
      undo: retry?.undo ?? entry.action.undo,
    },
    joinKey: null,
    toastId: null,
    toastData: entry.toastData,
  };
  place(again, null, outcome.error);
  return { ok: false, error: outcome.error };
}

/** The group's undoable actions, newest first. */
export function recentActions(groupId: string, now = deps.now()): RecentAction[] {
  return actions.filter((a) => a.groupId === groupId && a.at + RECENT_ACTION_MS > now);
}

/** Forget every action and close their toasts (sign-out, another user on this device, tests). */
export function clearRecentActions() {
  clears++;
  const shown = entries.flatMap((e) => (e.toastId ? [e.toastId] : []));
  if (!entries.length) return;
  commit([]);
  shown.forEach((id) => deps.dismissToast(id));
}

/** How many times the store has been cleared (`clearRecentActions`), for `editUndoGuard`. */
export const recentActionsClears = () => clears;

export function subscribeRecentActions(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Every kept action, newest first (expired ones too, until the next change), for `useSyncExternalStore`. */
export const recentActionsSnapshot = (): readonly RecentAction[] => actions;
