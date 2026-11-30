import type { TodoTicked } from "./todoUndo";

import { todoRepeatText } from "@caretook/data/domain";
import { ENGLISH, wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import { deleteTagMessage, recordCount } from "~/components/tags/DeleteTagDialog";
import { moreTagsText } from "~/components/tags/TagChips";
import { deletedLabel } from "~/components/todos/TodoMenu";
import { entryLinkOptions, linkedEntryName, openTodosMark } from "./entryTodoDisplay";
import { todoUndoLabel } from "./todoUndo";

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");

/** English (the same with and without words) and Spanish. */
const both = <T>(write: (words?: typeof ENGLISH) => T): [T, T] => {
  expect(write(ENGLISH)).toEqual(write());
  return [write(), write(SPANISH)];
};

const MANY = 1_000_000;

describe("todos, counted, in English and Spanish", () => {
  it("names a tick's Undo: none, one, two and many", () => {
    const label = (count: number) => {
      const ticks = new Array<TodoTicked>(count).fill({ todoId: "t", title: "Call Sam & Co" });
      return both((w) => todoUndoLabel(ticks, w));
    };
    expect(label(0)).toEqual(["Done: 0 to-dos", "Hechas: 0 tareas"]);
    expect(label(1)).toEqual(["Done: Call Sam & Co", "Hecha: Call Sam & Co"]);
    expect(label(2)).toEqual(["Done: 2 to-dos", "Hechas: 2 tareas"]);
    expect(label(MANY)).toEqual(["Done: 1000000 to-dos", "Hechas: 1000000 de tareas"]);
  });

  it("marks an entry's open todos: none, one, two and many", () => {
    const mark = (count?: number) => both((w) => openTodosMark(count, w));
    expect(mark()).toEqual([null, null]);
    expect(mark(0)).toEqual([null, null]);
    expect(mark(1)).toEqual(["1 todo", "1 tarea"]);
    expect(mark(2)).toEqual(["2 todos", "2 tareas"]);
    expect(mark(MANY)).toEqual(["1000000 todos", "1000000 de tareas"]);
  });

  it("says what a delete took: no, one, two and many subtasks", () => {
    const label = (subtasks: number) => both((w) => deletedLabel("Pack <the> bag", subtasks, w));
    expect(label(0)).toEqual(["Deleted: Pack <the> bag", "Se eliminó: Pack <the> bag"]);
    expect(label(1)).toEqual([
      "Deleted: Pack <the> bag and 1 subtask",
      "Se eliminó: Pack <the> bag y 1 subtarea",
    ]);
    expect(label(2)).toEqual([
      "Deleted: Pack <the> bag and 2 subtasks",
      "Se eliminó: Pack <the> bag y 2 subtareas",
    ]);
    expect(label(MANY)).toEqual([
      "Deleted: Pack <the> bag and 1000000 subtasks",
      "Se eliminó: Pack <the> bag y 1000000 de subtareas",
    ]);
  });

  it("says how a todo repeats, or nothing", () => {
    const repeat = (repeatRule: string | null, dueTime: string | null = null) =>
      both((w) => todoRepeatText({ dueTime, repeatRule, repeatStartsOn: "2026-11-16" }, w));
    expect(repeat(null)).toEqual([null, null]);
    expect(repeat("FREQ=DAILY;INTERVAL=1")).toEqual(["Every day", "Todos los días"]);
    expect(repeat("FREQ=DAILY;INTERVAL=2", "19:00")).toEqual(["Every 2 days at 19:00", "Cada 2 días, 19:00"]);
    expect(repeat("FREQ=MONTHLY;INTERVAL=6;BYMONTHDAY=-1")).toEqual([
      "Every 6 months on the last day",
      "Cada 6 meses, el último día",
    ]);
  });
});

describe("an entry linked to a todo, in English and Spanish", () => {
  it("is named by its title or text, else its kind", () => {
    const name = (kind: string, title: string | null, text: string | null) =>
      both((w) => linkedEntryName({ kind, title }, text, w));
    expect(name("event", "Eye exam", null)).toEqual(["Eye exam", "Eye exam"]);
    expect(name("note", null, "Called back\nFriday")).toEqual(["Called back", "Called back"]);
    expect(name("note", " ", "")).toEqual(["Note", "Nota"]);
    expect(name("event", null, null)).toEqual(["Event", "Evento"]);
  });

  it("is a choice with its kind and day: none, one and several", () => {
    const now = new Date("2027-06-09T19:00:00Z");
    const choices = (...entries: [kind: string, occurredAt: string][]) =>
      both((w) =>
        entryLinkOptions(
          entries.map(([kind, occurredAt], i) => ({
            id: String(i),
            kind,
            title: null,
            occurredAt,
            text: null,
          })),
          "",
          now,
          { timeZone: "America/Los_Angeles" },
          undefined,
          w,
        ).map((o) => [o.label, o.description]),
      );
    expect(choices()).toEqual([[], []]);
    expect(choices(["note", "2027-06-09T17:00:00Z"])).toEqual([
      [["Note", "Note · Today"]],
      [["Nota", "Nota · Hoy"]],
    ]);
    expect(
      choices(
        ["event", "2027-06-10T17:00:00Z"],
        ["note", "2027-06-08T17:00:00Z"],
        ["note", "2027-06-01T17:00:00Z"],
      ),
    ).toEqual([
      [
        ["Event", "Event · Tomorrow"],
        ["Note", "Note · Yesterday"],
        ["Note", "Note · Tuesday, Jun 1"],
      ],
      [
        ["Evento", "Evento · Mañana"],
        ["Nota", "Nota · Ayer"],
        ["Nota", "Nota · martes, 1 jun"],
      ],
    ]);
  });
});

describe("tags, counted, in English and Spanish", () => {
  it("counts the chips not shown", () => {
    const more = (n: number) => both((w) => moreTagsText(n, w));
    expect(more(0)).toEqual(["0 more tags", "0 etiquetas más"]);
    expect(more(1)).toEqual(["1 more tag", "1 etiqueta más"]);
    expect(more(2)).toEqual(["2 more tags", "2 etiquetas más"]);
    expect(more(MANY)).toEqual(["1000000 more tags", "1000000 de etiquetas más"]);
  });

  it("counts a tag's records", () => {
    const records = (n: number) => both((w) => recordCount(n, w));
    expect(records(0)).toEqual(["no records", "ningún elemento"]);
    expect(records(1)).toEqual(["1 record", "1 elemento"]);
    expect(records(2)).toEqual(["2 records", "2 elementos"]);
    expect(records(MANY)).toEqual(["1000000 records", "1000000 de elementos"]);
  });

  it("says what deleting a tag does, in a sentence of its own for each count", () => {
    const message = (n: number) => both((w) => deleteTagMessage(n, w));
    const english = (records: string) =>
      `It comes off ${records}, for everyone in the group. The records stay.`;
    const stay = "para todas las personas del grupo. Los elementos se conservan.";
    expect(message(0)).toEqual([
      english("no records"),
      "No está en ningún elemento. Se elimina para todas las personas del grupo.",
    ]);
    expect(message(1)).toEqual([
      english("1 record"),
      "Se quita de 1 elemento, para todas las personas del grupo. El elemento se conserva.",
    ]);
    expect(message(2)).toEqual([english("2 records"), `Se quita de 2 elementos, ${stay}`]);
    expect(message(MANY)).toEqual([english("1000000 records"), `Se quita de 1000000 de elementos, ${stay}`]);
  });
});
