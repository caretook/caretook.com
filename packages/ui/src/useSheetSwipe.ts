import type { RefObject } from "react";

import { useEffect, useRef } from "react";
import { viewportInsets } from "./viewport";

// Swiping a full sheet down closes it, as its Close button does (B-4852).
// Touch only, one finger, below `sm`, where the sheet fills the screen. It
// starts on the title row, or anywhere while the sheet is at its top, but not
// where a drag down means something else (`dragIsItsOwn`). The panel follows
// the finger and the dimming thins with it (`--sheet-pull`, theme.css); let go
// far enough down, or with a flick, it closes, else it springs back.
//
// The styles are set on the elements, not through React: a frame a move, and
// React keeps what it didn't set. Under "reduce motion" nothing slides.

/** Let go past this share of the panel's height, it closes. */
const CLOSE_SHARE = 1 / 3;
/** A flick: this fast (px/ms) as it is let go, and at least this far (px). */
const FLICK_SPEED = 0.5;
const FLICK_PX = 32;
/** The speed is read over the last moments of the drag, not the whole of it. */
const SPEED_MS = 100;
/** The finger has moved this far down before anything follows it, so a tap that slips moves nothing. */
const SLOP = 8;
/** Tailwind's `sm`: from here a full sheet is a centred card. */
const CARD_FROM = "(min-width: 40rem)";

const NO_KEYBOARD_INPUTS = [
  "checkbox",
  "radio",
  "button",
  "submit",
  "reset",
  "file",
  "color",
  "range",
  "image",
];
const EDITABLE = "textarea, select, [contenteditable]:not([contenteditable='false']), [role='spinbutton']";

/** A field a finger edits or that brings the keyboard. */
const isTextField = (el: Element | null) =>
  !!el &&
  (el.closest(EDITABLE) !== null ||
    (el instanceof HTMLInputElement && !NO_KEYBOARD_INPUTS.includes(el.type)));

const selectingText = () => window.getSelection()?.isCollapsed === false;

/** A drag down from here is not the sheet's: a field, a slider, a picture that moves, a scrolled list, a dialog on top. */
function dragIsItsOwn(target: Element, panel: HTMLElement) {
  if (isTextField(target) || target.closest("dialog, input[type='range'], [role='slider']")) return true;
  if (selectingText()) return true;
  const onTitle = target.closest("[data-sheet-title]") !== null;
  for (let el: Element | null = target; el; el = el.parentElement) {
    if (el === panel) return !onTitle && panel.scrollTop > 0;
    if (el.scrollTop > 0) return true;
    const touch = getComputedStyle(el).touchAction;
    if (touch === "none" || (touch.includes("pan-x") && !touch.includes("pan-y"))) return true;
  }
  return true;
}

const reducesMotion = () => !window.matchMedia("(prefers-reduced-motion: no-preference)").matches;

type Drag = {
  id: number;
  x: number;
  y: number;
  /** The finger is taken to be pulling the sheet (past `SLOP`). */
  pulling: boolean;
  /** The keyboard is up: this pull only puts it away. */
  keyboard: boolean;
  down: number;
  trail: { at: number; y: number }[];
};

export function useSheetSwipe({
  panelRef,
  busy,
  asks,
  dismiss,
}: {
  panelRef: RefObject<HTMLElement | null>;
  /** The sheet is closing or asking already. */
  busy: boolean;
  /** Closing would ask "Discard changes?": the sheet springs back first. */
  asks: () => boolean;
  /** What Close does. */
  dismiss: () => void;
}) {
  const latest = useRef({ busy, asks, dismiss });
  useEffect(() => {
    latest.current = { busy, asks, dismiss };
  });

  // Swiped out, but the caller kept the sheet: it is back where it was.
  const wasBusy = useRef(busy);
  useEffect(() => {
    if (wasBusy.current && !busy) settle(panelRef.current);
    wasBusy.current = busy;
  }, [busy, panelRef]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    let drag: Drag | null = null;
    /** Springing back. */
    let returning = false;
    let gone = false;
    /** The touch's pointer, to call off a press it began. */
    let pointer: PointerEvent | null = null;

    const springBack = async () => {
      if (!panel.dataset.swipe) return;
      returning = true;
      swipeTo(panel, 0, "back");
      // Waited for, never cut short: a sheet closing meanwhile waits on this transition too.
      await Promise.allSettled(panel.getAnimations().map((animation) => animation.finished));
      returning = false;
      if (!gone && panel.dataset.swipe === "back") settle(panel);
    };

    const onPointerDown = (e: PointerEvent) => {
      pointer = e;
    };

    const onStart = (e: TouchEvent) => {
      if (drag) {
        // A second finger drops it.
        drag = null;
        void springBack();
        return;
      }
      const touch = e.touches.length === 1 ? e.touches.item(0) : null;
      if (!touch || returning || latest.current.busy || !(e.target instanceof Element)) return;
      if (window.matchMedia(CARD_FROM).matches || (window.visualViewport?.scale ?? 1) > 1.01) return;
      // A save under way: Close is still there for whoever means it.
      if (panel.querySelector("button[aria-busy='true']") || dragIsItsOwn(e.target, panel)) return;
      drag = {
        id: touch.identifier,
        x: touch.clientX,
        y: touch.clientY,
        pulling: false,
        keyboard: isTextField(document.activeElement) && viewportInsets().bottom > 0,
        down: 0,
        trail: [{ at: e.timeStamp, y: touch.clientY }],
      };
    };

    const onMove = (e: TouchEvent) => {
      if (!drag) return;
      const touch = e.touches.length === 1 ? e.touches.item(0) : null;
      if (!touch || touch.identifier !== drag.id) {
        drag = null;
        void springBack();
        return;
      }
      const dy = touch.clientY - drag.y;
      if (!drag.pulling) {
        // The browser scrolls (or a sideways drag, or a selection just begun has it): not a pull.
        if (dy < 0 || Math.abs(touch.clientX - drag.x) > dy || !e.cancelable || selectingText()) {
          drag = null;
          return;
        }
        // From the first move, or iOS starts its bounce and can't be stopped.
        e.preventDefault();
        if (dy < SLOP) return;
        drag.pulling = true;
        // A button under the finger moves with it, so letting go would press it.
        pointer?.target?.dispatchEvent(
          new PointerEvent("pointercancel", {
            bubbles: true,
            pointerId: pointer.pointerId,
            pointerType: pointer.pointerType,
          }),
        );
        // To the dialog, not a blur: the sheet's focus trap would put a lost focus back in the field.
        if (drag.keyboard)
          panel.querySelector<HTMLElement>("[role='dialog']")?.focus({ preventScroll: true });
      }
      if (e.cancelable) e.preventDefault();
      if (drag.keyboard) return;
      drag.down = Math.max(0, dy);
      drag.trail.push({ at: e.timeStamp, y: touch.clientY });
      while (drag.trail.length > 2 && e.timeStamp - (drag.trail[0]?.at ?? 0) > SPEED_MS) drag.trail.shift();
      if (!reducesMotion()) swipeTo(panel, drag.down, "pull");
    };

    const onEnd = (e: TouchEvent) => {
      const ended = drag;
      drag = null;
      if (!ended?.pulling || ended.keyboard) return;
      // No click from the end of a drag.
      if (e.cancelable) e.preventDefault();
      const [first] = ended.trail;
      const last = ended.trail.at(-1);
      // A finger that stopped before it let go flicks nothing.
      const over = first ? e.timeStamp - first.at : 0;
      const speed = first && last && over > 0 && over <= SPEED_MS * 2 ? (last.y - first.y) / over : 0;
      const closes =
        speed > -FLICK_SPEED &&
        (ended.down >= panel.clientHeight * CLOSE_SHARE || (speed >= FLICK_SPEED && ended.down >= FLICK_PX));
      if (!closes || latest.current.busy) return void springBack();
      if (latest.current.asks()) return void springBack().then(() => !gone && latest.current.dismiss());
      if (panel.dataset.swipe) swipeTo(panel, null, "out");
      latest.current.dismiss();
    };

    const onCancel = () => {
      drag = null;
      void springBack();
    };

    panel.addEventListener("pointerdown", onPointerDown, true);
    panel.addEventListener("touchstart", onStart, { passive: true });
    // Not passive: it holds up the browser's own scroll and bounce, once the drag is a pull.
    panel.addEventListener("touchmove", onMove, { passive: false });
    panel.addEventListener("touchend", onEnd, { passive: false });
    panel.addEventListener("touchcancel", onCancel, { passive: true });
    return () => {
      gone = true;
      panel.removeEventListener("pointerdown", onPointerDown, true);
      panel.removeEventListener("touchstart", onStart);
      panel.removeEventListener("touchmove", onMove);
      panel.removeEventListener("touchend", onEnd);
      panel.removeEventListener("touchcancel", onCancel);
    };
  }, [panelRef]);
}

const overlayOf = (panel: HTMLElement) => panel.closest<HTMLElement>('[data-sheet="overlay"]');

/** The panel `down` px from its place (null: off the screen), and the dimming thinned by as much of it. */
function swipeTo(panel: HTMLElement, down: number | null, state: "pull" | "back" | "out") {
  const overlay = overlayOf(panel);
  panel.dataset.swipe = state;
  panel.style.translate = down === null ? "0 100%" : `0 ${down}px`;
  if (!overlay) return;
  overlay.dataset.swipe = state;
  // Leaving, the whole overlay fades, so its dimming stays as it was.
  if (down !== null)
    overlay.style.setProperty("--sheet-pull", String(Math.min(1, down / (panel.clientHeight || 1))));
}

/** Nothing left of a swipe on the sheet. */
function settle(panel: HTMLElement | null) {
  if (!panel) return;
  const overlay = overlayOf(panel);
  delete panel.dataset.swipe;
  panel.style.removeProperty("translate");
  if (!overlay) return;
  delete overlay.dataset.swipe;
  overlay.style.removeProperty("--sheet-pull");
}
