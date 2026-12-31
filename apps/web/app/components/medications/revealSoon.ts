import type { RefObject } from "react";

import { revealField } from "@caretook/ui";

/** How long a form just opened tries to take the focus: longer than any sheet takes to close. */
const REVEAL_FOR_MS = 1000;

/**
 * Focuses the form's field at `selector`, in the middle of the screen, from the next frame on. A sheet still closing
 * over the form (Jot's, which was left for it) keeps the page from taking focus, so it is tried each frame until the
 * field has it, the person has tapped, typed or gone elsewhere in the form, or the time is up (a page out of sight
 * gets its frames only once it is back). Returns what calls it off.
 */
export function revealSoon(form: RefObject<HTMLFormElement | null>, selector: string) {
  const until = performance.now() + REVEAL_FOR_MS;
  const over = new AbortController();
  let tried = false;
  const reveal = () => {
    // The first time, a focus in the form can be the sheet's own, which this one replaces.
    if (performance.now() >= until || (tried && form.current?.contains(document.activeElement)))
      return over.abort();
    tried = true;
    const field = form.current?.querySelector(selector);
    if (field) revealField(form.current, field)?.scrollIntoView({ block: "center" });
    if (!field || document.activeElement === field) return over.abort();
    frame = requestAnimationFrame(reveal);
  };
  let frame = requestAnimationFrame(reveal);
  over.signal.addEventListener("abort", () => cancelAnimationFrame(frame));
  for (const type of ["pointerdown", "keydown"])
    form.current?.addEventListener(type, () => over.abort(), { signal: over.signal, capture: true });
  return () => over.abort();
}
