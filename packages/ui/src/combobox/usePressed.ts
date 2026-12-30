import { useCallback, useEffect, useRef } from "react";

/** What takes the focus when pressed, in the browsers that give it (Safari gives a button none). */
const CONTROL = "a[href], button, input, select, textarea, [tabindex]";

/**
 * The control under the press in progress, if any. Safari (every browser on an iPhone) focuses no
 * pressed button, so there a blur's `relatedTarget` is null or the dialog around it, never the button.
 * The blur comes between the press and its click: a key, a cancelled press or the click's end forgets it.
 */
export function usePressed() {
  const pressed = useRef<Element | null>(null);
  useEffect(() => {
    const press = (e: Event) => {
      pressed.current = e.target instanceof Element ? e.target.closest(CONTROL) : null;
    };
    const forget = () => {
      pressed.current = null;
    };
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("keydown", forget, true);
    window.addEventListener("pointercancel", forget);
    window.addEventListener("click", forget);
    return () => {
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("keydown", forget, true);
      window.removeEventListener("pointercancel", forget);
      window.removeEventListener("click", forget);
    };
  }, []);
  return useCallback(() => pressed.current, []);
}
