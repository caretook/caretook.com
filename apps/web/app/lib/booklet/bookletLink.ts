import { useLocation } from "react-router";

// What the care booklet's history state says for its Back: the page a link to
// it was on (path and search), or that it was opened first. The ticks'
// replaces carry it on, so a reload has it too. `bookletOrigin.ts` reads and names it; apart from that, so the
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

const FIRST_KEY = "bookletOpenedFirst";

/**
 * The state a tick's replace carries on: its entry gets a new key, and a
 * reload keeps it, so "opened first" (nothing of the app's behind it) is
 * said here from then on.
 */
export const bookletTickState = (state: unknown, openedFirst: boolean) =>
  openedFirst ? { ...(typeof state === "object" ? state : null), [FIRST_KEY]: true } : state;

/** Whether the state says the booklet was opened first. */
export const bookletOpenedFirst = (state: unknown) =>
  typeof state === "object" && state !== null && FIRST_KEY in state;

/** The history state for a link to the booklet from the page this renders on. */
export function useBookletLinkState() {
  const { pathname, search } = useLocation();
  return bookletPageState(`${pathname}${search}`);
}
