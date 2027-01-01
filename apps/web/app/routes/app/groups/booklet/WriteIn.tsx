// The booklet's write-in parts, shared by every page meant to be marked by
// hand: the marks line under the header, the squares and the boxes. Each
// carries a `data-` hook, so tests (and anything reading a photographed
// sheet back) find the same marks on every page.

import type { CSSProperties, ReactNode } from "react";
import type { SheetRect } from "~/lib/booklet/sheetMap";

import { bookletLogs } from "@caretook/data/i18n";
import { NEW_TODOS } from "~/lib/booklet/newTodos";
import { sheetType } from "~/components/print/sheetType";
import { useText } from "~/lib/i18n/useText";

type DataAttributes = { [key: `data-${string}`]: string };

/**
 * A sheet's table, which can be wider than a phone: on screen it scrolls
 * sideways in its own box rather than the whole page; printed, it's the
 * paper's width as before. Every booklet table sits in one.
 */
export function SheetTable({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto print:overflow-visible">{children}</div>;
}

/** How a page is marked, printed under its header. */
export function MarksLine({ marks }: { marks: string }) {
  return (
    <p className={`text-sm ${sheetType.small}`} data-booklet-marks="">
      {marks}
    </p>
  );
}

// The sheets to fill in with squares and boxes (Timeline, the to-do list) are drawn in the units of the Timeline
// sheet's map (`lib/booklet/sheetMap.ts`), so that one property, `--sheet-unit`, sizes all of it: places, boxes, type.

/**
 * The sheet against the map's own size, so that it prints whole with the marks in its corners: marks and all it is
 * 260 by 196.5 mm in the map, and the least room inside the margins is Letter's 254 mm across and A4's 184.6 mm down.
 */
export const SHEET_SCALE = 0.935;
/** A unit as printed: 2112 to eleven inches, at the scale. */
export const SHEET_UNIT = { "--sheet-unit": `${0.5 * SHEET_SCALE}px` } as CSSProperties;
/** `units` as a length. */
export const inUnits = (units: number) => `calc(var(--sheet-unit) * ${units})`;
/** `points` of type in units (192 to an inch): as large on paper as it says, whatever the sheet's scale. */
export const typeUnits = (points: number) => Math.round((points * 192 * 1000) / 72 / SHEET_SCALE) / 1000;
/** `typeUnits` as a length. `scaled`: it shrinks with the sheet, for words that would touch what is beside them. */
export const typeInUnits = (points: number, scaled = false) =>
  inUnits(typeUnits(scaled ? points * SHEET_SCALE : points));

/** Where the sheet's writing starts, from the paper's corner: its places on the page are from here. */
export const SHEET_MARGIN = 96;
/** Between its margins. */
export const SHEET_WIDTH = 1920;

type Place = Omit<SheetRect, "height"> & { height?: number };
/** Where something stands, in units. */
export const place = ({ x, y, width, height }: Place) => ({
  left: inUnits(x),
  top: inUnits(y),
  width: inUnits(width),
  ...(height === undefined ? {} : { height: inUnits(height) }),
});

const LINE_HEIGHT = 1.15;
/** From a line's top to the foot of its letters, of its size. */
const TO_BASELINE = 0.93;

/**
 * Words on one line from `x`, in the room they have: `hint` follows in small, `needed` in bold. `y` is the top of a
 * line that shrinks with the sheet; type at its full size grows up from the same foot. `cut`: what is longer than
 * its room ends in an ellipsis.
 */
export function SheetLabel({
  x,
  y,
  width,
  size = 6.5,
  bold = true,
  ink = false,
  scaled = false,
  cut = false,
  align = "",
  hint,
  needed,
  children,
}: {
  x: number;
  y: number;
  width: number;
  size?: number;
  bold?: boolean;
  /** In black, not grey. */
  ink?: boolean;
  scaled?: boolean;
  cut?: boolean;
  align?: "" | "text-center" | "text-right";
  hint?: string;
  needed?: string;
  children: ReactNode;
}) {
  const up = scaled ? 0 : typeUnits(size) * (1 - SHEET_SCALE) * TO_BASELINE;
  return (
    <span
      className={`absolute whitespace-nowrap ${cut ? "overflow-hidden text-ellipsis" : ""} ${bold ? "font-semibold" : ""} ${ink ? "" : "text-base-content/75"} ${align}`}
      style={{
        ...place({ x, y: y - up, width }),
        fontSize: typeInUnits(size, scaled),
        lineHeight: LINE_HEIGHT,
      }}
      data-sheet-label=""
    >
      {children}
      {hint ? (
        <span className="font-normal" style={{ fontSize: typeInUnits(6, scaled) }}>
          {" "}
          {hint}
        </span>
      ) : null}
      {needed ? <span className="text-base-content"> · {needed}</span> : null}
    </span>
  );
}

/** A square's side. */
export const SQUARE = 30.22;

/** An empty square to fill in. */
export function FillSquare({ style, ...data }: DataAttributes & { style?: CSSProperties }) {
  return (
    <span
      className="border-base-content/55 bg-base-100 box-border inline-block shrink-0 border align-middle print:bg-white"
      style={{ width: inUnits(SQUARE), height: inUnits(SQUARE), ...style }}
      aria-hidden="true"
      {...data}
    />
  );
}

/** An empty box for one written digit, or for words: as large as `style` says. */
export function WriteBox({ style, ...data }: DataAttributes & { style?: CSSProperties }) {
  return (
    <span
      className="border-base-content/45 bg-base-100 box-border block border print:bg-white"
      style={style}
      aria-hidden="true"
      {...data}
    />
  );
}

/**
 * Boxes for new to-dos, numbered, each with its Due beside it. `height`: the Timeline sheet's, headed once, its boxes
 * as high as its map has them; else each line has its own headings, over taller boxes.
 */
export function NewTodoBoxes({ height }: { height?: number }) {
  const t = useText(bookletLogs);
  const small = height !== undefined;
  const size = small ? { box: height, head: 20.9 } : { box: 79.37, head: 17.4 };
  const head = (
    <>
      <span />
      <span className="font-semibold">{t("newTodos.todo")}</span>
      <span>
        <span className="font-semibold">{t("newTodos.due")}</span>{" "}
        <span style={{ fontSize: typeInUnits(6) }}>{t("newTodos.dueHint")}</span>
      </span>
    </>
  );
  return (
    <div
      className="text-base-content/75 grid whitespace-nowrap"
      style={{
        gridTemplateColumns: small ? `${inUnits(45.35)} 573fr 257fr` : `${inUnits(45.35)} 1436fr 416fr`,
        fontSize: typeInUnits(6.5),
      }}
      data-booklet-new-todos=""
    >
      {Array.from({ length: NEW_TODOS }, (_, n) => (
        <div
          key={n}
          className="col-span-3 grid grid-cols-subgrid"
          style={{ marginTop: n ? inUnits(9.07) : 0 }}
          data-booklet-new-todo=""
        >
          {n === 0 || !small ? (
            <div
              className="col-span-3 grid grid-cols-subgrid"
              style={{ height: inUnits(size.head), lineHeight: inUnits(size.head - 4) }}
            >
              {head}
            </div>
          ) : null}
          <span className="self-center" style={{ fontSize: typeInUnits(small ? 7 : 8) }}>
            {n + 1}
          </span>
          <WriteBox
            style={{ height: inUnits(size.box), marginRight: inUnits(small ? 15.1 : 22.7) }}
            data-new-todo-box="todo"
          />
          <WriteBox style={{ height: inUnits(size.box) }} data-new-todo-box="due" />
        </div>
      ))}
    </div>
  );
}

/** Whose initials the squares stand for, and that anyone else leaves them empty. */
export function PeopleLegend({
  label,
  people,
}: {
  label: string;
  people: readonly { id: string; name: string; initials: string }[];
}) {
  const t = useText(bookletLogs);
  return (
    <p
      className="flex flex-wrap"
      style={{ columnGap: inUnits(37.8), fontSize: typeInUnits(8.5), lineHeight: 1.15 }}
      data-sheet-legend=""
    >
      <span className="font-semibold">{label}</span>
      {people.map((person) => (
        <span key={person.id} data-sheet-person={person.id}>
          {person.initials} {person.name}
        </span>
      ))}
      <span>{t("sheet.someoneElse")}</span>
    </p>
  );
}
