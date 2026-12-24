import type { ScanKind } from "@caretook/data/domain";
import type { ScanAnother } from "~/components/scan";
import type { ScanFound } from "~/lib/scan/scanFound";

import { scan } from "@caretook/data/i18n";
import { useRef, useState } from "react";
import { useCanScan } from "~/components/scan";
import { useGroup } from "~/lib/app-shell/group";
import { resumeQuickEntry, useQuickEntryOffered } from "~/lib/assistant/quickEntryOpen";
import { useText } from "~/lib/i18n/useText";
import { endScan, growScan, keepScan, scansNow, startScan, useWaitingScans } from "~/lib/scan/waitingScans";
import { lineIcon, useLineWords } from "./QuickEntryLine";

/**
 * "Done, scan another" for a scanner opened from somewhere other than Jot (a form, an entry): one list of waiting
 * scans whichever door opened it, and that list is Jot's (`waitingScans`). One scan and Done is as it always was:
 * `onOne` takes it, for the form or entry the scanner was opened from. With more than one, every scan waits as a
 * line of Jot's, `onMany` closes the scanner, and Jot opens over the page with them; closing Jot leaves the person
 * where they were. The box lists only what this sitting scanned.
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
}: {
  on?: boolean;
  grows?: (line: ScanFound<ScanKind>, next: ScanFound<Kind>) => boolean;
  onOne: (found: ScanFound<Kind>) => void;
  /** They wait in Jot, which is opening: the scanner closes. */
  onMany: (ids: readonly number[]) => void;
}): { another?: ScanAnother<Kind>; done: (found: ScanFound<Kind>) => void } {
  const t = useText(scan);
  const group = useGroup();
  const offered = useQuickEntryOffered();
  const scans = useCanScan() === true;
  const words = useLineWords();
  const all = useWaitingScans(group.id, group.userId);
  /** The lines this sitting made, the oldest first. In a ref too: a handler reads them before the next render. */
  const ids = useRef<readonly number[]>([]);
  const [mine, setMine] = useState<readonly number[]>([]);
  /** The last scan kept: its line, and what that line held before when it only grew. */
  const last = useRef<{ id: number; before: ScanFound<ScanKind> | null } | null>(null);
  const own = (to: readonly number[]) => {
    ids.current = to;
    setMine(to);
  };
  const held = () => scansNow().filter((one) => ids.current.includes(one.id) && one.found && !one.removed);

  const keep = (found: ScanFound<Kind>) => {
    const before = held().at(-1);
    if (before?.found && grows?.(before.found, found)) {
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
    const only = lines.length === 1 ? lines[0]?.found : null;
    if (only) {
      // One scan in all (a page kept as it was read, or one that only grew): no line of Jot's.
      endScan(lines[0]!.id);
      own([]);
      return onOne(only as ScanFound<Kind>);
    }
    if (!lines.length) return;
    onMany(ids.current);
    // What waits is looked at first: no keyboard over it.
    resumeQuickEntry();
  };

  if (!on || !offered || !scans) return { done: onOne };
  return {
    done: end,
    another: {
      kept: all
        .filter((one) => mine.includes(one.id) && one.found && !one.removed)
        .reverse()
        .map((one) => ({
          id: one.id,
          icon: lineIcon(one.as, "sm"),
          name: words(one).title,
          under: words(one).under,
          says: t(`another.kept.${one.as}`),
          // The one scan opens its own check; with more, each line's check is in Jot.
          onOpen: () => end(null),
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
