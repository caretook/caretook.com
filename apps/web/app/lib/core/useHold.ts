import { useCallback, useEffect, useRef, useState } from "react";

/** How long after a press's write what it changed keeps its place. */
export const HOLD_MS = 500;

/**
 * What a list or row showed, held still while someone presses in it: from a
 * press until `HOLD_MS` after the last write out ends, `held` stays what `live`
 * was, so the next press (the rest of a double click too) lands on what it was
 * aimed at, not on what moved into its place; then null, and the caller shows
 * `live`. The caller puts each held thing's current self in its place. `holdFor` runs
 * the press's write, which is never delayed; with `keep` false it holds nothing
 * new. Time, not the click's `detail`: touch may count every tap as a first
 * one, and two quick taps on two rows at one spot count as a double click.
 */
export function useHold<T>(groupId: string, live: T) {
  const [kept, setKept] = useState<{ groupId: string; value: T } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  // Writes still out: the hold lets go only after the last one ends.
  const writesOut = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // Another group's is never held by this one's press.
  const held = kept?.groupId === groupId ? kept : null;

  const holdFor = useCallback(
    async (write: () => Promise<unknown>, { keep = true }: { keep?: boolean } = {}) => {
      window.clearTimeout(timer.current);
      if (keep) setKept(held ?? { groupId, value: live });
      writesOut.current += 1;
      try {
        await write();
      } finally {
        writesOut.current -= 1;
        // From the last write's end, so a slow one's rows don't move before it
        // shows, even when an earlier press's write ended first.
        if (writesOut.current === 0) {
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setKept(null), HOLD_MS);
        }
      }
    },
    [groupId, held, live],
  );

  return { held: held && held.value, holdFor };
}
