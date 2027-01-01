import type { RefObject } from "react";

import { useLayoutEffect } from "react";

/** A label that would take more lines than this in half the width gets the whole width. */
const MAX_LINES = 2;

const fits = (text: HTMLElement) =>
  text.scrollWidth <= text.clientWidth &&
  text.offsetHeight <= parseFloat(getComputedStyle(text).lineHeight) * (MAX_LINES + 0.5);

/**
 * Marks a group (`attribute`) before paint while `overflows` says its plain layout
 * doesn't fit; measured again when its width, its labels (`key`) or the page's font change.
 */
const useFit = (
  group: RefObject<HTMLElement | null>,
  enabled: boolean,
  key: string,
  [attribute, value]: readonly [name: string, value: string],
  overflows: (el: HTMLElement) => boolean,
) =>
  useLayoutEffect(() => {
    const el = group.current;
    if (!el || !enabled) return;
    let width = -1;
    const fit = () => {
      // Only the height changes when the layout does.
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      el.removeAttribute(attribute);
      if (overflows(el)) el.setAttribute(attribute, value);
    };
    fit();
    const sizes = new ResizeObserver(fit);
    sizes.observe(el);
    let isGone = false;
    // The page's own letters may be wider than the ones it was first drawn in.
    if (document.fonts.status === "loading")
      void document.fonts.ready.then(() => {
        width = -1;
        if (!isGone) fit();
      });
    return () => {
      isGone = true;
      sizes.disconnect();
      el.removeAttribute(attribute);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the mark and the measure are each caller's own constants
  }, [group, enabled, key]);

const ONE_COLUMN = ["data-columns", "1"] as const;
const needsOneColumn = (el: HTMLElement) =>
  ![...el.querySelectorAll<HTMLElement>("[data-choice-text]")].every(fits);

/**
 * One column or two for a grid of labels: two, unless a label would then wrap
 * past two lines or a word of it wouldn't fit. Sets `data-columns="1"` on the
 * grid. The labels' text is what `[data-choice-text]` marks; off without `enabled`.
 */
export function useFittingColumns(grid: RefObject<HTMLElement | null>, enabled: boolean, key: string) {
  useFit(grid, enabled, key, ONE_COLUMN, needsOneColumn);
}

const STACKED = ["data-stacked", ""] as const;
const wraps = (el: HTMLElement) => {
  const tops = [...el.children].map((option) => (option as HTMLElement).offsetTop);
  return tops.some((top) => top !== tops[0]);
};

/**
 * A row of options that don't fit on one line stacks, all of them, never two
 * and one: sets `data-stacked` on the row, which `theme.css` lays out. Off without `enabled`.
 */
export function useFittingRow(row: RefObject<HTMLElement | null>, enabled: boolean, key: string) {
  useFit(row, enabled, key, STACKED, wraps);
}
