// The last Given all on this page, for its Undo: "Morning logged · Undo" for
// about 20 s, wherever a `PassUndoStatus` is mounted (Today, the Dose sheet,
// the timeline's medication strip). Quick entry's Save offers the same Undo
// for a whole line ("Saved 3 entries · Undo"), shown only where it was saved
// (its `place`). The Schedule tab shows its offers as a toast instead, one
// dose's too ("Tylenol logged", `doseUndoLabel`). One is shown at a time: an
// offer ends at 20 s, or when a newer one comes (`endUndo`). One with other
// entries (quick entry's line) then leaves the store; one of doses alone is
// only hidden, and stays a recent action until undone, expired or cleared.
// A view over the recent-actions store (`lib/app-shell/recentActions.ts`):
// each offer is a quiet action there (no toast of the store's; its screens
// show it), its data the offer, so a sheet that closes doesn't take the Undo
// with it, and sign-out ends it (`clearRecentActions`). Pure apart from the
// clock; web:unit tests it.

import type { Words } from "@caretook/data/i18n";
import type { RecentAction, UndoResult } from "~/lib/app-shell/recentActions";
import type { EntryRow } from "~/lib/timeline/timeline.sync";

import { entries, medications } from "@caretook/data/i18n";
import {
  dropAction,
  RECENT_UNDO_TOAST_MS,
  recentActionsSnapshot,
  recordAction,
  subscribeRecentActions,
} from "~/lib/app-shell/recentActions";
import { textOf } from "~/lib/i18n/text";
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

/** The offers that ended: no line shows them again, though the store may still hold their action. */
const ended = new WeakSet<PassUndo>();
/** The newest offer, until it ends. */
let latest: PassUndo | null = null;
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
 * End an offer (its time up, a newer one made): no line shows it again. With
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
 * Undo an ended offer's doses: they've stood a while, so each one's details
 * are read first, and the delete is a recent action of its own ("Dose
 * deleted") that brings them back (`restorePassLog`). Doses already gone
 * are left alone.
 */
export async function removeRestorable(groupId: string, doseIds: readonly string[]): Promise<UndoResult> {
  const [sync, meds, logs, timeline, members] = await Promise.all([
    import("~/lib/sync"),
    import("~/lib/medications/medications.sync"),
    import("~/lib/medications/passLogs.sync"),
    import("~/lib/timeline/timeline.sync"),
    import("~/lib/timeline/entryMemberNames.sync"),
  ]);
  const db = sync.getSync();
  const rows = await timeline.readRows<EntryRow>(db, {
    sql: `SELECT * FROM timeline_entry
          WHERE id IN (SELECT value FROM json_each(?)) AND kind = 'dose' AND deleted_at IS NULL`,
    params: [JSON.stringify(doseIds)],
  });
  const doses = rows.flatMap((row) => {
    const entry = meds.toMedicationEntry(row);
    return entry && meds.isDoseEntry(entry) ? [entry] : [];
  });
  if (!doses.length) return { ok: true };
  const ids = doses.map((dose) => dose.id);
  // Kept before the delete: it scrubs a dose's words and the names on it.
  const names = await members.typedNames(db, ids);
  const kept = doses.map(({ id, details }) => ({
    id,
    details,
    names: names.filter((name) => name.entryId === id),
  }));
  const result = await meds.removeDoses(db, ids);
  if (!result.ok) return result;
  recordAction({
    groupId,
    label: textOf(entries)("deleted.dose"),
    undo: () => logs.restorePassLog(db, kept),
  });
  return { ok: true };
}

/** The store's Undo of an offer. A line past its time writes nothing: a failure would be listed again. */
function undoOffer(offer: PassUndo): Promise<UndoResult> {
  const over = ended.has(offer) || offer.expiresAt <= Date.now();
  if (!over) return removeOffered(offer.doseIds, offer.entryIds);
  return isLine(offer) ? Promise.resolve({ ok: true }) : removeRestorable(offer.groupId, offer.doseIds);
}

/** Offer Undo for a round (or one dose) just logged; returns the offer. */
export function offerUndo(round: Omit<PassUndo, "key" | "expiresAt">, now = Date.now()): PassUndo {
  const offer: PassUndo = { ...round, key: `${now}-${round.doseIds.join(",")}`, expiresAt: now + UNDO_MS };
  if (latest) end(latest);
  latest = offer;
  offers.add(offer);
  recordAction<PassUndo>({
    groupId: offer.groupId,
    label: offer.label,
    data: offer,
    quiet: true,
    undo: () => undoOffer(offer),
  });
  // Ends by itself, whether or not a line or toast shows it.
  setTimeout(() => end(offer), UNDO_MS);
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

/** The offer shown now, none once it ended, for `useSyncExternalStore` (the same object until that changes). */
export const undoSnapshot = (): PassUndo | null => {
  const all = recentActionsSnapshot();
  if (all !== seen) {
    seen = all;
    snapshot = all.map(offerOf).find((offer) => offer && !ended.has(offer)) ?? null;
  }
  return snapshot;
};
