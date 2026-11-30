// The last Given all on this page, for its Undo: "Morning logged · Undo" for
// about 20 s, wherever a `PassUndoStatus` is mounted (Today, the Dose sheet,
// the timeline's medication strip). Quick entry's Save offers the same Undo
// for a whole line ("Saved 3 entries · Undo"), shown only where it was saved
// (its `place`). The Schedule tab shows its offers as a toast instead, one
// dose's too ("Tylenol logged", `doseUndoLabel`). One at a time: a newer
// offer replaces it.
// A view over the recent-actions store (`lib/app-shell/recentActions.ts`):
// each offer is a quiet action there (no toast of the store's; its screens
// show it), its data the offer, so a sheet that closes doesn't take the Undo
// with it, and sign-out ends it (`clearRecentActions`). Pure apart from the
// clock; web:unit tests it.

import type { Words } from "@caretook/data/i18n";
import type { RecentAction, UndoResult } from "~/lib/app-shell/recentActions";

import { medications } from "@caretook/data/i18n";
import {
  dropAction,
  RECENT_UNDO_TOAST_MS,
  recentActionsSnapshot,
  recordAction,
  subscribeRecentActions,
} from "~/lib/app-shell/recentActions";
import { activeWords } from "~/lib/i18n/useWords";

/** How long Undo is offered: as long as every Undo's toast. */
export const UNDO_MS = RECENT_UNDO_TOAST_MS;

export type PassUndo = {
  /** A fresh key per round, so a status line announces each one. */
  key: string;
  groupId: string;
  /** "Morning logged". */
  label: string;
  /** Exactly the doses Given all wrote. */
  doseIds: readonly string[];
  /** Other entries written with them (quick entry's line: notes, vitals, …), undone together. */
  entryIds?: readonly string[];
  /**
   * Where it's shown: a `PassUndoStatus` with this `place` (quick entry's box,
   * easy mode's Now block). Left out, the medication screens' lines show it.
   */
  place?: string | null;
  /** Epoch ms after which Undo is no longer offered. */
  expiresAt: number;
};

/** The offers made here, so the store's other actions (todo ticks, …) aren't taken for one. */
const offers = new WeakSet<PassUndo>();

const offerOf = (action: RecentAction): PassUndo | null => {
  const data = action.data as PassUndo | undefined;
  return data && offers.has(data) ? data : null;
};

/** The store's newest offer's action; there is at most one. */
const currentAction = () => recentActionsSnapshot().find((a) => offerOf(a)) ?? null;

/**
 * Soft-delete exactly an offer's doses (and quick entry's other entries).
 * The sync modules load on use, so this module stays pure for its tests.
 */
export async function removeOffered(
  doseIds: readonly string[],
  entryIds: readonly string[] = [],
): Promise<UndoResult> {
  const { getSync } = await import("~/lib/sync");
  if (entryIds.length) {
    const { removeEntries } = await import("~/lib/assistant/quickEntry.sync");
    return removeEntries(getSync(), [...doseIds, ...entryIds]);
  }
  const { removeDoses } = await import("~/lib/medications/medications.sync");
  return removeDoses(getSync(), doseIds);
}

/** Offer Undo for a round (or one dose) just logged; returns the offer. */
export function offerUndo(round: Omit<PassUndo, "key" | "expiresAt">, now = Date.now()): PassUndo {
  const offer: PassUndo = { ...round, key: `${now}-${round.doseIds.join(",")}`, expiresAt: now + UNDO_MS };
  const previous = currentAction();
  if (previous) dropAction(previous.id);
  offers.add(offer);
  recordAction<PassUndo>({
    groupId: offer.groupId,
    label: offer.label,
    data: offer,
    quiet: true,
    undo: () => removeOffered(offer.doseIds, offer.entryIds),
  });
  return offer;
}

/** One dose's Undo label: "Tylenol logged", "Tylenol marked skipped", "Tylenol marked refused". */
export const doseUndoLabel = (
  name: string,
  status: "given" | "skipped" | "refused",
  words: Words = activeWords(),
) => words.of(medications)(`undo.${status}`, { medication: name });

/** The round Undo is offered for in this group and place, or null (none, another group's or place's, or expired). */
export function undoFor(
  groupId: string,
  { now = Date.now(), place = null }: { now?: number; place?: string | null } = {},
): PassUndo | null {
  const current = undoSnapshot();
  return current &&
    current.groupId === groupId &&
    (current.place ?? null) === place &&
    current.expiresAt > now
    ? current
    : null;
}

/** Stop offering Undo (after it's used, or once it expires), dropping it from the store. Only `key`'s, when given. */
export function clearUndo(key?: string) {
  const action = currentAction();
  if (!action || (key && offerOf(action)!.key !== key)) return;
  dropAction(action.id);
}

export const subscribeUndo = subscribeRecentActions;

let seen: readonly RecentAction[] | null = null;
let snapshot: PassUndo | null = null;

/** The current offer, for `useSyncExternalStore` (the same object until the store changes). */
export const undoSnapshot = (): PassUndo | null => {
  const all = recentActionsSnapshot();
  if (all !== seen) {
    seen = all;
    const action = all.find((a) => offerOf(a));
    snapshot = action ? offerOf(action) : null;
  }
  return snapshot;
};
