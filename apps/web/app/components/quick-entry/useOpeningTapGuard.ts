import type { RefObject } from "react";

import { useLayoutEffect } from "react";

/** How long after the sheet opens a tap outside it is taken for the opener's own second tap. */
export const OPENING_TAP_MS = 600;

/** What a tap sends, each of which React Aria's tap-outside close (or the page under it) could hear. */
const TAP_EVENTS = [
  "pointerdown",
  "pointerup",
  "mousedown",
  "mouseup",
  "touchstart",
  "touchend",
  "click",
  "dblclick",
] as const;

/**
 * For `OPENING_TAP_MS` after the sheet opens, a tap outside its panel is
 * swallowed before anything hears it (a `window` capture listener, ahead of
 * React Aria's `document` one): the sheet covers its opener, so a quick
 * second tap on Jot lands on the backdrop and would close what the first just
 * opened. Taps inside the panel (Close) or on a toast and keys (Escape) are untouched, and
 * after the window a tap outside closes it at once.
 */
export function useOpeningTapGuard(shown: boolean, field: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    if (!shown) return;
    const swallow = (e: Event) => {
      const panel = field.current?.closest('[data-sheet="panel"]');
      if (panel && e.target instanceof Node && panel.contains(e.target)) return;
      // A menu of the sheet's own stands outside the panel (React Aria's portal).
      if (e.target instanceof Element && e.target.closest('[role="menu"]')) return;
      // Nor is a toast over the sheet its backdrop: its Undo takes the first tap (B-4018).
      if (e.target instanceof Element && e.target.closest("[data-toast-region]")) return;
      e.stopPropagation();
    };
    for (const type of TAP_EVENTS) window.addEventListener(type, swallow, true);
    const stop = () => {
      for (const type of TAP_EVENTS) window.removeEventListener(type, swallow, true);
    };
    const timer = setTimeout(stop, OPENING_TAP_MS);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [shown, field]);
}
