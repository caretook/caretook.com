// Whether a navigation keeps the window's scroll (`preventScrollReset`): only
// when what it opens sits over the page already on screen, a sheet over the
// timeline (or over the to-dos list) opened from that page or another of its
// sheets. Any other page starts at its top, as root.tsx's `ScrollRestoration`
// leaves it; kept, it would open at the old page's scroll.

/** Pages with sheets as child routes: the page (group 1) under any of its sheets. */
const SHEET_PAGES = [
  // Every child of the timeline is a sheet over it (`timeline/routes.ts`).
  /^(\/app\/groups\/[^/]+\/timeline)(?:\/.*)?$/,
  // The to-dos list's add and edit sheets (`todos/:todoId` alone is a todo's own page).
  /^(\/app\/groups\/[^/]+\/todos)(?:\/new|\/[^/]+\/edit)?$/,
];

const pathOf = (to: string) => to.split(/[?#]/, 1)[0]!;

/** The page a path shows: the page under a sheet, else the path itself. */
const pageOf = (to: string) => {
  const path = pathOf(to);
  for (const pattern of SHEET_PAGES) {
    const match = pattern.exec(path);
    if (match) return match[1];
  }
  return path;
};

/** Whether going from `from` to `to` (paths, with any search) stays on the page on screen, so keeps its scroll. */
export const keepsScroll = (from: string, to: string) => pageOf(from) === pageOf(to);
