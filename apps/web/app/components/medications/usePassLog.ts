import type { DoseStatus, DoseSlot, DuePass } from "@caretook/data/schema";

import { createContext, useCallback, useContext, useState } from "react";
import { dismissToast, toast } from "~/components/ui";
import { exitingKey } from "~/components/ui/toastQueue";
import { activeWords } from "~/lib/i18n/useWords";
import { messageText } from "~/lib/i18n/errorText";
import {
  clearUndo,
  doseUndoLabel,
  isOffered,
  offerUndo,
  removeOffered,
  subscribeUndo,
  UNDO_MS,
} from "~/lib/medications/passUndo";
import { getSync } from "~/lib/sync";
import { logDose, logDoses } from "~/lib/medications/medications.sync";
import { givenAllWrites, passLoggedLabel, slotDose } from "@caretook/data/schema";

// The Schedule tab's Undo (B-697): every dose logged there (one-tap Given,
// Skipped, Refused, an as-needed Log, Given all) shows a toast, "Tylenol
// logged · Undo" or "Morning logged · Undo", for about 20 s (`UNDO_MS`),
// instead of a `PassUndoStatus` line. The offer still goes through
// `passUndo.ts` (one at a time; its `place` keeps the other screens' lines
// from showing it), and Undo through `undoPassLog`.

/** The `place` of the Schedule tab's offers, so no `PassUndoStatus` shows them. */
export const UNDO_TOAST_PLACE = "toast";

const UndoToastContext = createContext(false);
/** `value` true (the Schedule tab's Today): the logging controls under it offer Undo as a toast. */
export const UndoToastProvider = UndoToastContext.Provider;
export const useUndoToast = () => useContext(UndoToastContext);

/** The toast showing the last offer; the next offer replaces it. */
let undoToastId: string | null = null;

/**
 * Offer Undo for doses just logged, as a toast (the Schedule tab), or for a
 * line's entries (`entryIds`, the quick entry sheet). The toast goes when its
 * offer leaves the store (undone elsewhere, sign-out).
 */
export function offerUndoToast(
  groupId: string,
  label: string,
  doseIds: readonly string[],
  entryIds: readonly string[] = [],
) {
  const offer = offerUndo({ groupId, label, doseIds, entryIds, place: UNDO_TOAST_PLACE });
  if (undoToastId) dismissToast(undoToastId);
  let stop = () => {};
  const toastId = toast({
    message: label,
    timeout: UNDO_MS,
    data: { "data-undo-toast": "" },
    undo: () =>
      void undoPassLog(offer.key, offer.doseIds, offer.entryIds).then((result) => {
        if (!result.ok) toast({ message: messageText(result.error) });
      }),
    onClose: () => stop(),
  });
  undoToastId = toastId;
  stop = subscribeUndo(() => {
    if (isOffered(offer.key)) return;
    stop();
    // One already fading out (its Undo used) closes itself.
    if (exitingKey() !== toastId) dismissToast(toastId);
  });
}

/**
 * Logging doses by pass, the one path for Today, the Dose sheet and the
 * timeline's medication strip. Local writes, so they work offline.
 * - `givenAll(pass, { place })`: every open medication in the pass, given
 *   now (`givenAllWrites`), in one transaction; then Undo is offered for
 *   about 20 s (the `PassUndoStatus` for that `place` shows it).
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
    (pass: DuePass, { place = null }: { place?: string | null } = {}) =>
      run(async () => {
        const writes = givenAllWrites(pass, new Date());
        if (!writes.length) return { ok: true };
        const result = await logDoses(getSync(), groupId, writes);
        if (!result.ok) return result;
        const label = passLoggedLabel(pass, activeWords());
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
