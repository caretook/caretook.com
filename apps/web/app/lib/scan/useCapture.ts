import type { ScanBox, ScanText } from "@caretook/data/domain";
import type { CaptureFailure } from "~/lib/native/textCapture";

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
 */
export function useCapture({
  on,
  fast,
  onText,
  onEnded,
}: {
  on: boolean;
  fast?: boolean;
  onText: (text: ScanText) => void;
  onEnded?: (why: CaptureFailure) => void;
}): { windowRef: RefObject<HTMLDivElement | null>; state: CaptureState } {
  const windowRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<Exclude<CaptureState, "off">>("starting");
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
    void startCapture({
      window: boxOf(element),
      fast,
      onText: (seen) => live && text(seen),
      onEnded: (why) => live && ended(why),
    }).then((started) => {
      if (live) setState("ok" in started ? "running" : started);
    });
    const observer = new ResizeObserver(() => void placeCapture(boxOf(element)));
    observer.observe(element);
    return () => {
      live = false;
      observer.disconnect();
      delete root.dataset.cameraBehind;
      void stopCapture();
    };
  }, [on, fast]);

  return { windowRef, state: on ? state : "off" };
}
