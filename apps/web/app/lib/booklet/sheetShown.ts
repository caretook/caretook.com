import type { PrintedTimeline, PrintedTodos, UnitChoices, VitalType } from "@caretook/data/schema";
import type { ShownSet } from "./sheetChoice";
import type { SheetSide } from "./sheetMap";
import type { SheetPerson } from "./sheetPeople";
import type { SheetSymptom } from "./sheetSymptoms";
import type { TodoSheet } from "./todoSheets";

import { VITALS } from "@caretook/data/schema";
import { NEW_TODOS } from "./newTodos";
import { sheetSetOf } from "./sheetChoice";
import { CHOSEN_SHEET_VERSION, SHEET_MAP_VERSION, sheetSide } from "./sheetMap";
import { TODO_SHEET_VERSION } from "./todoSheets";

// What a printed Timeline or to-do sheet shows, as its record keeps it: made from the same values the page draws, so
// that a filled sheet can be read by its record alone. Pure.

/** A page's record before it has a code. */
export type SheetShown =
  | { kind: "timeline"; layoutVersion: number; shown: PrintedTimeline }
  | { kind: "todos"; layoutVersion: number; shown: PrintedTodos };

const initialsOf = (people: readonly SheetPerson[]) =>
  people.map(({ id, initials }) => ({ userId: id, initials }));

type Part = PrintedTimeline["sides"][number]["checkIns"][number]["parts"][number];

/** A side's check-ins, each with its strips, as the map has them. */
const sideShown = ({ side, rows, band }: SheetSide) => {
  const checkIns = new Map<string, Part[]>();
  for (const { block, row } of rows)
    if (row !== "handoff") checkIns.set(block, [...(checkIns.get(block) ?? []), row]);
  return {
    side,
    checkIns: [...checkIns.values()].map((parts) => ({ parts })),
    handoff: band !== null,
    newTodos: band ? NEW_TODOS : 0,
  };
};

/** The unit a vital is printed in; null where it has only one. */
const unitOf = (type: VitalType, units: UnitChoices) => {
  const measure = VITALS[type].fields.map(({ unit }) => unit).find((unit) => typeof unit === "string");
  return measure ? units[measure] : null;
};

/** The front and the back of a printed Timeline sheet: where everything on it is, by its record alone. */
export const timelineSides = ({ layoutVersion, shown }: TimelineLayout): readonly [SheetSide, SheetSide] => {
  const set = layoutVersion === CHOSEN_SHEET_VERSION ? sheetSetOf(shown) : undefined;
  return [sheetSide("front", set), sheetSide("back", set)];
};
type TimelineLayout = {
  layoutVersion: number;
  shown: Pick<PrintedTimeline, "symptoms" | "vitals">;
};

export const timelineShown = ({
  locale,
  people,
  set,
  pain,
  units,
}: {
  locale: string;
  people: readonly SheetPerson[];
  set: ShownSet;
  /** The strip from 0 to 10, where the sheet has it. */
  pain: SheetSymptom;
  units: UnitChoices;
}): Extract<SheetShown, { kind: "timeline" }> => {
  const layoutVersion = set.standard ? SHEET_MAP_VERSION : CHOSEN_SHEET_VERSION;
  const symptoms: PrintedTimeline["symptoms"] = [
    ...set.symptoms.map(({ typeId, name }) => ({ typeId, name, box: "square" as const })),
    ...(set.pain ? [{ ...pain, box: "scale" as const }] : []),
  ];
  const vitals = set.vitals.map((type) => ({ type, unit: unitOf(type, units) }));
  return {
    kind: "timeline",
    layoutVersion,
    shown: {
      locale,
      people: initialsOf(people),
      symptoms,
      vitals,
      sides: timelineSides({ layoutVersion, shown: { symptoms, vitals } }).map(sideShown),
    },
  };
};

export const todosShown = ({
  locale,
  people,
  sheets,
}: {
  locale: string;
  people: readonly SheetPerson[];
  sheets: readonly TodoSheet[];
}): SheetShown => ({
  kind: "todos",
  layoutVersion: TODO_SHEET_VERSION,
  shown: {
    locale,
    people: initialsOf(people),
    sheets: sheets.map(({ rows, newTodosTop }) => ({
      rows: rows.map(({ id, top, height }) => ({ todoId: id, top, height })),
      newTodosTop,
    })),
  },
});
