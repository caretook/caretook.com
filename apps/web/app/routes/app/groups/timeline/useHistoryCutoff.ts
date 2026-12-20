import { useEffect, useState } from "react";
import { historyCutoff } from "~/lib/appointments/upcoming";

// A margin past each minute's turn, so the new cutoff is always the next one.
const AFTER_MS = 50;

/**
 * Where the timeline's history ends, as ISO 8601 (`historyCutoff`: the end
 * of the current minute), moving on as each minute turns. `loaded` is the
 * loader's cutoff, so the first render reads the loader's rows; the later of
 * the two wins. Between turns it stays the same, so the queries built on it
 * change once a minute, and an item whose time passes crosses from the
 * Upcoming block and the Next strip into the history without a reload.
 *
 * Each wait is for the turn of the cutoff in use, not of the clock's minute
 * when the wait starts: a minute that turns between the loader and the
 * mount moves it on at once, or an entry saved "now" stays past the cutoff,
 * out of the list, for a whole minute (B-3098).
 */
export function useHistoryCutoff(loaded: string): string {
  const [ticked, setTicked] = useState(loaded);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = (until: string) => {
      timer = setTimeout(
        () => {
          const next = historyCutoff(new Date());
          setTicked((t) => (next > t ? next : t));
          schedule(next);
        },
        Math.max(0, Date.parse(until) - Date.now()) + AFTER_MS,
      );
    };
    schedule(loaded);
    return () => clearTimeout(timer);
  }, [loaded]);
  return ticked > loaded ? ticked : loaded;
}
