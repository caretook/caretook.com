import { useCallback, useEffect, useRef } from "react";

/** What takes the focus when pressed, in the browsers that give it (Safari gives a button none). */
const CONTROL = "a[href], button, input, select, textarea, [tabindex]";

/** How long after a lifted finger its blur may still come: touch sends the mouse events that move focus late. */
const LATE_BLUR_MS = 400;

/**
 * The control under the press in progress, if any. Safari (every browser on an iPhone) focuses no
 * pressed button, so there a blur's `relatedTarget` is null or the dialog around it, never the button.
 * The blur comes between the press and its click's end. It is forgotten then, or soon after a press
 * that makes no click (dragged off, cancelled), and at once on a key.
 */
export function usePressed() {
  const pressed = useRef<Element | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const forget = () => {
      clearTimeout(timer);
      pressed.current = null;
    };
    const forgetIn = (ms: number) => () => {
      clearTimeout(timer);
      timer = setTimeout(forget, ms);
    };
    const press = (e: PointerEvent) => {
      forget();
      if (e.button === 0 && e.target instanceof Element) pressed.current = e.target.closest(CONTROL);
    };
    // On the way down: a control may stop its press from bubbling.
    const listeners: [string, (e: PointerEvent) => void][] = [
      ["pointerdown", press],
      ["pointerup", forgetIn(LATE_BLUR_MS)],
      ["pointercancel", forget],
      ["click", forgetIn(0)],
      ["keydown", forget],
    ];
    for (const [type, listener] of listeners)
      document.addEventListener(type, listener as EventListener, true);
    return () => {
      for (const [type, listener] of listeners)
        document.removeEventListener(type, listener as EventListener, true);
      forget();
    };
  }, []);
  return useCallback(() => pressed.current, []);
}
