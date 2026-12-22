import type { RefObject } from "react";

import { useLayoutEffect } from "react";

/** Kept free after the group's name for the sync badge's small form (`SyncWarning`), shown or not: its coming flips nothing. */
const BADGE_ROOM = 48;
/** For the current section's bolder word, which moves with the page. */
const SLACK = 8;

/**
 * The header's section links with their words, or as icons alone: words
 * while they and the group's whole name fit beside each other, with room for
 * the sync badge. Sets `data-labels="icons"` on the `nav` when they don't,
 * before paint, and again whenever the header's or the group button's width
 * or the words (`key`) change. It always measures with the words shown and
 * never the badge, so neither what shows now nor a badge changes the answer.
 */
export function useFittingLabels(nav: RefObject<HTMLElement | null>, key: string) {
  useLayoutEffect(() => {
    const el = nav.current;
    const header = el?.closest<HTMLElement>("[data-app-header]");
    const region = header?.querySelector<HTMLElement>('[data-region="group"]');
    if (!el || !header || !region) return;
    const button = () => region.querySelector<HTMLElement>("button:has([data-group-name])");
    const fit = () => {
      el.removeAttribute("data-labels");
      const menu = button();
      const name = menu?.querySelector<HTMLElement>("[data-group-name]");
      if (!menu || !name) return;
      const cut = name.scrollWidth - name.clientWidth;
      const gap = parseFloat(getComputedStyle(region).columnGap) || 0;
      const need = menu.getBoundingClientRect().right + cut + gap + BADGE_ROOM + SLACK;
      if (need > region.getBoundingClientRect().right) el.setAttribute("data-labels", "icons");
    };
    const sizes = new ResizeObserver(fit);
    const watch = () => {
      sizes.disconnect();
      sizes.observe(header);
      const menu = button();
      if (menu) sizes.observe(menu);
    };
    fit();
    watch();
    // The group menu can come after the links (the settings pages, until the device's groups are read).
    const parts = new MutationObserver(() => {
      fit();
      watch();
    });
    parts.observe(region, { childList: true });
    return () => {
      sizes.disconnect();
      parts.disconnect();
      el.removeAttribute("data-labels");
    };
  }, [nav, key]);
}
