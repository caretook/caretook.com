import { waitUntil } from "./found";

/**
 * Whether the open sheet has grown or shrunk to fit what it shows: a centred sheet's height is its
 * content's, and the change has played; any other sheet, once its own animation is done.
 */
const fits = () => {
  const panels = document.querySelectorAll<HTMLElement>("[data-sheet=panel]:not([data-closing])");
  const panel = panels[panels.length - 1];
  if (!panel || panel.getAnimations().length) return false;
  if (panel.closest("[data-sheet=overlay]")?.getAttribute("data-placement") !== "center") return true;
  // The content is the panel's tallest child: React Aria puts a 1 px focus guard before it.
  const content = Math.max(0, ...[...panel.children].map((child) => child.getBoundingClientRect().height));
  if (!content || !panel.style.height) return false;
  return Math.abs(parseFloat(panel.style.height) - content) < 1;
};

/**
 * Wait until the open sheet fits its content. A centred sheet follows new content (a card, the tips)
 * a few frames late and then slides to it, so its controls move: a click whose press and release
 * straddle the slide lifts off elsewhere, and is lost (the overlay swallows it too). Wait on this
 * after content changes and before clicking in the sheet. The sheet's own state, not `stopsMoving`:
 * that waits 400 ms of stillness on every line typed.
 */
export const sheetFits = () => waitUntil(fits, "the sheet to fit its content");
