import type { AsNeededRound, DoseStatus, DoseSlot, DuePass } from "@caretook/data/schema";

import { createContext, useCallback, useContext, useState } from "react";
import { dismissToast, toast } from "~/components/ui";
import { activeWords } from "~/lib/i18n/useWords";
import { messageText } from "~/lib/i18n/errorText";
import {
  clearUndo,
  doseUndoLabel,
  endUndo,
  isOffered,
  offerUndo,
  removeOffered,
  subscribeUndo,
  UNDO_MS,
  UNDO_TOAST_PLACE,
} from "~/lib/medications/passUndo";
import { getSync } from "~/lib/sync";
import { loadDueDoses, passHasCurrentMedications, toDueDosesInput } from "~/lib/medications/dueDoses.sync";
import { logDose, logDoses } from "~/lib/medications/medications.sync";
import {
  asNeededGivenThen,
  givenAllByName,
  isAsNeededRound,
  nothingAtThatTime,
  passLoggedLabel,
  passTitle,
  slotDose,
} from "@caretook/data/schema";

// The Schedule tab's Undo (B-697): every dose logged there (one-tap Given,
// Skipped, Refused, an as-needed Log, Given all) shows a toast, "Tylenol
// logged · Undo" or "Morning logged · Undo", for about 20 s (`UNDO_MS`),
// instead of a `PassUndoStatus` line. The offer still goes through
// `passUndo.ts` (its `place` keeps the other screens' lines from showing it, and
// each toast its own Undo beside the others'), and Undo through `undoPassLog`.

const UndoToastContext = createContext(false);
/** `value` true (the Schedule tab's Today): the logging controls under it offer Undo as a toast. */
export const UndoToastProvider = UndoToastContext.Provider;
export const useUndoToast = () => useContext(UndoToastContext);

/**
 * Offer Undo for doses just logged, as a toast (the Schedule tab), or for a
 * line's entries (`entryIds`, the quick entry sheet). Each toast takes back only
 * its own and keeps its own time, whatever is offered after it; it goes when its
 * offer leaves the store (undone elsewhere, sign-out).
 */
export function offerUndoToast(
  groupId: string,
  label: string,
  doseIds: readonly string[],
  entryIds: readonly string[] = [],
) {
  const offer = offerUndo({ groupId, label, doseIds, entryIds, place: UNDO_TOAST_PLACE });
  let stop = () => {};
  const toastId = toast({
    message: label,
    timeout: UNDO_MS,
    data: { "data-undo-toast": "" },
    undo: () =>
      void undoPassLog(offer.key, offer.doseIds, offer.entryIds).then((result) => {
        if (!result.ok) toast({ message: messageText(result.error) });
      }),
    onClose: () => {
      stop();
      // Only quick entry's line: a dose's stays a recent action.
      if (entryIds.length) endUndo(offer.key);
    },
  });
  stop = subscribeUndo(() => {
    if (isOffered(offer.key)) return;
    stop();
    dismissToast(toastId);
  });
}

/**
 * Logging doses by pass, the one path for Today, the Dose sheet and the
 * timeline's medication strip. Local writes, so they work offline.
 * - `givenAll(pass, { place })`: the pass's open medications, given now,
 *   while its round is due or overdue; a named pass's round still to come,
 *   the round giving it by name gives then (`givenAllByName`, read from the
 *   device's rows at that moment): so tonight's 23:30 at 00:10 is last
 *   night's round. With no round in reach (given too soon, or that one
 *   already given) it writes nothing and says so, as quick entry does
 *   (`nothingAtThatTime`, its `error`; an as-needed one's round given that
 *   minute already, `asNeededGivenThen`), never a silent tap. The label names the pass,
 *   not a time, so it reads right for whichever round is written. In one
 *   transaction; then Undo is offered for about 20 s for the doses written
 *   (the `PassUndoStatus` for that `place` shows it).
 *   An as-needed Med time's round (`AsNeededRound`) is one dose of each of its
 *   medications, given now (`givenAllWrites`, read from the device's rows at
 *   that moment), in one transaction, with its Undo; it only warns, so the
 *   caller asks first (`round.warnings`).
 * - `logSlot(slot, status, { note, passLogId })`: one medication of a pass
 *   (or a time of its own), now (`slotDose`); in a pass it joins the pass's
 *   round, so the round stays one log.
 * Each control has its own, so `busy` and `error` are its own. Under an
 * `UndoToastProvider` (the Schedule tab) both offer Undo as a toast instead,
 * a single dose's too ("Tylenol logged · Undo"); only once the write is
 * through (a refusal stays `error`).
 */
export function usePassLog(groupId: string) {
  const asToast = useUndoToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (write: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setBusy(true);
    setError(null);
    try {
      const result = await write();
      if (!result.ok) setError(result.error);
      return result.ok;
    } finally {
      setBusy(false);
    }
  }, []);

  const givenAll = useCallback(
    (pass: DuePass | AsNeededRound, { place = null }: { place?: string | null } = {}) =>
      run(async () => {
        const db = getSync();
        const now = new Date();
        const input = toDueDosesInput(await loadDueDoses(db, groupId, now), now);
        const writes = givenAllByName(input, input.passes, pass);
        const named = isAsNeededRound(pass) ? { name: pass.name, slots: [] } : pass;
        if (!writes.length) {
          // As quick entry decides: an as-needed one with medications in it gave that minute's round already.
          const givenThen =
            isAsNeededRound(pass) && passHasCurrentMedications(input.medications, pass.passId);
          const name = passTitle(named);
          return { ok: false, error: givenThen ? asNeededGivenThen(name) : nothingAtThatTime(name) };
        }
        const result = await logDoses(db, groupId, writes);
        if (!result.ok) return result;
        const label = passLoggedLabel(named, activeWords());
        if (asToast) offerUndoToast(groupId, label, result.ids);
        else offerUndo({ groupId, label, doseIds: result.ids, place });
        return result;
      }),
    [groupId, run, asToast],
  );

  const logSlot = useCallback(
    (
      slot: DoseSlot,
      status: DoseStatus,
      { note, passLogId }: { note?: string; passLogId?: string | null } = {},
    ) =>
      run(async () => {
        const result = await logDose(getSync(), groupId, slotDose(slot, status, { note, passLogId }));
        if (result.ok && asToast)
          offerUndoToast(groupId, doseUndoLabel(slot.medication.name, status, activeWords()), [result.id]);
        return result;
      }),
    [groupId, run, asToast],
  );

  return { givenAll, logSlot, busy, error };
}

/**
 * Undo a round Given all logged: soft-deletes exactly its doses (and, for quick entry's line, its other entries).
 * Nothing when it's no longer offered: undone from another place.
 */
export async function undoPassLog(key: string, doseIds: readonly string[], entryIds: readonly string[] = []) {
  if (!isOffered(key)) return { ok: true } as const;
  const result = await removeOffered(doseIds, entryIds);
  if (result.ok) clearUndo(key);
  return result;
}
