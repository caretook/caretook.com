import { useLayoutEffect, useRef } from "react";

/** Where less motion is asked for nothing here moves: the frame and the touch dot stand, still. */
const moves = () => window.matchMedia("(prefers-reduced-motion: no-preference)").matches;

/** In seconds from the drawing's start: the touch dot, the press, the shutter. */
const AT = { dot: 0.75, press: 1.05, shutter: 1.35 };
/** The shutter, in milliseconds: down, held a moment, back. */
const SHUTTER = { down: 80, held: 60, back: 260 };
/** The frame, from the darkest on. */
const FRAME_MS = 120;
const SHUTTER_MS = SHUTTER.down + SHUTTER.held + SHUTTER.back;

/**
 * The end of a drawing that wants a photo, over all of it: one dark blink, as a shutter, then a thin frame round the
 * thing, caught. Never white, never the whole screen, and the drawing itself never moves.
 */
export function PhotoCaught() {
  const dip = useRef<HTMLSpanElement>(null);
  const frame = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!moves()) return;
    const delay = AT.shutter * 1000;
    const all = [
      dip.current?.animate(
        [
          { opacity: 0 },
          { opacity: 0.6, offset: SHUTTER.down / SHUTTER_MS },
          { opacity: 0.6, offset: (SHUTTER.down + SHUTTER.held) / SHUTTER_MS },
          { opacity: 0 },
        ],
        { duration: SHUTTER_MS, delay },
      ),
      // It comes behind the dark.
      frame.current?.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: FRAME_MS,
        delay: delay + SHUTTER.down,
        fill: "forwards",
      }),
    ];
    return () => all.forEach((one) => one?.cancel());
  }, []);
  return (
    <span data-photo-caught="" className="absolute inset-0 rounded-[inherit]">
      <span ref={dip} className="absolute inset-0 rounded-[inherit] bg-black opacity-0" />
      <span
        ref={frame}
        className="absolute inset-0 rounded-[inherit] border-2 border-white shadow-[0_0_2px_rgb(0_0_0/0.6)] motion-safe:opacity-0"
      />
    </span>
  );
}

/**
 * Inside the real photo button while such a drawing shows: a touch dot comes, the button gives its pressed look
 * for a moment, the dot goes. Where less motion is asked for the dot rests there: a ring would read as focus. The
 * button only looks pressed: a person's own tap works all the while. Keyed by whoever shows it, so each drawing's
 * starts anew.
 */
export function PhotoTap() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!moves()) return;
    const { dot, press, shutter } = AT;
    const all = [
      ref.current?.animate(
        [
          { opacity: 0, scale: 1.4 },
          { opacity: 1, scale: 1, offset: 0.25 },
          { opacity: 1, scale: 0.8, offset: 0.5 },
          { opacity: 1, scale: 0.8, offset: 0.7 },
          { opacity: 0, scale: 1.1 },
        ],
        { duration: (shutter - dot + 0.25) * 1000, delay: dot * 1000 },
      ),
      ref.current?.closest("button")?.animate(
        [
          { scale: 1, filter: "brightness(1)" },
          { scale: 0.95, filter: "brightness(0.85)", offset: 0.35 },
          { scale: 0.95, filter: "brightness(0.85)", offset: 0.65 },
          { scale: 1, filter: "brightness(1)" },
        ],
        { duration: (shutter - press + 0.1) * 1000, delay: press * 1000, easing: "ease-out" },
      ),
    ];
    return () => all.forEach((one) => one?.cancel());
  }, []);
  return (
    <span
      aria-hidden="true"
      data-photo-tap=""
      className="pointer-events-none absolute inset-0 rounded-[inherit]"
    >
      <span
        ref={ref}
        className="border-neutral/70 absolute right-1 bottom-0.5 size-5 rounded-full border-2 bg-white/70 shadow-md motion-safe:opacity-0"
      />
    </span>
  );
}
