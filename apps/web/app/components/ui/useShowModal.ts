import type { RefObject } from "react";

import { useEffect } from "react";

/** The longest a dialog waits for the menu that opened it to close. */
const MENU_WAIT_MS = 500;

/**
 * Drives a native modal <dialog> from `open`: showModal() once no menu is
 * open (and a frame later), so a menu that opened it (an item in a ⋯ menu)
 * has closed and put focus back on its button first, which is where focus
 * returns when the dialog closes; close() when `open` turns false. Waits at
 * most half a second for the menu, by the clock: a count of frames is far
 * shorter on a fast display.
 */
export function useShowModal(ref: RefObject<HTMLDialogElement | null>, open: boolean) {
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    // On a dialog that's already closed, close() does nothing.
    if (!open) return dialog.close();
    // A closing menu leaves the DOM after its exit, then React Aria restores
    // its button's focus in the next frame.
    const start = performance.now();
    let frame = 0;
    const show = () => {
      if (document.querySelector('[role="menu"]') && performance.now() - start < MENU_WAIT_MS)
        frame = requestAnimationFrame(show);
      else
        frame = requestAnimationFrame(() => {
          if (!dialog.open) dialog.showModal();
        });
    };
    frame = requestAnimationFrame(show);
    return () => cancelAnimationFrame(frame);
  }, [ref, open]);
}
