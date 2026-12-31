import type { AsNeededRound, DoseStatus, DoseSlot, DuePass } from "@caretook/data/schema";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import { dayInZone, doseSlotDay } from "@caretook/data/domain";
import { dismissToast, toast, holdSheets } from "~/components/ui";
import { feltSave } from "~/lib/core/savedTap";
import { activeWords } from "~/lib/i18n/useWords";
import { messageText } from "~/lib/i18n/errorText";
import {
  clearUndo,
  doseUndoLabel,
  endUndo,
  isOffered,
  offerUndo,
  otherDayUndoLabel,
  removeOffered,
  subscribeUndo,
  tapRefusedText,
  UNDO_MS,
  UNDO_TOAST_PLACE,
} from "~/lib/medications/passUndo";
import { getSync } from "~/lib/sync";
import { loadDueDoses, passHasCurrentMedications, toDueDosesInput } from "~/lib/medications/dueDoses.sync";
import { logDose, logDoses } from "~/lib/medications/medications.sync";
import {
  asNeededGivenThen,
  asNeededRounds,
  dueDoses,
  givenAllByName,
  isAsNeededRound,
  isOpen,
  nothingAtThatTime,
  passLoggedLabel,
  passTitle,
  slotTap,
} from "@caretook/data/schema";

// The Schedule tab's Undo (B-697): every dose logged there (one-tap Given,
// Skipped, Refused, an as-needed Log, Given all) shows a toast, "Tylenol
// logged · Undo" or "Morning logged · Undo", for about 20 s (`UNDO_MS`),
// instead of a `PassUndoStatus` line. The offer still goes through
// `passUndo.ts` (its `place` keeps the other screens' lines from showing it, and
// each toast its own Undo beside the others'), and Undo through `undoPassLog`.

const UndoToastContext = createContext(false);
/** `value` true (the Schedule tab's Today, a medication's page): the logging controls under it offer Undo as a toast. */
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

/** What a press logs for: its open slots, or an as-needed round with the rounds given before it. */
type Pressed = readonly DoseSlot[] | AsNeededRound;
const slotKey = (slot: DoseSlot) => `${slot.medication.id}@${slot.at}`;
const pressedKey = (pressed: Pressed) =>
  isAsNeededRound(pressed) ? `${pressed.passId}#${pressed.count}` : pressed.map(slotKey).join(" ");

/** Whether the device's rows (`input`) still want what was pressed: a slot of it open, no round given since. */
function stillWanted(pressed: Pressed, input: ReturnType<typeof toDueDosesInput>) {
  const due = dueDoses(input);
  if (isAsNeededRound(pressed)) {
    const round = asNeededRounds(due, input.passes).find((r) => r.passId === pressed.passId);
    return !round || round.count <= pressed.count;
  }
  const open = new Set([...due.slots, ...due.tomorrow].filter(isOpen).map(slotKey));
  return pressed.some((slot) => open.has(slotKey(slot)));
}

/** A press that wrote nothing because it repeats one: no failure, so no message. */
const REPEATED = { ok: false, error: null } as const;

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
 *   round, so the round stays one log. When the moment is for another day's
 *   slot (`slotTap`: tonight's 20:00 card at 00:45 is for last night's), it
 *   logs that one in its own round and the Undo names it, wherever it's
 *   tapped, as the card stays open; that one answered already, or none, it
 *   writes nothing and says why, so a second tap is never a second dose.
 * Each control has its own, so `busy` and `error` are its own. One press, one
 * log: a press while another is out is dropped, and so is one repeated after
 * the write is through but before the screen shows it (the same slots as the
 * last write, answered in the device's rows); both resolve false with no
 * `error`. A refused write, or one undone, can be logged again. Under an
 * `UndoToastProvider` (the Schedule tab) both offer Undo as a toast instead,
 * a single dose's too ("Tylenol logged · Undo"); only once the write is
 * through (a refusal stays `error`).
 */
export function usePassLog(groupId: string) {
  const asToast = useUndoToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Refs decide, not `busy`: that lands on a later render, which a double click beats.
  const pending = useRef(false);
  /** The last press written (`pressedKey`): the screen may still offer it. */
  const written = useRef<string | null>(null);

  const run = useCallback(
    async (pressed: Pressed, write: () => Promise<{ ok: true } | { ok: false; error: string | null }>) => {
      if (pending.current) return false;
      pending.current = true;
      setBusy(true);
      setError(null);
      try {
        const result = await holdSheets(write());
        if (result.ok) {
          written.current = pressedKey(pressed);
          feltSave("dose");
        } else setError(result.error);
        return result.ok;
      } finally {
        pending.current = false;
        setBusy(false);
      }
    },
    [],
  );

  const givenAll = useCallback(
    (pass: DuePass | AsNeededRound, { place = null }: { place?: string | null } = {}) => {
      const pressed = isAsNeededRound(pass) ? pass : pass.open;
      return run(pressed, async () => {
        const db = getSync();
        const now = new Date();
        const input = toDueDosesInput(await loadDueDoses(db, groupId, now), now);
        const repeat = written.current === pressedKey(pressed) && !stillWanted(pressed, input);
        if (repeat && !isAsNeededRound(pass)) return REPEATED;
        // An as-needed one repeated says it was given, as one given that minute does.
        const writes = repeat ? [] : givenAllByName(input, input.passes, pass);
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
        // Another day's round than the card's (last night's, after midnight) says so: the card stays open.
        const today = dayInZone(now, input.timeZone);
        const first = writes[0]!;
        const day =
          isAsNeededRound(pass) || !first.scheduledFor || first.slotAt
            ? today
            : doseSlotDay({ occurredAt: now, time: first.scheduledFor, timeZone: input.timeZone });
        const label =
          pass.passId && !isAsNeededRound(pass) && day < today && pass.slots[0]?.day === today
            ? otherDayUndoLabel(passTitle(named), "given", { day, time: first.scheduledFor! }, today)
            : passLoggedLabel(named, activeWords());
        if (asToast) offerUndoToast(groupId, label, result.ids);
        else offerUndo({ groupId, label, doseIds: result.ids, place });
        return result;
      });
    },
    [groupId, run, asToast],
  );

  const logSlot = useCallback(
    (
      slot: DoseSlot,
      status: DoseStatus,
      { note, passLogId }: { note?: string; passLogId?: string | null } = {},
    ) =>
      run([slot], async () => {
        const db = getSync();
        const now = new Date();
        const input = toDueDosesInput(await loadDueDoses(db, groupId, now), now);
        if (written.current === pressedKey([slot]) && !stillWanted([slot], input)) return REPEATED;
        const { name } = slot.medication;
        const today = dayInZone(now, input.timeZone);
        const tap = slotTap(input, input.passes, slot, status, { note, passLogId });
        if (tap.type !== "log") return { ok: false, error: tapRefusedText(tap, slot, today) };
        const result = await logDose(db, groupId, { ...tap.dose, occurredAt: now.toISOString() });
        if (!result.ok) return result;
        const label = tap.other
          ? otherDayUndoLabel(name, status, tap.other, today)
          : doseUndoLabel(name, status, activeWords());
        if (asToast) offerUndoToast(groupId, label, [result.id]);
        // The card doesn't change, so the line says it was logged.
        else if (tap.other) offerUndo({ groupId, label, doseIds: [result.id], place: null });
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
