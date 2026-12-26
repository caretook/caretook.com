import type { ScanKind } from "@caretook/data/domain";
import type { ScanAnother } from "~/components/scan";
import type { ScanFound } from "~/lib/scan/scanFound";

import { scan } from "@caretook/data/i18n";
import { useEffect, useRef, useState } from "react";
import { useCanScan } from "~/components/scan";
import { useGroup } from "~/lib/app-shell/group";
import { resumeQuickEntry, useQuickEntryOffered, useQuickEntryOpen } from "~/lib/assistant/quickEntryOpen";
import { useText } from "~/lib/i18n/useText";
import {
  askCheck,
  endScan,
  growScan,
  keepScan,
  removeScan,
  scansNow,
  startScan,
  useWaitingScans,
  type WaitingScan,
} from "~/lib/scan/waitingScans";
import { lineDoubt, lineIcon, useLineWords } from "./QuickEntryLine";

/**
 * "Done, scan another" for a scanner opened from somewhere other than Jot (a form, an entry): one list of waiting
 * scans whichever door opened it, and that list is Jot's (`waitingScans`). One scan and Done is as it always was:
 * `onOne` takes it, for the form or entry the scanner was opened from. With more than one, every scan waits as a
 * line of Jot's, `onMany` closes the scanner, and Jot opens over the page with them; closing Jot leaves the person
 * where they were. The box lists all that waits, as Jot's does, so its count and Jot's "Check N" agree; a tap on
 * one opens its check (Jot's, over the page) and the scanner is back when that is left: while it is open the
 * caller draws no scanner (`away`).
 *
 * Only where the phone scans and the frame offers Jot (`on` besides): elsewhere `another` is none and Done is
 * `onOne`, as before. `grows`: a page just read is more of the line before it (a report's second page), so that
 * line grows and stays one.
 */
export function useScanDoor<Kind extends ScanKind>({
  on = true,
  grows,
  onOne,
  onMany,
  onCancel,
}: {
  on?: boolean;
  grows?: (line: ScanFound<ScanKind>, next: ScanFound<Kind>) => boolean;
  onOne: (found: ScanFound<Kind>) => void;
  /** They wait in Jot, which is opening: the scanner closes. */
  onMany: (ids: readonly number[]) => void;
  /** The scanner closes with nothing of this sitting's. */
  onCancel: () => void;
}): { another?: ScanAnother<Kind>; done: (found: ScanFound<Kind>) => void; away: boolean } {
  const t = useText(scan);
  const group = useGroup();
  const offered = useQuickEntryOffered();
  const scans = useCanScan() === true;
  const words = useLineWords();
  const all = useWaitingScans(group.id, group.userId);
  /** The lines this sitting made, the oldest first. */
  const ids = useRef<readonly number[]>([]);
  /** The last scan kept: its line, and what that line held before when it only grew. */
  const last = useRef<{ id: number; before: ScanFound<ScanKind> | null } | null>(null);
  const own = (to: readonly number[]) => {
    ids.current = to;
  };
  const held = () =>
    scansNow().filter((one) => ids.current.includes(one.id) && one.found && !one.added && !one.removed);
  // A line's check is Jot's: the scanner is away while Jot is open with it, and back once Jot has closed.
  const [away, setAway] = useState(false);
  const jotOpen = useQuickEntryOpen();
  const jotSeen = useRef(false);
  useEffect(() => {
    if (!away) return;
    if (jotOpen) return void (jotSeen.current = true);
    if (!jotSeen.current) return;
    jotSeen.current = false;
    setAway(false);
  }, [away, jotOpen]);

  /** Whether a line's check was left with rows or a day to open with again. */
  const worked = (line: WaitingScan) => line.kept !== undefined || line.keptDay !== undefined;
  const keep = (found: ScanFound<Kind>) => {
    const before = held().at(-1);
    // A line the person has looked at keeps what they did there: the page is a line of its own then.
    if (before?.found && !worked(before) && grows?.(before.found, found)) {
      last.current = { id: before.id, before: before.found };
      return growScan(before.id, found);
    }
    const id = startScan(group.id, group.userId);
    keepScan(id, found);
    last.current = { id, before: null };
    own([...ids.current, id]);
  };
  /** Done: `found` is the scan still in hand, if any. */
  const end = (found: ScanFound<Kind> | null) => {
    // Nothing kept: the one scan goes to what the scanner was opened from, as it always did.
    if (found && !held().length) return onOne(found);
    if (found) keep(found);
    const lines = held();
    // A line worked on in Jot (its rows, its day, another way to read it) is opened there, as it was left.
    const only =
      lines.length === 1 &&
      !worked(lines[0]!) &&
      lines[0]!.as === (lines[0]!.found?.readings[0]?.kind ?? "note")
        ? lines[0]!.found
        : null;
    if (only) {
      // One scan in all (a page kept as it was read, or one that only grew): no line of Jot's.
      endScan(lines[0]!.id);
      own([]);
      return onOne(only as ScanFound<Kind>);
    }
    // Nothing of this sitting's waits (what the box lists was Jot's before): the scanner just closes.
    if (!lines.length) return onCancel();
    onMany(ids.current);
    // What waits is looked at first: no keyboard over it.
    resumeQuickEntry();
  };

  if (!on || !offered || !scans) return { done: onOne, away: false };
  return {
    done: end,
    away,
    another: {
      kept: all
        .filter((one) => one.found && !one.added)
        .reverse()
        .map((one) => ({
          id: one.id,
          icon: lineIcon(one.as, "sm"),
          name: words(one).title,
          under: words(one).under,
          says: t(`another.kept.${one.as}`),
          // The same row as in Jot's list: its doubt, its x, and that x's Undo.
          doubt: lineDoubt(one),
          remove: {
            label: t("jot.remove", { name: words(one).title }),
            onPress: () => removeScan(one.id, true),
          },
          ...(one.removed && {
            gone: {
              said: t("jot.removed", { name: words(one).title }),
              onUndo: () => removeScan(one.id, false),
            },
          }),
          // Its check, as in Jot, and Jot's own: the scanner is back when it is left.
          onOpen: () => {
            setAway(true);
            askCheck(one.id, onCancel);
            resumeQuickEntry();
          },
        })),
      onDone: keep,
      onAll: () => end(null),
      onRetake: () => {
        const kept = last.current;
        last.current = null;
        if (!kept) return;
        // A page that only grew a line leaves the line as it was before it.
        if (kept.before) return keepScan(kept.id, kept.before);
        endScan(kept.id);
        own(ids.current.filter((id) => id !== kept.id));
      },
    },
  };
}
