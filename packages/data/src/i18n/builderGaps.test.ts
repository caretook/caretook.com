import type { ScheduleSlot } from "../db/schema/medications/medication";

import { describe, expect, it } from "vitest";
import * as m from "../db/schema/medications/medicationDisplay";
import { completedText, dayHeading } from "../domain/todos/todoDisplay";
import { clockText } from "../domain/core/clockText";
import { serverText } from "./server";
import { ENGLISH, wordsOf } from "./words";

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");
const ZONE = "America/Los_Angeles";
/** A stored time as the Spanish words write it. */
const es = (time: string) => clockText(time, SPANISH);
/** What a builder writes: in English unless told, the same when told, and in Spanish. */
const both = (write: (words?: typeof ENGLISH) => string | null) => {
  expect(write(ENGLISH)).toBe(write());
  return [write(), write(SPANISH)];
};

/** A dose given on Nov 18, 2026, at an hour in UTC (16 is 8:00 in Los Angeles). */
const dose = (hour: number, minute = "05") =>
  ({ occurredAt: `2026-11-18T${hour}:${minute}:00Z` }) as NonNullable<Slot["dose"]>;
type Slot = Parameters<typeof m.extraDoseText>[0];

describe("doses, in English and Spanish", () => {
  it("warn of a dose already given, and of one past the most a day", () => {
    const warning = (w: Parameters<typeof m.doseWarningText>[0]) =>
      both((words) => m.doseWarningText(w, ZONE, words));
    expect(warning({ type: "alreadyGiven", time: "08:00", givenAt: "2026-11-18T16:05:00Z" })).toEqual([
      "The 8:00 dose was already given at 8:05.",
      `Esta dosis (${es("08:00")}) ya se dio (${es("08:05")}).`,
    ]);
    expect(warning({ type: "overMax", count: 1, max: 1 })).toEqual([
      "1 of 1 already given in the last 24 hours, the maximum.",
      "Dosis dadas en las últimas 24 horas: 1 de 1, el máximo.",
    ]);
    expect(warning({ type: "overMax", count: 5, max: 4 })).toEqual([
      "5 of 4 already given in the last 24 hours, the maximum.",
      "Dosis dadas en las últimas 24 horas: 5 de 4, el máximo.",
    ]);
    expect(warning({ type: "overMax", count: 4, max: 4, around: true })).toEqual([
      "4 of 4 already given in the 24 hours around then, the maximum.",
      "Dosis dadas en las 24 horas en torno a ese momento: 4 de 4, el máximo.",
    ]);
  });

  it("tell a slot given once, twice and three times", () => {
    const extra = (slot: Slot) => both((w) => m.extraDoseText(slot, ZONE, w));
    const given = (...doses: Slot["extra"]) => extra({ state: "given", dose: dose(16), extra: doses });
    expect(given()).toEqual([null, null]);
    expect(extra({ state: "skipped", dose: dose(16), extra: [dose(17)] })).toEqual([null, null]);
    expect(given(dose(16, "00"))).toEqual([
      "Given twice: 8:00 and 8:05",
      `Se dio dos veces: ${es("08:00")} y ${es("08:05")}`,
    ]);
    expect(given(dose(18), dose(17))).toEqual([
      "Given 3 times: 8:05, 9:05 and 10:05",
      `Se dio 3 veces: ${es("08:05")}, ${es("09:05")} y ${es("10:05")}`,
    ]);
  });

  it("label a due slot and an overdue one", () => {
    const label = (state: "due" | "overdue", strength: string | null) =>
      both((w) => m.dueSlotLabel({ time: "08:00", state, medication: { name: "Metformin", strength } }, w));
    expect(label("due", "500 mg")).toEqual([
      "Metformin 500 mg · 8:00 dose",
      `Metformin 500 mg · dosis (${es("08:00")})`,
    ]);
    expect(label("overdue", null)).toEqual([
      "Metformin · 8:00 dose, overdue",
      `Metformin · dosis (${es("08:00")}), atrasada`,
    ]);
  });

  it("read each state of a slot", () => {
    const state = (state: Slot["state"], given: Slot["dose"] = null) =>
      both((w) => m.slotStateText({ state, dose: given }, ZONE, w));
    expect(state("upcoming")).toEqual(["Later", "Más tarde"]);
    expect(state("due")).toEqual(["Due", "Pendiente"]);
    expect(state("overdue")).toEqual(["Overdue", "Atrasada"]);
    expect(state("missed")).toEqual(["Not recorded", "No registrada"]);
    expect(state("given", dose(16))).toEqual(["Given 8:05", `Dada (${es("08:05")})`]);
    expect(state("given")).toEqual(["Given", "Dada"]);
    expect(state("skipped")).toEqual(["Skipped", "Omitida"]);
    expect(state("refused")).toEqual(["Refused", "Rechazada"]);
  });

  it("name the slot a dose answers, if any", () => {
    const slot = (scheduledFor?: string) => both((w) => m.doseSlotText({ scheduledFor }, w));
    expect(slot()).toEqual([null, null]);
    expect(slot("08:00")).toEqual(["8:00 dose", `Dosis (${es("08:00")})`]);
  });
});

const PASS = { id: "00000000-0000-4000-8000-000000000001", name: "Comfort", time: "08:00", sortOrder: 0 };
const PASSES = [{ ...PASS, timing: null }];

describe("medications and their changes, in English and Spanish", () => {
  it("sum up a medication: form, dose and schedule, or only some", () => {
    const line = (
      form: Parameters<typeof m.medicationSummaryLine>[0]["form"],
      amount: string | null,
      ...slots: ScheduleSlot[]
    ) =>
      both((w) =>
        m.medicationSummaryLine({ form, dose: amount, schedule: { type: "scheduled", slots } }, PASSES, w),
      );
    expect(line("tablet", "500 mg", { time: "08:00" }, { time: "20:00" })).toEqual([
      "Tablet · 500 mg · 8:00 and 20:00",
      `Tableta · 500 mg · ${es("08:00")} y ${es("20:00")}`,
    ]);
    expect(line(null, " ", { time: "20:00" })).toEqual(["20:00", es("20:00")]);
    expect(line("patch", null)).toEqual(["Patch · Every day", "Parche · Todos los días"]);
    expect(
      line(null, "500 mg", { passId: PASS.id, amount: "250 mg" }, { time: "20:00", amount: "500 mg" }),
    ).toEqual(["500 mg · Comfort (250 mg) and 20:00", `500 mg · Comfort (250 mg) y ${es("20:00")}`]);
  });

  it("sum up one given at an interval, alone or in a med time", () => {
    const line = (passId?: string) =>
      both((w) =>
        m.medicationSummaryLine(
          {
            form: "liquid",
            dose: "5 mL",
            schedule: { type: "interval", everyMinutes: 240, from: "given", amount: "10 mL", passId },
          } as Parameters<typeof m.medicationSummaryLine>[0],
          [{ ...PASS, timing: { everyMinutes: 240, from: "given" } }] as never,
          w,
        ),
      );
    expect(line()).toEqual([
      "Liquid · 5 mL · Every 4 hours, from when given (10 mL)",
      "Líquido · 5 mL · Cada 4 horas, desde que se dio (10 mL)",
    ]);
    expect(line(PASS.id)).toEqual([
      "Liquid · 5 mL · Comfort, every 4 hours, from when given (10 mL)",
      "Líquido · 5 mL · Comfort, cada 4 horas, desde que se dio (10 mL)",
    ]);
  });

  it("move a med time, change its timing, or only its next dose", () => {
    const every = (hours: number) => ({ everyMinutes: hours * 60, from: "given" as const });
    const moved = (over: object) =>
      both((w) =>
        m.passMovedText(
          { passName: "Comfort", beforeTime: "08:00", afterTime: "08:30", ...over } as Parameters<
            typeof m.passMovedText
          >[0],
          w,
        ),
      );
    expect(moved({})).toEqual([
      "Comfort moved 8:00 → 8:30",
      `Comfort: pasó de ${es("08:00")} a ${es("08:30")}`,
    ]);
    expect(moved({ beforeTiming: null, afterTiming: every(4) })).toEqual([
      "Comfort: from 8:00 to every 4 hours, from when given",
      `Comfort: antes, ${es("08:00")}; ahora, cada 4 horas, desde que se dio`,
    ]);
    expect(moved({ beforeTiming: every(1), afterTiming: null })).toEqual([
      "Comfort: from every hour, from when given to 8:30",
      `Comfort: antes, cada hora, desde que se dio; ahora, ${es("08:30")}`,
    ]);
    expect(moved({ beforeTiming: every(4), afterTiming: every(4) })).toEqual([
      "Comfort: next dose time changed",
      "Comfort: cambió la hora de la próxima dosis",
    ]);
  });

  it("add a slot with an amount, and change one", () => {
    const parts = (before: ScheduleSlot[], after: ScheduleSlot[]) =>
      both(
        (w) =>
          m
            .scheduleChangeParts(
              { type: "scheduled", slots: before },
              { type: "scheduled", slots: after },
              PASSES,
              w,
            )
            ?.join("; ") ?? null,
      );
    expect(
      parts(
        [{ time: "08:00" }],
        [
          { time: "08:00", amount: "5 mg" },
          { passId: PASS.id, amount: "2 mg" },
        ],
      ),
    ).toEqual([
      "added to Comfort (2 mg); 8:00 amount usual dose → 5 mg",
      `se agregó a Comfort (2 mg); cantidad de ${es("08:00")}: dosis habitual → 5 mg`,
    ]);
  });

  it("leave what a person wrote as it is, inside one sentence or two", () => {
    const passes = [{ ...PASS, name: "{{amount}} $t(change.none) & <b>", timing: null }];
    const slots: ScheduleSlot[] = [{ passId: PASS.id, amount: "{{schedule}}" }];
    expect(both((w) => m.scheduleText({ type: "scheduled", slots }, passes, null, w))).toEqual(
      Array(2).fill("{{amount}} $t(change.none) & <b> ({{schedule}})"),
    );
  });
});

describe("todos, in English and Spanish", () => {
  it("head tomorrow, and a later day in this year or the next", () => {
    const heading = (day: string) => both((w) => dayHeading(day, "2026-11-18", w));
    expect(heading("2026-11-19")).toEqual(["Tomorrow", "Mañana"]);
    expect(heading("2026-11-20")).toEqual(["Friday, Nov 20", "viernes, 20 nov"]);
    expect(heading("2027-01-02")).toEqual(["Saturday, Jan 2", "sábado, 2 ene"]);
  });

  it("say which todo was ticked, whatever its title", () => {
    expect(both((w) => completedText("Call the pharmacy", w))).toEqual([
      "Done: Call the pharmacy",
      "Hecha: Call the pharmacy",
    ]);
    expect(both((w) => completedText("{{title}} & more", w))).toEqual([
      "Done: {{title}} & more",
      "Hecha: {{title}} & more",
    ]);
  });
});
