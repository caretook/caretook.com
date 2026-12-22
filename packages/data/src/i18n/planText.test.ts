import { describe, expect, it } from "vitest";
import { clockText } from "../domain/core/clockText";
import { parseRule, WEEKDAYS } from "../domain/appointments/repeatRule";
import { repeatPattern, repeatText, weekdayName } from "../domain/appointments/repeatText";
import * as todos from "../domain/todos/todoDisplay";
import { serverText } from "./server";
import { ENGLISH, wordsOf } from "./words";

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");
/** A stored time as Spanish readers get it ("6:00 a. m."). */
const es = (time: string) => clockText(time, SPANISH);
const ZONE = "America/Los_Angeles";
/** Wednesday, Nov 18, 2026 at 12:00 in Los Angeles. */
const NOW = new Date("2026-11-18T20:00:00Z");

const both = (write: (words?: typeof ENGLISH) => string | null) => {
  expect(write(ENGLISH)).toBe(write());
  return [write(), write(SPANISH)];
};

describe("a repeat, in English and Spanish", () => {
  const text = (rule: string, kind: "event" | "note" = "event") =>
    both((w) => repeatText({ rule, startTime: "06:00", startsOn: "2026-11-18", kind }, w));

  it("every day, week and month, or several", () => {
    expect(text("FREQ=DAILY")).toEqual(["Every day at 6:00", `Todos los días, ${es("06:00")}`]);
    expect(text("FREQ=DAILY;INTERVAL=3")).toEqual(["Every 3 days at 6:00", `Cada 3 días, ${es("06:00")}`]);
    expect(text("FREQ=WEEKLY;BYDAY=MO,WE")).toEqual([
      "Every Mon, Wed at 6:00",
      `Cada lun, mié, ${es("06:00")}`,
    ]);
    expect(text("FREQ=WEEKLY;INTERVAL=2;BYDAY=TU")).toEqual([
      "Every 2 weeks on Tue at 6:00",
      `Cada 2 semanas: mar, ${es("06:00")}`,
    ]);
    expect(text("FREQ=MONTHLY;BYDAY=2TU")).toEqual([
      "Monthly on the 2nd Tuesday at 6:00",
      `Cada mes, el segundo martes, ${es("06:00")}`,
    ]);
    expect(text("FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=-1")).toEqual([
      "Every 2 months on the last day at 6:00",
      `Cada 2 meses, el último día, ${es("06:00")}`,
    ]);
    expect(text("FREQ=MONTHLY;BYMONTHDAY=21")).toEqual([
      "Monthly on the 21st at 6:00",
      `Cada mes, el día 21, ${es("06:00")}`,
    ]);
  });

  it("ends after one or several, or on a day", () => {
    expect(text("FREQ=DAILY;COUNT=1")[1]).toBe(`Todos los días, ${es("06:00")} · 1 visita`);
    expect(text("FREQ=DAILY;COUNT=2")[1]).toBe(`Todos los días, ${es("06:00")} · 2 visitas`);
    expect(text("FREQ=DAILY;COUNT=1", "note")).toEqual([
      "Every day at 6:00 · 1 time",
      `Todos los días, ${es("06:00")} · 1 vez`,
    ]);
    expect(text("FREQ=DAILY;UNTIL=20270131")).toEqual([
      "Every day at 6:00 · until 31 Jan",
      `Todos los días, ${es("06:00")} · hasta el 31 ene`,
    ]);
    expect(text("FREQ=DAILY;UNTIL=20280131")[1]).toBe(
      `Todos los días, ${es("06:00")} · hasta el 31 ene 2028`,
    );
  });

  it("without a pattern it can read, or a time", () => {
    expect(text("FREQ=YEARLY")).toEqual(["Repeats", "Se repite"]);
    const parsed = parseRule("FREQ=MONTHLY;BYDAY=-1FR");
    expect(parsed.ok && both((w) => repeatPattern(parsed.rule, w))).toEqual([
      "Monthly on the last Friday",
      "Cada mes, el último viernes",
    ]);
  });

  it("names each weekday", () => {
    expect(WEEKDAYS.map((day) => weekdayName(day, "long", SPANISH))).toEqual([
      "lunes",
      "martes",
      "miércoles",
      "jueves",
      "viernes",
      "sábado",
      "domingo",
    ]);
  });
});

describe("a todo, in English and Spanish", () => {
  const due = (dueOn: string | null, dueTime: string | null = null) =>
    both((w) => todos.dueText({ dueOn, dueTime, doneAt: null }, NOW, ZONE, w));

  it("due: no day, today, tomorrow, a weekday, a date", () => {
    expect(due(null)).toEqual(["No due date", "Sin fecha de vencimiento"]);
    expect(due("2026-11-18", "17:00")).toEqual(["Due today 17:00", `Vence hoy, ${es("17:00")}`]);
    expect(due("2026-11-19")).toEqual(["Due tomorrow", "Vence mañana"]);
    expect(due("2026-11-20")).toEqual(["Due Fri", "Vence vie"]);
    expect(due("2026-12-28")).toEqual(["Due Dec 28", "Vence 28 dic"]);
  });

  it("overdue: today, by one day, by two", () => {
    expect(due("2026-11-18", "09:00")).toEqual(["Overdue · since 09:00", `Vencida · desde: ${es("09:00")}`]);
    expect(due("2026-11-17")).toEqual(["Overdue · 1 day", "Vencida · 1 día"]);
    expect(due("2026-11-16")).toEqual(["Overdue · 2 days", "Vencida · 2 días"]);
  });

  it("done, unassigned and removed", () => {
    const done = { doneAt: NOW.toISOString(), doneBy: null };
    expect(both((w) => todos.doneText(done, (id) => id, NOW, ZONE, undefined, w))).toEqual([
      "Done by someone · today",
      "Hecha por alguien · hoy",
    ]);
    expect(
      todos.assigneeLabel(
        { assigneeId: null, assigneeName: null, contactId: null, contact: null },
        (id) => id,
        SPANISH,
      ).label,
    ).toBe("Sin asignar");
    expect(both((w) => todos.linkLabel("Dr. Lee", true, w))).toEqual([
      "Dr. Lee (removed)",
      "Dr. Lee (se eliminó)",
    ]);
  });

  it("repeats on one day, two and three", () => {
    const line = (days: string, end = "") =>
      both((w) =>
        todos.todoRepeatLine(
          { repeatRule: `FREQ=WEEKLY;BYDAY=${days}${end}`, repeatStartsOn: "2026-11-18" },
          w,
        ),
      );
    expect(line("MO")).toEqual(["Repeats weekly on Monday", "Se repite cada lunes"]);
    expect(line("MO,TH")).toEqual(["Repeats weekly on Monday and Thursday", "Se repite cada lunes y jueves"]);
    expect(line("MO,WE,FR", ";COUNT=10")).toEqual([
      "Repeats weekly on Monday, Wednesday and Friday · 10 times",
      "Se repite cada lunes, miércoles y viernes · 10 veces",
    ]);
  });
});
