import type { DisplayKind } from "@caretook/data/domain";
import type { CSSProperties, ReactNode } from "react";

import type { SpinPart, SpinSide } from "~/lib/scan/exampleSpin";

import { scan as scanText } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";

/** The medicines, in the order the help shows them. */
export const MEDICINES = ["bottle", "box", "jar"] as const;
export type MedicineKind = (typeof MEDICINES)[number];

/** A medicine's two sides, in the order they are scanned: a pharmacy bottle's front has its Rx. */
export type MedicineFace = "facts" | "front";
export const FACES: Record<MedicineKind, readonly [MedicineFace, MedicineFace]> = {
  bottle: ["front", "facts"],
  box: ["facts", "front"],
  jar: ["facts", "front"],
};

/**
 * What an example is drawn of: a device whose screen is read, or (a camera that sorts what it sees) a pharmacy
 * bottle, an over-the-counter box, a supplement's jar or a list.
 */
export type ExampleKind = DisplayKind | MedicineKind | "list";

/**
 * One flat picture of a drawing. A medicine makes half a turn, so each part of it that moves is a layer of its
 * own (`exampleSpin`); a device and a list are one layer, still.
 */
export type Layer = {
  /** What it is of the thing that turns, and on which side: none, it stays where it is. */
  part?: SpinPart;
  side?: SpinSide;
  /**
   * When it belongs to the drawing, always unless said: `still`, where it doesn't turn (less motion asked for, or
   * shown as a plain picture: `stillLayers`); `turned`, once it has; `turning`, neither.
   */
  when?: "still" | "turned" | "turning";
  art: ReactNode;
};

export type Drawing = {
  layers: readonly Layer[];
  /** How much of the square's height its screen needs, with a little room: all of it unless said. */
  tall?: number;
  /** For how long it shows, in seconds, and for one that turns when the turn starts. */
  shows: number;
  turnsAt?: number;
  /** It wants a photo, not only to be held in view: it ends with the photo button pressed and a shutter (`PhotoHint`). */
  photo?: boolean;
};

/** The drawing as a plain picture: a medicine's facts (the pharmacy bottle's Rx), no part of it moving. */
export const stillLayers = ({ layers }: Drawing) =>
  layers.filter(({ when }) => when === undefined || when === "still");

/** Read, turn, read: the facts need reading before the turn, the pharmacy bottle's plain lines don't. */
const FACTS_FIRST = { shows: 4, turnsAt: 1.5 };
/** A second longer than a drawing that only stands: the user saw it so and said yes (2026-12-29, B-4652). */
const WANTS_PHOTO = { shows: 3.4, photo: true };
const LINES_FIRST = { shows: 3.2, turnsAt: 0.7 };

/**
 * All of a drawing is see-through (the user, 2026-12-28): what is being lined up shows behind it. Whoever shows
 * one where no camera is behind it can make it more solid: `--example-solid` on anything round it, 0 to 1.
 */
const seeThrough = (least: number, most: number) => ({
  fillOpacity: `calc(${least} + ${(most - least).toFixed(2)} * var(--example-solid, 0))`,
});
const SEE_THROUGH = { tint: seeThrough(0.3, 0.85), cap: seeThrough(0.45, 0.95), pane: seeThrough(0.28, 0.8) };

type Line = { d: string; width?: number; soft?: boolean };

/**
 * White lines over a wider dark one, which keeps them crisp on a bright picture. Not a shadow (a CSS filter): it
 * would shade the see-through parts too, and be drawn again for each frame of a turn.
 */
function Ink({ lines }: { lines: readonly Line[] }) {
  const drawn = (halo: number) =>
    lines.map(({ d, width = 2.5, soft }) => (
      <path key={d} d={d} strokeWidth={width + halo} opacity={soft ? 0.75 : 1} />
    ));
  return (
    <>
      <g stroke="#000" strokeOpacity="0.4">
        {drawn(2)}
      </g>
      {drawn(0)}
    </>
  );
}

/** A label's own heading. */
function Heading({ y, size, children }: { y: number; size: number; children: string }) {
  const words = { x: -66, y, fontSize: size, fontWeight: 800, textLength: 132 };
  return (
    <>
      <text {...words} lengthAdjust="spacingAndGlyphs" stroke="#000" strokeOpacity="0.4" strokeWidth="2.5">
        {children}
      </text>
      <text {...words} lengthAdjust="spacingAndGlyphs" fill="currentColor" stroke="none">
        {children}
      </text>
    </>
  );
}

/**
 * The words on the front of a medicine sold without a prescription, in the person's language, over a small
 * picture: large, on two lines where they are long.
 */
function FrontWords({ of }: { of: "box" | "jar" }) {
  const words = useText(scanText)(`kind.example.front.${of}`);
  const cut = words.length > 12 ? words.lastIndexOf(" ") : -1;
  const lines = cut < 0 ? [words] : [words.slice(0, cut), words.slice(cut + 1)];
  const size = Math.min(28, 210 / Math.max(...lines.map((line) => line.length)));
  const text = lines.map((line, at) => (
    <text key={line} x="0" y={lines.length === 1 ? -23 : -36 + at * 30} textAnchor="middle">
      {line}
    </text>
  ));
  return (
    <>
      <g fontSize={size} fontWeight="800">
        <g stroke="#000" strokeOpacity="0.4" strokeWidth="2.5">
          {text}
        </g>
        <g fill="currentColor" stroke="none">
          {text}
        </g>
      </g>
      {/* Up under a single line, so words and picture stand in the pane's middle together. */}
      <g transform={lines.length === 1 ? "translate(0 -17)" : undefined}>
        <Ink
          lines={[
            of === "box"
              ? // A capsule.
                { d: "M-20 22H20A14 14 0 0 1 20 50H-20A14 14 0 0 1 -20 22ZM0 22V50", width: 4 }
              : // A leaf.
                { d: "M-26 52Q-30 14 26 12Q28 56 -14 46M-26 58Q-14 36 10 26", width: 4 },
          ]}
        />
      </g>
    </>
  );
}

/**
 * Edges in their own colour, over a wider dark line. `way`: which of a turning face's edges they are, along the box
 * or away from the person: a slanted face makes a line fat, and whoever shows it large keeps it as drawn (`edgeFrames`).
 */
function Edges({ color, way, children }: { color: string; way?: "along" | "away"; children: ReactNode }) {
  const wide = (width: number): CSSProperties =>
    way
      ? {
          strokeWidth: `calc(${width}px * var(--edge-${way}, 1))`,
          strokeLinecap: "var(--edge-cap, round)" as CSSProperties["strokeLinecap"],
        }
      : { strokeWidth: width };
  return (
    <>
      <g stroke="#000" strokeOpacity="0.4" style={wide(5)}>
        {children}
      </g>
      <g stroke={color} style={wide(3)}>
        {children}
      </g>
    </>
  );
}

/** A colour the camera's picture shows through; a second shape in `d` is a hole in it. */
function Tint({ color, d }: { color: string; d: string }) {
  return <path d={d} fillRule="evenodd" fill={color} style={SEE_THROUGH.tint} stroke="none" />;
}

/** A label or a screen: a dark see-through pane, for white ink to show on. */
function Pane({ children }: { children: ReactNode }) {
  return (
    <>
      <g fill="#000" style={SEE_THROUGH.pane} stroke="none">
        {children}
      </g>
      <Edges color="currentColor">{children}</Edges>
    </>
  );
}

// ---- The devices: still, the screen filling the outline.

const DEVICE = { tint: "#94a3b8", edge: "#e2e8f0" };

/** `fill`: the body's shape, with its screen's as the hole. */
function device(fill: string, body: ReactNode, screen: ReactNode, ink: string, tall?: number): Drawing {
  const art = (
    <>
      <Tint color={DEVICE.tint} d={fill} />
      <Edges color={DEVICE.edge}>{body}</Edges>
      <Pane>{screen}</Pane>
      <Ink lines={[{ d: ink, width: 2 }]} />
    </>
  );
  return { layers: [{ art }], tall, shows: 2.4 };
}

// ---- The medicines: the label fills the outline, whatever the thing's size, which runs out of it above and
// below (the user, 2026-12-28: "label in the guard" is more universal). They show their facts, then turn to their front (the user, 2026-12-29).

/** The outline's square, its corners rounded as the outline's are: no colour lies in it at rest. */
const SQUARE = "M-68 -84H68Q84 -84 84 -68V68Q84 84 68 84H-68Q-84 84 -84 68V-68Q-84 -84 -68 -84Z";
const LABEL = <rect x="-78" y="-78" width="156" height="156" rx="6" />;

/** A bottle turns by its label going round it: the rest of it looks the same from every side. */
function bottle(
  { tint, edge }: { tint: string; edge: string },
  body: string,
  cap: ReactNode,
  ridges: string,
  first: ReactNode,
  last: ReactNode,
  /** Which side stands for it where it doesn't turn. */
  still: SpinSide,
  times: { shows: number; turnsAt: number },
): Drawing {
  const label = (words: ReactNode) => (
    <>
      <Pane>{LABEL}</Pane>
      {words}
    </>
  );
  return {
    ...times,
    layers: [
      {
        art: (
          <>
            <Tint color={tint} d={`${body}Z${SQUARE}`} />
            <Edges color={edge}>
              <path d={body} />
            </Edges>
            <g fill="currentColor" style={SEE_THROUGH.cap} stroke="none">
              {cap}
            </g>
            <Edges color="currentColor">{cap}</Edges>
            <path stroke="#1f2937" strokeOpacity="0.8" d={ridges} />
          </>
        ),
      },
      // The bottle's colour where a label stands, while none does.
      { part: "plug", side: "last", when: "turning", art: <Tint color={tint} d={SQUARE} /> },
      { part: "label", side: "first", when: still === "first" ? "still" : "turning", art: label(first) },
      { part: "label", side: "last", when: still === "last" ? undefined : "turned", art: label(last) },
    ],
  };
}

/** A box turns as a box does: its facts, then its side, then its front. */
function box({ tint, edge }: { tint: string; edge: string }, first: ReactNode, last: ReactNode): Drawing {
  const front = "M-94 -112H94V138H-94Z";
  const Line = ({ d, way }: { d: string; way?: "along" | "away" }) => (
    <Edges color={edge} way={way}>
      <path d={d} />
    </Edges>
  );
  const face = (words: ReactNode) => (
    <>
      <Tint color={tint} d={`${front}${SQUARE}`} />
      <Line d={front} />
      <Pane>{LABEL}</Pane>
      {words}
    </>
  );
  // The side to the right of each face; the first one's goes as the turn starts.
  const right = (side: SpinSide): Layer[] => {
    const when = side === "first" ? "turning" : undefined;
    return [
      {
        part: "side",
        side,
        when,
        art: (
          <>
            <Tint color={tint} d="M94 -112L116 -142V108L94 138Z" />
            <Line way="away" d="M94 -112L116 -142M94 138L116 108" />
          </>
        ),
      },
      { part: "far", side, when, art: <Line d="M116 -142V108" /> },
      { part: "near", side, when, art: <Line d="M94 -112V138" /> },
    ];
  };
  return {
    ...FACTS_FIRST,
    layers: [
      ...right("first"),
      ...right("last"),
      {
        part: "top",
        side: "last",
        art: (
          <>
            <Tint color={tint} d="M-94 -112L-72 -142H116L94 -112Z" />
            <Line way="along" d="M-94 -112H94M-72 -142H116M-6 -124H30" />
            <Line way="away" d="M-94 -112L-72 -142M94 -112L116 -142M-14 -112L-6 -124M22 -112L30 -124" />
          </>
        ),
      },
      { part: "front", side: "first", when: "still", art: face(first) },
      { part: "front", side: "last", when: "turned", art: face(last) },
    ],
  };
}

/**
 * The words on the labels as a package prints them, so not from the catalogs: they are what a person finds on the
 * thing in their hand, English in every language. The pharmacy label's are made up.
 */
const PRINTED = {
  name: "Rosa Example",
  dose: "EXAMPLIN 10 MG",
  drugFacts: "Drug Facts",
  ingredient: "Active ingredient",
  uses: "Uses",
  warnings: "Warnings",
  supplementFacts: "Supplement Facts",
  serving: "Serving size",
  amount: "Amount per serving",
};

/** One of a label's own rows. */
function Row({ x = -66, y, children }: { x?: number; y: number; children: string }) {
  return (
    <text x={x} y={y} fontSize="15" fontWeight="600" letterSpacing="-0.25" fill="currentColor" stroke="none">
      {children}
    </text>
  );
}

/** The three medicines. `detailed`: with a label's first rows in words, for where they stand large enough to read. */
const medicines = (detailed: boolean): Record<MedicineKind, Drawing> => ({
  bottle: bottle(
    { tint: "#f08a1c", edge: "#ffb45c" },
    "M-60 -116V-108Q-92 -102 -92 -76V118Q-92 138 -72 138H72Q92 138 92 118V-76Q92 -102 60 -108V-116",
    <rect x="-74" y="-152" width="148" height="36" rx="7" />,
    "M-54 -143V-125M-36 -143V-125M-18 -143V-125M0 -143V-125M18 -143V-125M36 -143V-125M54 -143V-125",
    <Ink lines={[{ d: "M-60 -52H20M-60 -30H60M-60 -8H60M-60 14H36M-60 36H60M-60 58H8", soft: true }]} />,
    <>
      <Ink
        lines={[
          // "Rx".
          {
            d: "M-60 -14V-62H-42Q-26 -62 -26 -48T-42 -34H-60M-44 -34L-24 -14M-14 -38L6 -14M6 -38L-14 -14",
            width: 6,
          },
          { d: detailed ? "M-60 46H60M-60 62H14" : "M-60 12H60M-60 34H60M-60 56H14", soft: true },
        ]}
      />
      {detailed && (
        <>
          <Row x={-61} y={10}>
            {PRINTED.name}
          </Row>
          <Row x={-61} y={30}>
            {PRINTED.dose}
          </Row>
        </>
      )}
    </>,
    "last",
    LINES_FIRST,
  ),
  box: box(
    { tint: "#2f7fd6", edge: "#b9dbff" },
    <>
      <Heading y={-46} size={26}>
        {PRINTED.drugFacts}
      </Heading>
      {detailed ? (
        <>
          <Ink
            lines={[
              { d: "M-64 -33H64", width: 5 },
              { d: "M-64 3H64M-64 39H64", width: 2 },
              { d: "M-64 -6H44M-64 30H58M-64 67H30", soft: true },
            ]}
          />
          <Row y={-15}>{PRINTED.ingredient}</Row>
          <Row y={21}>{PRINTED.uses}</Row>
          <Row y={57}>{PRINTED.warnings}</Row>
        </>
      ) : (
        <Ink
          lines={[
            { d: "M-64 -33H64", width: 5 },
            { d: "M-64 8H64M-64 48H64", width: 3 },
            { d: "M-64 -20H-8M34 -20H64M-64 -6H40M-64 22H60M-64 36H30M-64 62H44", soft: true },
          ]}
        />
      )}
    </>,
    <FrontWords of="box" />,
  ),
  jar: bottle(
    { tint: "#2f9e62", edge: "#8fe0b2" },
    "M-70 -120V-114Q-100 -110 -100 -88V116Q-100 138 -78 138H78Q100 138 100 116V-88Q100 -110 70 -114V-120",
    <rect x="-84" y="-150" width="168" height="30" rx="6" />,
    "M-66 -142V-128M-44 -142V-128M-22 -142V-128M0 -142V-128M22 -142V-128M44 -142V-128M66 -142V-128",
    <>
      <Heading y={-48} size={19}>
        {PRINTED.supplementFacts}
      </Heading>
      {detailed ? (
        <>
          <Row y={-28}>{PRINTED.serving}</Row>
          <Ink
            lines={[
              { d: "M-62 -17H62M-62 58H62", width: 6 },
              { d: "M-64 11H64M-64 34H64", width: 1.5 },
              { d: "M-64 23H-4M44 23H64M-64 46H-20M44 46H64M-64 69H30", soft: true },
            ]}
          />
          <Row y={4}>{PRINTED.amount}</Row>
        </>
      ) : (
        <Ink
          lines={[
            { d: "M-62 -22H62M-62 46H62", width: 7 },
            { d: "M-64 4H64M-64 24H64", width: 1.5 },
            {
              d: "M-64 -36H6M-64 -6H-14M44 -6H64M-64 14H4M44 14H64M-64 34H-24M44 34H64M-64 62H30",
              soft: true,
            },
          ]}
        />
      )}
    </>,
    <FrontWords of="jar" />,
    "first",
    FACTS_FIRST,
  ),
});

/** The medicines as the help shows them, large (`MedicineTurn`). */
export const DETAILED = medicines(true);

/**
 * Each drawing in its own units: the outline is the square -84..84 both ways round 0,0, so a device's screen, or
 * a medicine's label, fills it and its body runs past.
 */
export const DRAWN: Record<ExampleKind, Drawing> = {
  cuff: device(
    "M-62 -104H62Q94 -104 94 -72V236H-94V-72Q-94 -104 -62 -104ZM-62 -76V76H62V-76Z",
    <>
      <path d="M-62 -104H62Q94 -104 94 -72V236M-94 236V-72Q-94 -104 -62 -104" />
      <circle cx="-46" cy="132" r="17" />
      <rect x="-8" y="121" width="34" height="22" rx="11" />
      <rect x="38" y="121" width="34" height="22" rx="11" />
    </>,
    <rect x="-62" y="-76" width="124" height="152" rx="9" />,
    "M-34 -62h18v34h-18zM-34 -45h18M-9 -62h18v34h-18zM-9 -45h18M16 -62h18v34h-18zM16 -45h18M-34 -14h18v34h-18zM-34 3h18M-9 -14h18v34h-18zM-9 3h18M16 -14h18v34h-18zM16 3h18M-9 36h14v26h-14zM-9 49h14M11 36h14v26h-14zM11 49h14",
  ),
  oximeter: device(
    "M-106 -86H68Q112 -86 112 -42V42Q112 86 68 86H-106Q-150 86 -150 42V-42Q-150 -86 -106 -86ZM-76 -54V54H76V-54Z",
    <>
      <rect x="-150" y="-86" width="262" height="172" rx="44" />
      <path d="M112 -40H260M112 40H260" />
      <circle cx="-116" cy="0" r="7" />
    </>,
    <rect x="-76" y="-54" width="152" height="108" rx="9" />,
    "M-58 -34h26v56h-26zM-58 -6h26M-22 -34h26v56h-26zM-22 -6h26M14 6h13v26h-13zM14 19h13M33 6h13v26h-13zM33 19h13M14 -10v-10M24 -10v-22M34 -10v-16M44 -10v-26M54 -10v-12",
    124,
  ),
  thermometer: device(
    "M260 -64H-108Q-150 -64 -150 -14H-260V14H-150Q-150 64 -108 64H260ZM-76 -34V34H76V-34Z",
    <>
      <path d="M-108 -64H260M-108 64H260M-108 -64Q-150 -64 -150 -14V14Q-150 64 -108 64M-150 -14H-260M-150 14H-260" />
      <circle cx="130" cy="0" r="24" />
    </>,
    <rect x="-76" y="-34" width="152" height="68" rx="9" />,
    "M-50 -20h22v40h-22zM-50 0h22M-18 -20h22v40h-22zM-18 0h22M14 -20h22v40h-22zM14 0h22M9 20v.1M50 -16h8",
    84,
  ),
  scale: device(
    "M-200 260V-96Q-200 -136 -160 -136H160Q200 -136 200 -96V260ZM-76 -31V31H76V-31Z",
    <path d="M-200 260V-96Q-200 -136 -160 -136H160Q200 -136 200 -96V260" />,
    <rect x="-76" y="-31" width="152" height="62" rx="9" />,
    "M-58 -18h20v36h-20zM-58 0h20M-29 -18h20v36h-20zM-29 0h20M0 -18h20v36h-20zM0 0h20M29 -18h20v36h-20zM29 0h20M24.5 18v.1M64 10h8",
    78,
  ),
  ...medicines(false),
  list: {
    ...WANTS_PHOTO,
    // Dotted corners where the outline will be once a list is seen: the sheet is drawn at the size it is held.
    layers: [
      {
        art: (
          <>
            <path
              opacity="0.75"
              strokeDasharray="3 5"
              d="M-129 -122V-128Q-129 -144 -113 -144H-107M129 -122V-128Q129 -144 113 -144H107M-129 154V160Q-129 176 -113 176H-107M129 154V160Q129 176 113 176H107"
            />
            <Pane>
              <rect x="-112" y="-126" width="224" height="284" rx="4" />
            </Pane>
            <Ink
              lines={[
                {
                  d: "M-90 -98H10M-90 -64H90M-90 -40H90M-90 -16H90M-90 8H90M-90 32H90M-90 56H90M-90 80H90M-90 104H40",
                  width: 2,
                },
              ]}
            />
          </>
        ),
      },
    ],
  },
};
