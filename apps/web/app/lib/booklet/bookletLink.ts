import { useLocation } from "react-router";

// What every link to the care booklet carries for its Back: the page it is on
// (path and search), in history state. The ticks' replaces carry it on, so a
// reload has it too. With none, no link of the app's opened the booklet (a
// bookmark, a new tab): there is nothing to step back to. `bookletOrigin.ts` reads and names it; apart from that, so the
// group menu's link doesn't bring the names' catalogs into the /app shell.

const KEY = "bookletFrom";

/** History state on a link to the booklet: the page it's on (`pathname` and `search`). */
export const bookletPageState = (url: string) => ({ [KEY]: url });

/** The page's address in the state, unchecked; null when there is none. */
export const bookletPageIn = (state: unknown): string | null => {
  if (typeof state !== "object" || state === null || !(KEY in state)) return null;
  const from = (state as Record<string, unknown>)[KEY];
  return typeof from === "string" ? from : null;
};

/** The history state for a link to the booklet from the page this renders on. */
export function useBookletLinkState() {
  const { pathname, search } = useLocation();
  return bookletPageState(`${pathname}${search}`);
}
