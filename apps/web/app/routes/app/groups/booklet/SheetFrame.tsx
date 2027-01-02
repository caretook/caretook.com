import type { ReactNode } from "react";
import type { SheetPerson } from "~/lib/booklet/sheetPeople";
import type { SheetCorner, SheetRect, SheetSideName } from "~/lib/booklet/sheetMap";

import { sheetSide } from "~/lib/booklet/sheetMap";
import { useGroup } from "~/lib/app-shell/group";
import { useSheetOwner } from "./BookletPageHeader";
import {
  inUnits,
  PeopleLegend,
  place,
  SHEET_MARGIN,
  SHEET_UNIT,
  SheetLabel,
  typeInUnits,
  typeUnits,
} from "./WriteIn";

// One printed sheet made to be photographed once it is filled in, the Timeline's or the to-do list's: a mark in each
// corner, one of them solid, and the print's code twice, each at its place in the sheet's map. What is inside stands
// from the map's margin, in its units.

/** A print's code, and what draws one (`lib/booklet/sheetQr.ts`, loaded by whoever makes the code). */
export type SheetCode = { code: string; qr: (text: string) => string };

/** An open mark's arm. */
const ARM = 9.07;
/** A code's parts a side, the empty ones round it among them. */
const QR_ROOM = 29;
const TURN: Record<SheetCorner, number> = { topLeft: 0, topRight: 90, bottomRight: 180, bottomLeft: 270 };

/** The words over a code, in points; the code beside it in letters. */
const WORDS = 8;
const LETTERS = 9.5;
/** Between a code and its letters, and from the code's outer edge to the letters' line. */
const BESIDE = 15.1;
const INSET = 37.8;
const LETTERS_WIDTH = 190;

const fromMargin = ({ x, y, ...size }: SheetRect) =>
  place({ x: x - SHEET_MARGIN, y: y - SHEET_MARGIN, ...size });

/** `7KQ4-M2XP`: a code as a person reads it. */
const inLetters = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

export function SheetFrame({
  side = "front",
  suffix = "",
  words,
  code,
  children,
  ...data
}: {
  [key: `data-${string}`]: string | undefined;
  side?: SheetSideName;
  /** What follows the code in this sheet's two scan codes: `-B` on a back, `-2` on a list's second sheet. */
  suffix?: string;
  /** Over each code: "Sheet · front". */
  words: string;
  /** Null: no marks and no codes, and nothing else moves. */
  code: SheetCode | null;
  children: ReactNode;
}) {
  const { codes, marks, width, height } = sheetSide(side);
  // The sheet with its marks starts at the top left one's outer corner.
  const { x: left, y: top } = marks.find(({ corner }) => corner === "topLeft")!.rect;
  const text = code ? `${code.code}${suffix}` : "";
  const path = code?.qr(text);
  const wordsHeight = typeUnits(WORDS);
  const lettersHeight = typeUnits(LETTERS);
  return (
    <section
      className="relative [page:sheet] print:mx-auto print:break-inside-avoid"
      style={{ ...SHEET_UNIT, width: inUnits(width - 2 * left), height: inUnits(height - 2 * top) }}
      data-sheet-frame=""
      {...data}
    >
      <div
        className="absolute"
        style={{ left: inUnits(SHEET_MARGIN - left), top: inUnits(SHEET_MARGIN - top) }}
      >
        {children}
        {code ? (
          <>
            {marks.map(({ corner, rect, solid }) => (
              <svg
                key={corner}
                className="absolute block"
                style={fromMargin(rect)}
                viewBox={`0 0 ${rect.width} ${rect.height}`}
                aria-hidden="true"
                data-sheet-mark={corner}
                data-solid={solid ? "" : undefined}
              >
                <path
                  d={
                    solid
                      ? `M0 0H${rect.width}V${rect.height}H0z`
                      : `M0 0H${rect.width}V${ARM}H${ARM}V${rect.height}H0z`
                  }
                  transform={`rotate(${TURN[corner]} ${rect.width / 2} ${rect.height / 2})`}
                  fill="#000"
                />
              </svg>
            ))}
            {codes.map((rect, i) => {
              const upper = i === 0;
              // The upper code's letters stand left of it, near its top; the lower one's right of it, near its foot.
              const lettersTop = upper
                ? rect.y + INSET + 24.9 - wordsHeight - 7.6
                : rect.y + rect.height - INSET - lettersHeight - wordsHeight - 7.6;
              return (
                <div key={upper ? "upper" : "lower"}>
                  <svg
                    className="absolute block"
                    style={fromMargin(rect)}
                    viewBox={`-4 -4 ${QR_ROOM} ${QR_ROOM}`}
                    shapeRendering="crispEdges"
                    aria-hidden="true"
                    data-sheet-code={text}
                  >
                    <path d={path} fill="#000" />
                  </svg>
                  <div
                    className={`absolute whitespace-nowrap ${upper ? "text-right" : ""}`}
                    style={{
                      ...place({
                        x:
                          (upper ? rect.x - BESIDE - LETTERS_WIDTH : rect.x + rect.width + BESIDE) -
                          SHEET_MARGIN,
                        y: lettersTop - SHEET_MARGIN,
                        width: LETTERS_WIDTH,
                      }),
                      lineHeight: 1,
                    }}
                    data-sheet-code-text=""
                  >
                    <span
                      className="text-base-content/75 block"
                      style={{ fontSize: inUnits(wordsHeight), marginBottom: inUnits(7.6) }}
                    >
                      {words}
                    </span>
                    <span
                      className="block font-mono font-semibold tracking-[0.12em]"
                      style={{ fontSize: inUnits(lettersHeight) }}
                    >
                      {inLetters(code.code)}
                    </span>
                  </div>
                </div>
              );
            })}
          </>
        ) : null}
      </div>
    </section>
  );
}

/** As far right as the head's words go: clear of the code in letters. */
const HEAD_WIDTH = 1530;
const HEAD_LEFT = 37.8;

/** A sheet's head: the page's name, whose it is, and how it is filled in, each `guide` on a line of its own. */
export function SheetHead({
  title,
  headingId,
  after,
  guide,
  now,
}: {
  title: string;
  /** On the page's first sheet, whose heading names the page. */
  headingId?: string;
  after?: ReactNode;
  guide: readonly ReactNode[];
  now: Date;
}) {
  const group = useGroup();
  const { name, printed } = useSheetOwner(now);
  const Title = headingId ? "h2" : "h3";
  return (
    <>
      <header data-booklet-header="">
        <Title
          id={headingId}
          className="absolute font-semibold whitespace-nowrap"
          style={{
            ...place({ x: HEAD_LEFT, y: -4.5, width: HEAD_WIDTH }),
            fontSize: typeInUnits(14),
            lineHeight: 1.15,
          }}
        >
          <span data-booklet-field="title">{title}</span>
          {after}
        </Title>
        <SheetLabel x={HEAD_LEFT} y={47.1} width={HEAD_WIDTH - 30} size={8.5} bold={false} ink cut>
          <span className="font-semibold" data-booklet-field="recipient">
            {name}
          </span>
          {" · "}
          <span data-booklet-field="group">{group.name}</span>
          {" · "}
          <span data-booklet-field="printed">{printed}</span>
        </SheetLabel>
      </header>
      <div data-booklet-marks="">
        {guide.map((line, i) => (
          <SheetLabel key={i} x={HEAD_LEFT} y={82.2 + i * 27.7} width={HEAD_WIDTH} size={8} bold={false} ink>
            {line}
          </SheetLabel>
        ))}
      </div>
    </>
  );
}

/** Beside the lower code: whose initials the squares stand for, and a line in small. */
export function SheetFoot({
  label,
  people,
  children,
}: {
  label: string;
  people: readonly SheetPerson[];
  children?: ReactNode;
}) {
  return (
    <div
      className="absolute flex flex-col justify-center"
      style={{ ...place({ x: 368, y: 1288.84, width: 1540, height: 151.16 }), rowGap: inUnits(11.3) }}
    >
      <PeopleLegend label={label} people={people} />
      {children ? (
        <p className="text-base-content/75" style={{ fontSize: typeInUnits(7), lineHeight: 1.15 }}>
          {children}
        </p>
      ) : null}
    </div>
  );
}
