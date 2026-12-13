import type { RefObject } from "react";

import { useCallback, useEffect, useRef } from "react";

/** The longest a dialog waits for the menu that opened it to close. */
const MENU_WAIT_MS = 500;

/**
 * Runs `run` once no menu is open, a frame after: a closing menu leaves the
 * DOM after its exit, then React Aria restores its button's focus in the next
 * frame, so whatever `run` focuses keeps it. Waits at most `MENU_WAIT_MS`.
 * Returns the cancel.
 */
export function afterMenuCloses(run: () => void): () => void {
  const start = performance.now();
  let frame = 0;
  const wait = () => {
    if (document.querySelector('[role="menu"]') && performance.now() - start < MENU_WAIT_MS)
      frame = requestAnimationFrame(wait);
    else frame = requestAnimationFrame(run);
  };
  frame = requestAnimationFrame(wait);
  return () => cancelAnimationFrame(frame);
}

/**
 * Drives a native modal <dialog> from `open`: showModal() once no menu is
 * open (and a frame later), so a menu that opened it (an item in a ⋯ menu)
 * has closed and put focus back on its button first, which is where focus
 * returns when the dialog closes; close() when `open` turns false. Waits at
 * most half a second for the menu, by the clock: a count of frames is far
 * shorter on a fast display.
 *
 * The `close` event of its own close() comes a task later, by when `open` may
 * be true again (a new question asked at once): the dialog's `onClose` drops
 * that one, `if (ownClose() && open) return`, or it would answer the new
 * question. `ownClose` says whether the event is that close's, once.
 */
export function useShowModal(ref: RefObject<HTMLDialogElement | null>, open: boolean) {
  const closing = useRef(false);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    // On a dialog that's already closed, close() does nothing and fires no event.
    if (!open) {
      closing.current = dialog.open;
      return dialog.close();
    }
    return afterMenuCloses(() => {
      if (!dialog.open) dialog.showModal();
    });
  }, [ref, open]);
  return useCallback(() => {
    const own = closing.current;
    closing.current = false;
    return own;
  }, []);
}
