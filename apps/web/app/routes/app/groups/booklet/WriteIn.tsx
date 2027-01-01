// The booklet's write-in parts, shared by every page meant to be marked by
// hand: the marks line under the header, the squares and the boxes. Each
// carries a `data-` hook, so tests (and anything reading a photographed
// sheet back) find the same marks on every page.

import type { CSSProperties, ReactNode } from "react";

import { bookletLogs } from "@caretook/data/i18n";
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

/** A unit at the sheet's own size: 2112 to eleven inches. */
export const SHEET_UNIT = { "--sheet-unit": "0.5px" } as CSSProperties;
/** `units` as a length. */
export const inUnits = (units: number) => `calc(var(--sheet-unit) * ${units})`;
/** `points` of type as a length in units: 192 to an inch. */
export const typeInUnits = (points: number) => inUnits(Math.round((points * 192 * 1000) / 72) / 1000);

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

/** How many new to-dos a sheet has boxes for. */
export const NEW_TODOS = 3;

/**
 * Boxes for new to-dos, numbered, each with its Due beside it. `small`: the Timeline sheet's, headed once; else each
 * line has its own headings, over taller boxes.
 */
export function NewTodoBoxes({ small = false }: { small?: boolean }) {
  const t = useText(bookletLogs);
  const size = small ? { box: 60.47, head: 20.9, gap: 9.07 } : { box: 79.37, head: 20.9, gap: 9.07 };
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
          style={{ marginTop: n ? inUnits(size.gap) : 0 }}
          data-booklet-new-todo=""
        >
          {n === 0 || !small ? (
            <div
              className="col-span-3 grid grid-cols-subgrid items-start"
              style={{ height: inUnits(size.head), lineHeight: 1.15 }}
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
