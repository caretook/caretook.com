import type { CSSProperties } from "react";

import type { SpinSide } from "~/lib/scan/exampleSpin";
import type { Layer, MedicineFace, MedicineKind } from "./exampleDrawings";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { edgeFrames, SPIN_TIME, spinFrames } from "~/lib/scan/exampleSpin";
import { DETAILED, DRAWN, FACES } from "./exampleDrawings";

/** How long each side rests before the next half turn, in seconds. */
export const REST = 3;

/** What of the drawings' units it shows, 0,0 the middle of the label: room for a box half turned. */
const VIEW = { x: -124, y: -166, width: 248, height: 332 };

/** The scanner's own four corners, round the label. */
const CORNERS =
  "M-84 -52V-68Q-84 -84 -68 -84H-52M52 -84H68Q84 -84 84 -68V-52M84 52V68Q84 84 68 84H52M-52 84H-68Q-84 84 -84 68V52";

/** Which half of the turn each side is. */
const sideOf = (face: MedicineFace): SpinSide => (face === "facts" ? "first" : "last");

/** Which layers stand on show while a side rests to the front. */
const stands = ({ part, side = "last" }: Layer, front: SpinSide) => {
  if (part === undefined) return true;
  if (part === "plug") return false;
  return part === "top" || side === front;
};

/** Whether it is on screen, and may move: never where less motion is asked for. */
function useMoving(ref: { current: Element | null }, wanted: boolean) {
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    if (!wanted || !ref.current) return;
    if (!window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
    const seen = new IntersectionObserver((entries) => setMoving(entries.at(-1)!.isIntersecting));
    seen.observe(ref.current);
    return () => {
      seen.disconnect();
      setMoving(false);
    };
  }, [ref, wanted]);
  return moving;
}

/**
 * A medicine as the scanner's hints draw it (`ScanExamples`), large, for the help: on a dark tile of its own, in
 * light and dark themes alike, nearly solid, its label's rows in words, with the scanner's corners round it. On
 * screen it goes from its facts to its front and back, with a long rest on each; where less motion is asked for
 * it stands (the pharmacy bottle on its Rx, the others on their facts).
 *
 * `face`: it stands on that side, for a pair of stills. `className` sets its width: the rows are 11 px from
 * 184 px on, so give it no less. It says nothing to a screen reader.
 */
export function MedicineTurn({
  kind,
  face,
  plain = false,
  className = "",
}: {
  kind: MedicineKind;
  face?: MedicineFace;
  /** Its label's rows as lines, only the title in words: for where it stands too small to read. */
  plain?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [turnedTo, setTurnedTo] = useState<SpinSide>(sideOf(FACES[kind][0]));
  const front = face ? sideOf(face) : turnedTo;
  const moving = useMoving(ref, !face);
  const { layers } = (plain ? DRAWN : DETAILED)[kind];

  useLayoutEffect(() => {
    if (!moving) return;
    let spin: Animation[] = [];
    const rest = setTimeout(() => {
      spin = layers.flatMap(({ part, side = "last" }, at) => {
        const layer = ref.current?.children[at];
        if (!part || !layer) return [];
        const how: KeyframeAnimationOptions = {
          duration: SPIN_TIME * 1000,
          direction: front === "first" ? "normal" : "reverse",
          fill: "forwards",
        };
        return [
          ...(part === "side" || part === "top" ? [layer.animate(edgeFrames(part, side), how)] : []),
          layer.animate(spinFrames(part, side, VIEW), how),
        ];
      });
      // Then the side it has come to is drawn as it stands, and the spin let go in the same paint.
      const last = spin.at(-1);
      if (last) last.onfinish = () => setTurnedTo(front === "first" ? "last" : "first");
    }, REST * 1000);
    return () => {
      clearTimeout(rest);
      spin.forEach((one) => one.cancel());
    };
  }, [moving, front, layers]);

  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-medicine-turn={kind}
      data-front={front}
      className={`rounded-field relative block shrink-0 overflow-hidden bg-gray-600 text-white ${className}`}
      style={{ "--example-solid": 1, aspectRatio: `${VIEW.width} / ${VIEW.height}` } as CSSProperties}
    >
      {[...layers, { art: <path d={CORNERS} strokeWidth="3.5" /> } satisfies Layer].map(
        (layer: Layer, at) => {
          const { part, side = "last", art } = layer;
          // Where the side shown is the first, what turns with it stands as the turn finds it.
          const placed = part && front === "first" ? spinFrames(part, side, VIEW)[0]!.transform : undefined;
          return (
            <svg
              key={at}
              viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`}
              className={`absolute inset-0 size-full max-w-none overflow-visible ${stands(layer, front) ? "" : "opacity-0"}`}
              style={{
                transformOrigin: `${(-VIEW.x / VIEW.width) * 100}% ${(-VIEW.y / VIEW.height) * 100}%`,
                transform: placed as string | undefined,
              }}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {art}
            </svg>
          );
        },
      )}
    </span>
  );
}
