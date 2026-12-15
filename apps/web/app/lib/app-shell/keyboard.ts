// Whether a phone's on-screen keyboard is open (B-664): the tab bar hides
// while it is, so typing doesn't lift the bar over the content above the
// keyboard. Browsers don't say so directly; the rule reads a focused text
// field on a coarse pointer and a visual viewport that has shrunk. How much of
// the page the keyboard covers (`useViewportInsets`) lifts the toasts above
// it; the centred sheet keeps to the whole visible area.

import { useEffect, useState } from "react";

/** The visual viewport must be under this share of the layout height to count as a keyboard. */
export const KEYBOARD_SHRINK = 0.75;

/** `<input>` types that take no typing (no keyboard comes up for them). */
const NO_TYPING = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

/** Whether focus on `el` brings up a keyboard: a text input, a textarea or editable content. */
export function isTextEntry(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) return !NO_TYPING.has(el.type) && !el.readOnly && !el.disabled;
  return el instanceof HTMLElement && el.isContentEditable;
}

export type KeyboardSignals = {
  /** A text-entry element has focus. */
  textFocused: boolean;
  /** `(pointer: coarse)`: a touch screen is the main input. */
  coarse: boolean;
  /** The visual viewport's height (unzoomed), or null where `visualViewport` is missing. */
  viewportHeight: number | null;
  /** The height the page has with no keyboard. */
  layoutHeight: number;
};

/**
 * The keyboard is open when a text field has focus on a coarse pointer and the
 * visual viewport is well below the layout height; where there's no
 * `visualViewport`, the focus alone says so.
 */
export function keyboardOpen({
  textFocused,
  coarse,
  viewportHeight,
  layoutHeight,
}: KeyboardSignals): boolean {
  if (!textFocused || !coarse) return false;
  if (viewportHeight === null) return true;
  return viewportHeight < layoutHeight * KEYBOARD_SHRINK;
}

/**
 * `keyboardOpen` for a component, kept current on focus, viewport resizes and
 * pointer changes; false on the server and on desktop. The layout height is
 * the larger of `innerHeight` and the viewport's height last seen with no text
 * field focused, since a web view that resizes for the keyboard (Capacitor)
 * shrinks `innerHeight` too.
 */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const coarse = window.matchMedia?.("(pointer: coarse)");
    const viewport = window.visualViewport;
    const height = () => (viewport ? viewport.height * viewport.scale : null);
    let focused = isTextEntry(document.activeElement);
    let resting = focused ? window.innerHeight : (height() ?? window.innerHeight);
    const update = () => {
      const viewportHeight = height();
      if (!focused && viewportHeight !== null) resting = viewportHeight;
      setOpen(
        keyboardOpen({
          textFocused: focused,
          coarse: coarse?.matches ?? false,
          viewportHeight,
          layoutHeight: Math.max(window.innerHeight, resting),
        }),
      );
    };
    // A fine pointer never has a keyboard, and a move between controls that
    // take no typing changes nothing: neither reads the screen.
    const onFocusChange = (next: boolean) => {
      const was = focused;
      focused = next;
      if (!coarse?.matches || (was === next && !next)) return;
      update();
    };
    const onFocusIn = (event: FocusEvent) => onFocusChange(isTextEntry(event.target as Element | null));
    // While focus moves between fields, `relatedTarget` is the next one.
    const onFocusOut = (event: FocusEvent) =>
      onFocusChange(isTextEntry(event.relatedTarget as Element | null));
    update();
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    viewport?.addEventListener("resize", update);
    window.addEventListener("resize", update);
    coarse?.addEventListener?.("change", update);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      viewport?.removeEventListener("resize", update);
      window.removeEventListener("resize", update);
      coarse?.removeEventListener?.("change", update);
    };
  }, []);
  return open;
}

/** How far the visible area sits inside the layout viewport, from its top and from its bottom. */
export type ViewportInsets = { top: number; bottom: number };

/**
 * Where the visual viewport (what is on screen) sits inside the layout
 * viewport that `position: fixed` places against: `top` is how far it is
 * scrolled down (`visualViewport.offsetTop`), `bottom` how much of the layout
 * viewport the on-screen keyboard covers below it. iOS and Android browsers
 * overlay the keyboard; a web view that resizes for it, such as Capacitor's,
 * gives 0. Both are 0 while zoomed in, where the visual viewport is small for
 * another reason.
 *
 * Something fixed that must stay on screen with the keyboard up needs both.
 * The installed app on iOS (display-mode standalone) doesn't only overlay the
 * keyboard: it also scrolls the visual viewport down inside the layout one
 * (an `offsetTop` of a few hundred pixels), so the visible area starts that
 * far below the layout's top. Bounding a fixed element by the bottom inset
 * alone leaves it counting from the layout's top, and a centred one rides up
 * past the screen's top, under the status bar; Safari in a tab keeps
 * `offsetTop` at 0, which hid this.
 */
export function useViewportInsets(): ViewportInsets {
  const [insets, setInsets] = useState<ViewportInsets>({ top: 0, bottom: 0 });
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      const zoomed = viewport.scale > 1.01;
      const top = zoomed ? 0 : Math.max(0, Math.round(viewport.offsetTop));
      const covered = window.innerHeight - viewport.height - viewport.offsetTop;
      const bottom = zoomed ? 0 : Math.max(0, Math.round(covered));
      setInsets((was) => (was.top === top && was.bottom === bottom ? was : { top, bottom }));
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
  return insets;
}
