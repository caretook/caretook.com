import type { ScanBox, ScanText } from "@caretook/data/domain";
import type { CaptureFailure, CaptureLight, CaptureReader } from "~/lib/native/textCapture";

import { type RefObject, useEffect, useEffectEvent, useRef, useState } from "react";
import { watchAway } from "~/lib/native/platform";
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
 *
 * The phone takes the camera away when the app is left (locked, a call, another app): `onEnded("left")` is told
 * once, whichever way the page learns of it, and while still `on` the camera starts again by itself as the app
 * comes back. `onBack`: it is back, for a caller that turned the camera off when it ended otherwise.
 * `light`: whether the phone's light is wanted, asked at each start.
 */
export function useCapture({
  on,
  again = 0,
  fast,
  light,
  onText,
  onEnded,
  onBack,
}: {
  on: boolean;
  /** Rises to start the camera again: one that failed to start is still `on`, so nothing else would ask twice. */
  again?: number;
  fast?: boolean;
  light?: () => CaptureLight;
  onText: (text: ScanText) => void;
  onEnded?: (why: CaptureFailure) => void;
  onBack?: () => void;
}): { windowRef: RefObject<HTMLDivElement | null>; state: CaptureState; reader?: CaptureReader } {
  const windowRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<Exclude<CaptureState, "off">>("starting");
  const [reader, setReader] = useState<CaptureReader>();
  const text = useEffectEvent(onText);
  const lit = useEffectEvent(() => light?.() ?? false);
  /** The app is left: no camera starts until it is back. The ref is for what comes between renders. */
  const left = useRef(false);
  const [away, setAway] = useState(false);
  /** Rises each time the app is back: leaving and coming back may both be told before the next render. */
  const [returns, setReturns] = useState(0);
  const leave = useEffectEvent(() => {
    if (left.current) return;
    left.current = true;
    setAway(true);
    setState("starting");
    if (on) onEnded?.("left");
  });
  const back = useEffectEvent(() => {
    if (!left.current) return;
    left.current = false;
    setAway(false);
    setReturns((n) => n + 1);
    onBack?.();
  });
  const ended = useEffectEvent((why: CaptureFailure) => {
    if (why === "left") return leave();
    setState({ failed: why });
    onEnded?.(why);
  });
  useEffect(() => watchAway({ onLeft: () => leave(), onBack: () => back() }), []);

  useEffect(() => {
    const element = windowRef.current;
    if (!on || away || !element) return;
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
        light: lit(),
        onText: (seen) => live && text(seen),
        onEnded: (why) => live && ended(why),
      }).then((started) => {
        // A start the leaving cut short failed at nothing.
        if (!live || left.current) return;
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
  }, [on, again, fast, away, returns]);

  return { windowRef, state: on ? state : "off", reader: on ? reader : undefined };
}
