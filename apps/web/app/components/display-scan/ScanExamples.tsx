import type { CSSProperties } from "react";

import type { ExampleKind } from "./exampleDrawings";

import { useLayoutEffect, useRef, useState } from "react";
import { SPIN_TIME, spinFrames } from "~/lib/scan/exampleSpin";
import { DRAWN } from "./exampleDrawings";
import { PhotoCaught } from "./PhotoHint";

/** The drawings' own picture, 390 by 372 with the outline's square 168 of it, its centre 168 from the top. */
const VIEW = { width: 390, height: 372, outline: 168, top: 168 };

/** A layer that isn't part of the drawing now on show: hidden, but for the turn, which sets its own. */
const UNSEEN = {
  still: "motion-safe:opacity-0",
  turned: "motion-reduce:opacity-0",
  turning: "opacity-0",
};

/** How many times the drawings go round (the user, 2026-12-29: "a couple of times"). */
const ROUNDS = 2;

/** One drawing: its layers one over another, the turning ones started with it. */
function Example({ kind, from }: { kind: ExampleKind; from: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const { layers, turnsAt = 0, tall = VIEW.outline } = DRAWN[kind];
  useLayoutEffect(() => {
    // Where less motion is asked for nothing turns: the drawing stands as it does still.
    if (!window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
    const turning = layers.flatMap(({ part, side = "last" }, at) => {
      const layer = ref.current?.children[at];
      if (!part || !layer) return [];
      return layer.animate(spinFrames(part, side, VIEW), {
        duration: SPIN_TIME * 1000,
        delay: (from + turnsAt) * 1000,
        // Over once it has turned: what stands then is the plain drawing, drawn sharp again.
        fill: "backwards",
      });
    });
    return () => turning.forEach((one) => one.cancel());
  }, [from, layers, turnsAt]);
  return (
    <span
      ref={ref}
      data-scan-example={kind}
      className="absolute top-1/2 left-1/2 text-white"
      style={{
        // As large as lets its screen fill the outline: across it, or up it where the screen is tall.
        width: `calc(min(100cqw / ${VIEW.outline}, 100cqh / ${tall}) * ${VIEW.width})`,
        aspectRatio: `${VIEW.width} / ${VIEW.height}`,
        translate: `-50% -${(VIEW.top / VIEW.height) * 100}%`,
      }}
    >
      {layers.map(({ part, when, art }, at) => (
        <svg
          key={at}
          data-spins={part}
          viewBox={`${-VIEW.width / 2} ${-VIEW.top} ${VIEW.width} ${VIEW.height}`}
          className={`absolute inset-0 size-full max-w-none overflow-visible ${when ? UNSEEN[when] : ""}`}
          // Turned about the outline's middle, the drawings' own 0,0.
          style={{ transformOrigin: `50% ${(VIEW.top / VIEW.height) * 100}%` }}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {art}
        </svg>
      ))}
    </span>
  );
}

/**
 * See-through drawings inside a camera's outline, one after another, that show how to hold the thing: a device
 * with its screen filling the outline, or a medicine whose facts do (the pharmacy bottle's plain lines), which
 * then turns to its front. They go twice through `kinds` (a soft fade between; slower, and none turning, where
 * less motion is asked for) and are then gone; whoever shows them takes them away at the first photo. They are drawn to the outline's size and never
 * move it, and say nothing to a screen reader: the camera's own line does.
 *
 * Put it inside the outline's box, which must be a size container (`container-type: size`). `onShow` names the
 * drawing now showing, and null once the last round is over; `usePhotoHint` tells the photo button of it.
 */
export function ScanExamples({
  kinds,
  onShow,
}: {
  kinds: readonly ExampleKind[];
  onShow?: (kind: ExampleKind | null) => void;
}) {
  const [round, setRound] = useState(0);
  if (round >= ROUNDS || !kinds.length) return null;
  const last = kinds.length - 1;
  const startOf = (at: number) => kinds.slice(0, at).reduce((sum, kind) => sum + DRAWN[kind].shows, 0);
  return (
    <span
      // Each round starts the same drawings anew, so no more of them stand there than one round needs.
      key={round}
      aria-hidden="true"
      data-scan-examples={round + 1}
      className="pointer-events-none absolute inset-0 rounded-[inherit]"
    >
      {kinds.map((kind, at) => (
        <span
          key={`${kind}-${at}`}
          data-scan-turn=""
          className="absolute inset-0 rounded-[inherit]"
          style={
            {
              "--at": at,
              "--from": `${startOf(at)}s`,
              "--for": `${DRAWN[kind].shows}s`,
              "--fade": DRAWN[kind].turnsAt || DRAWN[kind].photo ? "scan-example-turning" : undefined,
            } as CSSProperties
          }
          onAnimationStart={() => onShow?.(kind)}
          onAnimationEnd={() => {
            if (at !== last) return;
            setRound(round + 1);
            if (round + 1 >= ROUNDS) onShow?.(null);
          }}
        >
          <Example kind={kind} from={startOf(at)} />
          {DRAWN[kind].photo && <PhotoCaught from={startOf(at)} />}
        </span>
      ))}
    </span>
  );
}

/**
 * For a camera that shows the examples: `hint` rises with each drawing that wants a photo and is 0 while none
 * shows, for the photo button (`ScanFoot`); `caught` is the last such one's number, which stays while it fades.
 */
export function usePhotoHint() {
  const [now, setNow] = useState({ caught: 0, on: false });
  const onShow = (kind: ExampleKind | null) =>
    setNow(({ caught }) =>
      kind && DRAWN[kind].photo ? { caught: caught + 1, on: true } : { caught, on: false },
    );
  return { hint: now.on ? now.caught : 0, caught: now.caught, onShow };
}
