import { useLayoutEffect, useRef } from "react";
import { PHOTO_AT } from "./exampleDrawings";

/** Where less motion is asked for nothing here moves: the frame and the button's ring stand, steady. */
const moves = () => window.matchMedia("(prefers-reduced-motion: no-preference)").matches;

/**
 * The end of a drawing that wants a photo, inside the outline: one soft dark dip, as a shutter, then a thin frame
 * round the thing, caught. Never white, never the whole screen, and the drawing itself never moves. `from`: the
 * drawing's start, in seconds from now.
 */
export function PhotoCaught({ from = 0 }: { from?: number }) {
  const dip = useRef<HTMLSpanElement>(null);
  const frame = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!moves()) return;
    const delay = (from + PHOTO_AT.dips) * 1000;
    const all = [
      dip.current?.animate([{ opacity: 0 }, { opacity: 0.34, offset: 120 / 370 }, { opacity: 0 }], {
        duration: 370,
        delay,
      }),
      frame.current?.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 120,
        delay: delay + 120,
        fill: "forwards",
      }),
    ];
    return () => all.forEach((one) => one?.cancel());
  }, [from]);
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
 * for a moment, the dot goes. It only looks pressed: a person's own tap works all the while. Keyed by whoever
 * shows it, so each drawing's starts anew.
 */
export function PhotoTap() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!moves()) return;
    const { dot, press, dips } = PHOTO_AT;
    const all = [
      ref.current?.animate(
        [
          { opacity: 0, scale: 1.4 },
          { opacity: 1, scale: 1, offset: 0.25 },
          { opacity: 1, scale: 0.8, offset: 0.5 },
          { opacity: 1, scale: 0.8, offset: 0.7 },
          { opacity: 0, scale: 1.1 },
        ],
        { duration: (dips - dot + 0.25) * 1000, delay: dot * 1000 },
      ),
      ref.current?.closest("button")?.animate(
        [
          { scale: 1, filter: "brightness(1)" },
          { scale: 0.95, filter: "brightness(0.85)", offset: 0.35 },
          { scale: 0.95, filter: "brightness(0.85)", offset: 0.65 },
          { scale: 1, filter: "brightness(1)" },
        ],
        { duration: (dips - press + 0.1) * 1000, delay: press * 1000, easing: "ease-out" },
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
        className="border-neutral/70 absolute right-1 -bottom-4 size-8 rounded-full border-2 bg-white/70 opacity-0 shadow-md"
      />
      <span className="border-base-content/60 absolute -inset-1 rounded-[inherit] border-2 motion-safe:hidden" />
    </span>
  );
}
