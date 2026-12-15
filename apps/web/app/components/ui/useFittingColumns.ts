import type { RefObject } from "react";

import { useLayoutEffect } from "react";

/** A label that would take more lines than this in half the width gets the whole width. */
const MAX_LINES = 2;

const fits = (text: HTMLElement) =>
  text.scrollWidth <= text.clientWidth &&
  text.offsetHeight <= parseFloat(getComputedStyle(text).lineHeight) * (MAX_LINES + 0.5);

/**
 * One column or two for a grid of labels: two, unless a label would then wrap
 * past two lines or a word of it wouldn't fit. Sets `data-columns="1"` on the
 * grid before paint, again whenever its width or its labels (`key`) change.
 * The labels' text is what `[data-choice-text]` marks; off without `enabled`.
 */
export function useFittingColumns(grid: RefObject<HTMLElement | null>, enabled: boolean, key: string) {
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el || !enabled) return;
    let width = -1;
    const fit = () => {
      // Only the height changes when the columns do.
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      el.removeAttribute("data-columns");
      const texts = [...el.querySelectorAll<HTMLElement>("[data-choice-text]")];
      if (!texts.every(fits)) el.setAttribute("data-columns", "1");
    };
    fit();
    const sizes = new ResizeObserver(fit);
    sizes.observe(el);
    return () => {
      sizes.disconnect();
      el.removeAttribute("data-columns");
    };
  }, [grid, enabled, key]);
}
