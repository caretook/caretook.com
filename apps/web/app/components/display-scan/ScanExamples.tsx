import type { DisplayKind } from "@caretook/data/domain";
import type { CSSProperties, ReactNode } from "react";

import { useState } from "react";

/** What an example is drawn of: a device whose screen is read, or (Jot's camera) a bottle or a list. */
export type ExampleKind = DisplayKind | "bottle" | "list";

/**
 * Each drawing in its own units: the outline is the square -84..84 both ways round 0,0, so a device's screen, or
 * a bottle's label, fills it and its body runs past. `body` is drawn faintest, `screen` strongest, `ink` (the digits or lines on
 * it) between.
 */
const DRAWN: Record<
  ExampleKind,
  {
    body?: ReactNode;
    bodyOpacity?: number;
    screen: ReactNode;
    ink: string;
    /** How much of the square's height its screen needs, with a little room: all of it unless said. */
    tall?: number;
  }
> = {
  cuff: {
    body: (
      <>
        <path d="M-62 -104H62Q94 -104 94 -72V236M-94 236V-72Q-94 -104 -62 -104" />
        <circle cx="-46" cy="132" r="17" />
        <rect x="-8" y="121" width="34" height="22" rx="11" />
        <rect x="38" y="121" width="34" height="22" rx="11" />
      </>
    ),
    screen: <rect x="-62" y="-76" width="124" height="152" rx="9" />,
    ink: "M-34 -62h18v34h-18zM-34 -45h18M-9 -62h18v34h-18zM-9 -45h18M16 -62h18v34h-18zM16 -45h18M-34 -14h18v34h-18zM-34 3h18M-9 -14h18v34h-18zM-9 3h18M16 -14h18v34h-18zM16 3h18M-9 36h14v26h-14zM-9 49h14M11 36h14v26h-14zM11 49h14",
  },
  oximeter: {
    body: (
      <>
        <rect x="-150" y="-86" width="262" height="172" rx="44" />
        <path d="M112 -40H260M112 40H260" />
        <circle cx="-116" cy="0" r="7" />
      </>
    ),
    screen: <rect x="-76" y="-54" width="152" height="108" rx="9" />,
    tall: 124,
    ink: "M-58 -34h26v56h-26zM-58 -6h26M-22 -34h26v56h-26zM-22 -6h26M14 6h13v26h-13zM14 19h13M33 6h13v26h-13zM33 19h13M14 -10v-10M24 -10v-22M34 -10v-16M44 -10v-26M54 -10v-12",
  },
  thermometer: {
    body: (
      <>
        <path d="M-108 -64H260M-108 64H260M-108 -64Q-150 -64 -150 -14V14Q-150 64 -108 64M-150 -14H-260M-150 14H-260" />
        <circle cx="130" cy="0" r="24" />
      </>
    ),
    screen: <rect x="-76" y="-34" width="152" height="68" rx="9" />,
    tall: 84,
    ink: "M-50 -20h22v40h-22zM-50 0h22M-18 -20h22v40h-22zM-18 0h22M14 -20h22v40h-22zM14 0h22M9 20v.1M50 -16h8",
  },
  scale: {
    body: <path d="M-200 260V-96Q-200 -136 -160 -136H160Q200 -136 200 -96V260" />,
    screen: <rect x="-76" y="-31" width="152" height="62" rx="9" />,
    tall: 78,
    ink: "M-58 -18h20v36h-20zM-58 0h20M-29 -18h20v36h-20zM-29 0h20M0 -18h20v36h-20zM0 0h20M29 -18h20v36h-20zM29 0h20M24.5 18v.1M64 10h8",
  },
  bottle: {
    // The label fills the outline, whatever the bottle's size, which runs out of it above and below (the user,
    // 2026-12-28: "label in the guard" is more universal).
    body: (
      <>
        <rect x="-64" y="-158" width="128" height="40" rx="7" />
        <path d="M-78 -78V-104Q-78 -118 -64 -118H64Q78 -118 78 -104V-78M-78 78V138Q-78 156 -60 156H60Q78 156 78 138V78" />
      </>
    ),
    screen: <rect x="-78" y="-78" width="156" height="156" rx="4" />,
    ink: "M-78 -46H78M-78 44H78M-62 -62H10M-62 -24H40M-62 -2H58M-62 20H16M-62 60H30",
  },
  list: {
    // Dotted corners where the outline will be once a list is seen: the sheet is drawn at the size it is held.
    body: (
      <path
        strokeDasharray="3 5"
        d="M-129 -122V-128Q-129 -144 -113 -144H-107M129 -122V-128Q129 -144 113 -144H107M-129 154V160Q-129 176 -113 176H-107M129 154V160Q129 176 113 176H107"
      />
    ),
    bodyOpacity: 0.75,
    screen: <rect x="-112" y="-126" width="224" height="284" rx="4" />,
    ink: "M-90 -98H10M-90 -64H90M-90 -40H90M-90 -16H90M-90 8H90M-90 32H90M-90 56H90M-90 80H90M-90 104H40",
  },
};

/** The drawings' own picture, 390 by 372 with the outline's square 168 of it, its centre 168 from the top. */
const VIEW = { width: 390, height: 372, outline: 168, top: 168 };

/**
 * Faint line drawings inside a camera's outline, one after another, that show how to hold the thing: a device
 * with its screen filling the outline, or a bottle with its label, and its body running past. They turn once through `kinds` (a soft fade
 * between, opacity only; slower where less motion is asked for) and are then gone; whoever shows them takes
 * them away at the first photo. They are drawn to the outline's size and never move it, and say nothing to a
 * screen reader: the camera's own line does.
 *
 * Put it inside the outline's box, which must be a size container (`container-type: size`). `onShow` names the
 * drawing now showing, and null once the turn is over.
 */
export function ScanExamples({
  kinds,
  onShow,
}: {
  kinds: readonly ExampleKind[];
  onShow?: (kind: ExampleKind | null) => void;
}) {
  const [over, setOver] = useState(false);
  if (over || !kinds.length) return null;
  const last = kinds.length - 1;
  return (
    <span aria-hidden="true" data-scan-examples="" className="pointer-events-none absolute inset-0">
      {kinds.map((kind, at) => {
        const { body, bodyOpacity = 0.4, screen, ink, tall = VIEW.outline } = DRAWN[kind];
        return (
          <svg
            key={`${kind}-${at}`}
            data-scan-example={kind}
            viewBox={`${-VIEW.width / 2} ${-VIEW.top} ${VIEW.width} ${VIEW.height}`}
            className="absolute top-1/2 left-1/2 max-w-none overflow-visible text-white drop-shadow-[0_0_2px_rgb(0_0_0/0.6)]"
            style={
              {
                "--at": at,
                // As large as lets its screen fill the outline: across it, or up it where the screen is tall.
                width: `calc(min(100cqw / ${VIEW.outline}, 100cqh / ${tall}) * ${VIEW.width})`,
                aspectRatio: `${VIEW.width} / ${VIEW.height}`,
                translate: `-50% -${(VIEW.top / VIEW.height) * 100}%`,
              } as CSSProperties
            }
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            onAnimationStart={() => onShow?.(kind)}
            onAnimationEnd={() => {
              if (at !== last) return;
              setOver(true);
              onShow?.(null);
            }}
          >
            {body && <g opacity={bodyOpacity}>{body}</g>}
            <g opacity="0.72">{screen}</g>
            <path opacity="0.5" strokeWidth="1.6" d={ink} />
          </svg>
        );
      })}
    </span>
  );
}
