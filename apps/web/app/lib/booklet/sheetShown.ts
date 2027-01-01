import type { PrintedTimeline, PrintedTodos, UnitChoices } from "@caretook/data/schema";
import type { SheetPerson } from "./sheetPeople";
import type { SheetSymptom } from "./sheetSymptoms";
import type { TodoSheet } from "./todoSheets";

import { NEW_TODOS } from "./newTodos";
import { SHEET_MAP_VERSION, sheetSide } from "./sheetMap";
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
const sideShown = (side: "front" | "back") => {
  const checkIns = new Map<string, Part[]>();
  for (const { block, row } of sheetSide(side).rows)
    if (row !== "handoff") checkIns.set(block, [...(checkIns.get(block) ?? []), row]);
  return {
    side,
    checkIns: [...checkIns.values()].map((parts) => ({ parts })),
    handoff: side === "front",
    newTodos: side === "front" ? NEW_TODOS : 0,
  };
};

export const timelineShown = ({
  locale,
  people,
  symptoms,
  pain,
  temperature,
}: {
  locale: string;
  people: readonly SheetPerson[];
  symptoms: readonly SheetSymptom[];
  /** The strip from 0 to 10. */
  pain: SheetSymptom;
  temperature: UnitChoices["temperature"];
}): SheetShown => ({
  kind: "timeline",
  layoutVersion: SHEET_MAP_VERSION,
  shown: {
    locale,
    people: initialsOf(people),
    symptoms: [
      ...symptoms.map(({ typeId, name }) => ({ typeId, name, box: "square" as const })),
      { ...pain, box: "scale" },
    ],
    vitals: [
      { type: "bloodPressure", unit: null },
      { type: "temperature", unit: temperature },
      { type: "spo2", unit: null },
      { type: "sleep", unit: null },
    ],
    sides: [sideShown("front"), sideShown("back")],
  },
});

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
