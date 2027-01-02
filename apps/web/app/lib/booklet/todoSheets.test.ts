import type { TodoSheetRowIn } from "./todoSheets";

import { formatDate } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import {
  linesOf,
  NEW_TODOS_HEIGHT,
  TODO_COLUMNS,
  TODO_FOOT,
  TODO_HEAD,
  TODO_PAD,
  TODO_ROW,
  TODO_TOP,
  TODO_TYPE,
  todoSheets,
} from "./todoSheets";

/** Points of type in units, as the sheet prints them. */
const typeUnits = (points: number) => (points * 192) / 72 / 0.935;
const row = (n: number, over: Partial<TodoSheetRowIn> = {}): TodoSheetRowIn => ({
  id: String(n),
  title: `Example task ${n}`,
  due: "Jun 9, 2027",
  assignee: "",
  depth: 0,
  ...over,
});
const rows = (count: number, over?: Partial<TodoSheetRowIn>) =>
  Array.from({ length: count }, (_, n) => row(n, over));
const sheetsOf = (list: readonly TodoSheetRowIn[]) => todoSheets(list, typeUnits);

const LONG = "Ask about the walker, the ramp for the porch and the rails by the stairs "
  .repeat(3)
  .slice(0, 200);

describe("todoSheets", () => {
  it("an empty list is one sheet, its boxes at the top", () => {
    expect(sheetsOf([])).toEqual([{ rows: [], newTodosTop: TODO_TOP }]);
  });

  it.each([1, 9, 10, 14, 15, 40, 200])(
    "%i to-dos: each once, in order, one under another, none past the foot, the boxes on the last sheet alone",
    (count) => {
      const list = rows(count).map((one, n) =>
        n % 7 === 3 ? { ...one, title: LONG, assignee: "Sam" } : one,
      );
      const sheets = sheetsOf(list);
      expect(sheets.flatMap((sheet) => sheet.rows.map(({ id }) => id))).toEqual(list.map(({ id }) => id));
      for (const sheet of sheets) {
        let top = TODO_TOP + TODO_HEAD;
        for (const one of sheet.rows) {
          expect(one.top).toBeCloseTo(top, 1);
          expect(one.height).toBeGreaterThanOrEqual(TODO_ROW);
          top = one.top + one.height;
        }
        expect(top).toBeLessThanOrEqual(TODO_FOOT);
      }
      expect(sheets.slice(0, -1).every(({ newTodosTop }) => newTodosTop === null)).toBe(true);
      const last = sheets.at(-1)!;
      const under = last.rows.at(-1);
      expect(last.newTodosTop).toBeCloseTo(under ? under.top + under.height : TODO_TOP, 1);
      expect(last.newTodosTop! + NEW_TODOS_HEIGHT).toBeLessThanOrEqual(TODO_FOOT);
    },
  );

  it("a title of 200 letters makes its row higher, and a subtask's more so the deeper it stands", () => {
    const heightAt = (depth: number) => sheetsOf([row(1, { title: LONG, depth })])[0]!.rows[0]!.height;
    expect(heightAt(0)).toBeGreaterThan(TODO_ROW);
    expect(heightAt(12)).toBeGreaterThan(heightAt(0));
    // However deep, and however wide its letters, one row is less than a sheet.
    const [sheet] = sheetsOf([row(1, { title: "W".repeat(200), depth: 90 })]);
    expect(sheet!.rows[0]!.top + sheet!.rows[0]!.height).toBeLessThan(TODO_FOOT);
  });

  it("who it's for follows the title on its line, and goes under it only when it doesn't fit there", () => {
    const below = (title: string) => sheetsOf([row(1, { title, assignee: "Ana Alder" })])[0]!.rows[0]!.below;
    expect(below("Book the eye exam")).toBe(false);
    expect(below("w".repeat(40))).toBe(true);
  });
});

describe("linesOf", () => {
  it("has an overdue date on one line of its column, in English and Spanish", () => {
    const lines = (text: string) => linesOf(text, TODO_COLUMNS.due - 2 * TODO_PAD, typeUnits(TODO_TYPE.due));
    for (const [locale, late] of [
      ["en", "Overdue"],
      ["es", "Vencida"],
    ] as const)
      for (let month = 0; month < 12; month += 1)
        expect(
          lines(`${late} · ${formatDate(`2027-${String(month + 1).padStart(2, "0")}-20`, locale)}`),
        ).toBe(1);
  });

  it("keeps words whole, and breaks one longer than a line over as many as it needs", () => {
    expect(linesOf("", 100, 10)).toBe(1);
    expect(linesOf("aaaa aaaa aaaa", 60, 10)).toBe(2);
    expect(linesOf("a".repeat(40), 62, 10)).toBe(4);
  });
});
