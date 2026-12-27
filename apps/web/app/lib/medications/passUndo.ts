// The last Given all on this page, for its Undo: "Morning logged · Undo" for
// about 20 s, wherever a `PassUndoStatus` is mounted (Today, the Dose sheet,
// the timeline's medication strip). Quick entry's Save offers the same Undo
// for a whole line ("Saved 3 entries · Undo"), shown only where it was saved
// (its `place`). The Schedule tab shows its offers as a toast instead, one
// dose's too ("Tylenol logged", `doseUndoLabel`). One line is shown at a time:
// its offer ends at 20 s, or when a newer line comes (`endUndo`). An offer
// shown as a toast (`UNDO_TOAST_PLACE`) keeps its own Undo, whatever is offered
// after it; a line's entries end with their toast. An ended one with other
// entries (quick entry's line) then leaves the store; one of doses alone is
// only hidden, and stays a recent action until undone, expired or cleared.
// A view over the recent-actions store (`lib/app-shell/recentActions.ts`):
// each offer is a quiet action there (no toast of the store's; its screens
// show it), its data the offer, so a sheet that closes doesn't take the Undo
// with it, and sign-out ends it (`clearRecentActions`). Pure apart from the
// clock; web:unit tests it.

import type { Words } from "@caretook/data/i18n";
import type { DoseSlot, DoseStatus, SlotTap } from "@caretook/data/schema";
import type { RecentAction, UndoResult } from "~/lib/app-shell/recentActions";

import { clockText } from "@caretook/data/domain";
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

/** The `place` of an offer shown as a toast: no `PassUndoStatus` shows it. */
export const UNDO_TOAST_PLACE = "toast";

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

/** The offers that ended: no line shows them again, though the store may still hold their action. */
const ended = new WeakSet<PassUndo>();
/** The newest offer shown as a line, until it ends. */
let latest: PassUndo | null = null;
const isToast = (offer: PassUndo) => offer.place === UNDO_TOAST_PLACE;

/** Told when an offer is hidden, which the store doesn't see. */
const endListeners = new Set<() => void>();

/** The action holding this key's offer, or with no key the newest offer's. */
const offerAction = (key?: string) =>
  recentActionsSnapshot().find((action) => {
    const offer = offerOf(action);
    return offer && (key === undefined || offer.key === key);
  }) ?? null;

const isLine = (offer: PassUndo) => Boolean(offer.entryIds?.length);

function end(offer: PassUndo) {
  if (latest === offer) latest = null;
  if (ended.has(offer)) return;
  ended.add(offer);
  const action = offerAction(offer.key);
  if (!action) return;
  if (isLine(offer)) {
    dropAction(action.id);
    return;
  }
  // The snapshot changes though the store didn't.
  seen = null;
  endListeners.forEach((listener) => listener());
}

/**
 * End an offer (its time up, a newer line made): no line shows it again. With
 * other entries it leaves the store; of doses alone, its action stays there.
 */
export function endUndo(key: string) {
  const action = offerAction(key);
  if (action) end(offerOf(action)!);
}

/** The offer is still in the store: not undone, cleared or forgotten anywhere. */
export const isOffered = (key: string) => offerAction(key) !== null;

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

/**
 * Undo an ended offer's doses: they've stood a while, so the delete is a
 * recent action of its own ("Dose deleted") that brings them back
 * (`deleteDoses.ts`, loaded on use).
 */
export async function removeRestorable(groupId: string, doseIds: readonly string[]): Promise<UndoResult> {
  const { removeRestorable: remove } = await import("~/lib/medications/deleteDoses");
  return remove(groupId, doseIds);
}

/** The store's Undo of an offer. A line past its time writes nothing: a failure would be listed again. */
function undoOffer(offer: PassUndo): Promise<UndoResult> {
  const over = ended.has(offer) || offer.expiresAt <= Date.now();
  if (!over) return removeOffered(offer.doseIds, offer.entryIds);
  return isLine(offer) ? Promise.resolve({ ok: true }) : removeRestorable(offer.groupId, offer.doseIds);
}

/** Offer Undo for a round (or one dose) just logged; returns the offer. */
export function offerUndo(round: Omit<PassUndo, "key" | "expiresAt">, now = Date.now()): PassUndo {
  const ids = [...round.doseIds, ...(round.entryIds ?? [])];
  const offer: PassUndo = { ...round, key: `${now}-${ids.join(",")}`, expiresAt: now + UNDO_MS };
  if (!isToast(offer)) {
    if (latest) end(latest);
    latest = offer;
  }
  offers.add(offer);
  recordAction<PassUndo>({
    groupId: offer.groupId,
    label: offer.label,
    data: offer,
    quiet: true,
    undo: () => undoOffer(offer),
  });
  // Ends by itself, whether or not anything shows it; but a line's entries shown as a toast end with the
  // toast, whose time waits while it's hovered or behind newer ones.
  if (!(isToast(offer) && isLine(offer))) setTimeout(() => end(offer), UNDO_MS);
  return offer;
}

/** One dose's Undo label: "Tylenol logged", "Tylenol marked skipped", "Tylenol marked refused". */
export const doseUndoLabel = (
  name: string,
  status: "given" | "skipped" | "refused",
  words: Words = activeWords(),
) => words.of(medications)(`undo.${status}`, { medication: name });

/** Which slot a tap was for when it isn't its card's own: "last night, 8:00 PM". */
const otherDayWhen = (slot: Pick<DoseSlot, "day" | "time">, today: string, words: Words) =>
  words.of(medications)(
    slot.day === today ? "otherDay.today" : slot.day > today ? "otherDay.tomorrow" : "otherDay.lastNight",
    { time: clockText(slot.time, words) },
  );

/** The Undo label of doses logged for another day's slot than their card's: "Tylenol logged for last night, 8:00 PM". */
export const otherDayUndoLabel = (
  name: string,
  status: DoseStatus,
  slot: Pick<DoseSlot, "day" | "time">,
  today: string,
  words: Words = activeWords(),
) =>
  words.of(medications)(`otherDay.${status}`, { medication: name, when: otherDayWhen(slot, today, words) });

/** Why a tap logged nothing: the slot it's for is answered already, or it's too early for its card's. */
export const tapRefusedText = (
  tap: Exclude<SlotTap, { type: "log" }>,
  slot: Pick<DoseSlot, "time" | "medication">,
  today: string,
  words: Words = activeWords(),
) => {
  const t = words.of(medications);
  const medication = slot.medication.name;
  return tap.type === "tooEarly"
    ? t("otherDay.tooEarly", { medication, time: clockText(slot.time, words) })
    : t(`otherDay.already.${tap.status}`, { medication, when: otherDayWhen(tap.slot, today, words) });
};

/** The round Undo is offered for in this group and place, or null (none, another group's or place's, or expired). */
export function undoFor(
  groupId: string,
  { now = Date.now(), place = null }: { now?: number; place?: string | null } = {},
): PassUndo | null {
  for (const action of recentActionsSnapshot()) {
    const offer = offerOf(action);
    if (!offer || ended.has(offer) || offer.groupId !== groupId || (offer.place ?? null) !== place) continue;
    return offer.expiresAt > now ? offer : null;
  }
  return null;
}

/** Drop an offer from the store (its Undo used): `key`'s, ended or not; with none, the newest. */
export function clearUndo(key?: string) {
  const action = offerAction(key);
  if (action) dropAction(action.id);
}

/** Told when the store changes, or an offer in it is hidden. */
export const subscribeUndo = (listener: () => void) => {
  const stop = subscribeRecentActions(listener);
  endListeners.add(listener);
  return () => {
    stop();
    endListeners.delete(listener);
  };
};

let seen: readonly RecentAction[] | null = null;
let snapshot: PassUndo | null = null;

/** The newest offer, a line or a toast, none once it ended, for `useSyncExternalStore` (the same object until that changes). */
export const undoSnapshot = (): PassUndo | null => {
  const all = recentActionsSnapshot();
  if (all !== seen) {
    seen = all;
    snapshot = all.map(offerOf).find((offer) => offer && !ended.has(offer)) ?? null;
  }
  return snapshot;
};
