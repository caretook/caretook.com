import type { ScanBox, ScanText } from "@caretook/data/domain";
import type { CaptureFailure, CaptureReader } from "~/lib/native/textCapture";

import { type RefObject, useEffect, useEffectEvent, useRef, useState } from "react";
import { placeCapture, startCapture, stopCapture } from "~/lib/native/textCapture";

export type CaptureState = "off" | "starting" | "running" | { failed: CaptureFailure };

const boxOf = (element: Element): ScanBox => {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
};

/**
 * The live camera while `on`, shown behind the page where the element with
 * `windowRef` is. The page is see-through while it's on (app.css,
 * `data-camera-behind`), so everything else in that element's place must be too.
 * `reader`: which reader is reading, once it runs, where the app says (a recording's header).
 */
export function useCapture({
  on,
  again = 0,
  fast,
  onText,
  onEnded,
}: {
  on: boolean;
  /** Rises to start the camera again: one that failed to start is still `on`, so nothing else would ask twice. */
  again?: number;
  fast?: boolean;
  onText: (text: ScanText) => void;
  onEnded?: (why: CaptureFailure) => void;
}): { windowRef: RefObject<HTMLDivElement | null>; state: CaptureState; reader?: CaptureReader } {
  const windowRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<Exclude<CaptureState, "off">>("starting");
  const [reader, setReader] = useState<CaptureReader>();
  const text = useEffectEvent(onText);
  const ended = useEffectEvent((why: CaptureFailure) => {
    setState({ failed: why });
    onEnded?.(why);
  });

  useEffect(() => {
    const element = windowRef.current;
    if (!on || !element) return;
    let live = true;
    const root = document.documentElement;
    root.dataset.cameraBehind = "";
    setState("starting");
    // Started once the element has a place, not as this runs: a dialog's own effect opens it after this one, and
    // until then its place is nowhere. A camera started there showed nothing until it was moved, and the move
    // could reach the phone while it still asked for the camera, and be lost.
    let asked = false;
    const observer = new ResizeObserver(() => {
      const window = boxOf(element);
      if (!window.width || !window.height) return;
      if (asked) return void placeCapture(window);
      asked = true;
      void startCapture({
        window,
        fast,
        onText: (seen) => live && text(seen),
        onEnded: (why) => live && ended(why),
      }).then((started) => {
        if (!live) return;
        setState("ok" in started ? "running" : started);
        setReader("ok" in started ? started.reader : undefined);
      });
    });
    observer.observe(element);
    return () => {
      live = false;
      observer.disconnect();
      delete root.dataset.cameraBehind;
      void stopCapture();
    };
  }, [on, again, fast]);

  return { windowRef, state: on ? state : "off", reader: on ? reader : undefined };
}
