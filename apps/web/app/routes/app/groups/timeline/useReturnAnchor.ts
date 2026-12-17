import type { RefObject } from "react";
import type { RowAnchor } from "./timelinePaging";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { appHeaderCover } from "~/lib/app-shell/appHeader";
import { clearAnchor, keepAnchor, keptAnchor } from "./timelinePaging";
import { holdInPlace } from "./useJumpLanding";

/** The list's rows (entries, pass logs and markers), each under its day's section. */
const ROWS = "section[aria-labelledby^='day-'] > ol > li";

const dayOf = (li: Element) => li.closest("section")?.getAttribute("aria-labelledby")?.slice("day-".length);

/** The first row whose bottom is below the screen's top (under the /app header): rows go down the page in order. */
function topRow(rows: readonly Element[], cover: number) {
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (rows[mid]!.getBoundingClientRect().bottom > cover) high = mid;
    else low = mid + 1;
  }
  return rows[low];
}

/** Where the row at the screen's top is: its day, its place in that day, and its top. */
function anchorIn(list: Element): RowAnchor | undefined {
  const li = topRow([...list.querySelectorAll(ROWS)], appHeaderCover());
  const day = li && dayOf(li);
  if (!li || !day) return undefined;
  const index = [...li.parentElement!.children].indexOf(li);
  return { day, index, top: li.getBoundingClientRect().top };
}

const onScreen = (el: Element) => {
  const { top, bottom } = el.getBoundingClientRect();
  return bottom > 0 && top < window.innerHeight;
};

function rowAt(list: Element, { day, index }: RowAnchor) {
  return list.querySelector(`section[aria-labelledby='day-${CSS.escape(day)}'] > ol`)?.children[index];
}

/**
 * Back to the timeline puts the row that was at the screen's top there again
 * (`keepAnchor`, `timelinePaging.ts`). Leaving, the timeline keeps that row,
 * unless the page is at its top (the newest rows stay the top) or shows no row:
 * then it forgets the one an earlier visit kept. Back to the same history
 * entry (`returning`) finds it a frame later, after the router's own scroll
 * restoration, and holds it at its old top while the rows above settle
 * (`holdInPlace`), until the reader scrolls, taps or types. Only when that
 * restoration left the row on the screen: the hold refines the router's
 * restore, it doesn't stand in for one (a Back the router didn't put back
 * stays where it is, `timelineJump.browser.test.tsx`).
 */
export function useReturnAnchor(
  list: RefObject<HTMLElement | null>,
  { userId, groupId, returning }: { userId: string; groupId: string; returning: boolean },
) {
  const { key } = useLocation();
  const here = useRef({ userId, groupId, key });
  useLayoutEffect(() => {
    here.current = { userId, groupId, key };
  });

  // Kept as the timeline unmounts: its rows and the scroll are still the page left.
  useLayoutEffect(
    () => () => {
      const el = list.current;
      const anchor = el && window.scrollY > 0 ? anchorIn(el) : undefined;
      const { userId, groupId, key } = here.current;
      if (anchor) keepAnchor(userId, groupId, key, anchor);
      else clearAnchor(userId, groupId, key);
    },
    [list],
  );

  // Read once, on the first render: Back to this history entry.
  const [start] = useState(() => (returning ? keptAnchor(userId, groupId, key) : undefined));
  useEffect(() => {
    if (!start) return;
    let release: (() => void) | undefined;
    const frame = requestAnimationFrame(() => {
      const el = list.current;
      const target = el && rowAt(el, start);
      if (target && onScreen(target)) release = holdInPlace(target, el, () => start.top);
    });
    return () => {
      cancelAnimationFrame(frame);
      release?.();
    };
  }, [start, list]);
}
