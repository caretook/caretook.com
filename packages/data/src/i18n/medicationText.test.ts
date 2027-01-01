import { describe, expect, it } from "vitest";
import * as m from "../db/schema/medications/medicationDisplay";
import { intervalText } from "../db/schema/medications/intervalText";
import { passLabel } from "../db/schema/medications/medicationPass";
import { clockText } from "../domain/core/clockText";
import { serverText } from "./server";
import { medicationForm } from "./en/labels/medications";
import { labelWords } from "./labelWords";
import { ENGLISH, listWords, wordsOf } from "./words";

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");
const ZONE = "America/Los_Angeles";
/** A stored time as the Spanish words write it. */
const es = (time: string) => clockText(time, SPANISH);
/** What a builder writes: in English unless told, the same when told, and in Spanish. */
const both = (write: (words?: typeof ENGLISH) => string | null | undefined) => {
  expect(write(ENGLISH)).toBe(write());
  return [write(), write(SPANISH)];
};

describe("the words a builder writes in", () => {
  it("list none, one, two and three", () => {
    expect(both((w) => listWords([], w))).toEqual(["", ""]);
    expect(both((w) => listWords(["Ann"], w))).toEqual(["Ann", "Ann"]);
    expect(both((w) => listWords(["Ann", "Inés"], w))).toEqual(["Ann and Inés", "Ann e Inés"]);
    expect(both((w) => listWords(["a", "b", "c"], w))).toEqual(["a, b and c", "a, b y c"]);
  });

  it("label a fixed value", () => {
    expect(both((w) => labelWords({ medicationForm }, "tablet", w))).toEqual(["Tablet", "Tableta"]);
  });

  it("keep what a person wrote, braces and all", () => {
    expect(m.passLoggedLabel({ name: "{{x}} $t(pass.nothing)", slots: [] }, SPANISH)).toBe(
      "{{x}} $t(pass.nothing): registrado",
    );
  });
});

describe("medications, in English and Spanish", () => {
  it("count none, one and two", () => {
    expect([0, 1, 2].map((n) => both((w) => m.medicationCountText(n, w)))).toEqual([
      ["0 medications", "0 medicamentos"],
      ["1 medication", "1 medicamento"],
      ["2 medications", "2 medicamentos"],
    ]);
    expect([0, 1, 2].map((n) => both((w) => m.asNeededCountText({ count: n, max: null }, w)))).toEqual([
      ["None in the last 24 hours", "Ninguna en las últimas 24 horas"],
      ["1 in the last 24 hours", "1 en las últimas 24 horas"],
      ["2 in the last 24 hours", "2 en las últimas 24 horas"],
    ]);
    const log = (given: number, refused: number) =>
      both((w) => m.passLogText("AM", { given, skipped: 0, refused }, w));
    expect(log(0, 0)).toEqual(["AM: nothing logged", "AM: nada registrado"]);
    expect(log(1, 2)).toEqual(["AM: 1 given, 2 refused", "AM: 1 dada, 2 rechazadas"]);
    expect(both((w) => m.passLogText(null, { given: 2, skipped: 1, refused: 0 }, w))).toEqual([
      "Medications: 2 given, 1 skipped",
      "Medicamentos: 2 dadas, 1 omitida",
    ]);
  });

  it("read an interval of one hour and of several, from either time", () => {
    const text = (hours: number, from: "due" | "given") =>
      both((w) => intervalText({ everyMinutes: hours * 60, from }, w));
    expect(text(1, "due")).toEqual(["every hour, from the due time", "cada hora, desde la hora prevista"]);
    expect(text(2, "given")).toEqual(["every 2 hours, from when given", "cada 2 horas, desde que se dio"]);
  });

  it("read a schedule with no time, one and two", () => {
    const schedule = (...times: string[]) =>
      both((w) => m.scheduleText({ type: "scheduled", slots: times.map((time) => ({ time })) }, [], null, w));
    expect(schedule()).toEqual(["Every day", "Todos los días"]);
    expect(schedule("08:00")).toEqual(["8:00", es("08:00")]);
    expect(schedule("08:00", "20:00")).toEqual(["8:00 and 20:00", `${es("08:00")} y ${es("20:00")}`]);
    expect(both((w) => m.scheduleText({ type: "asNeeded", maxPerDay: 4 }, [], null, w))).toEqual([
      "As needed, up to 4 in 24 hours",
      "Según se necesite, hasta 4 en 24 horas",
    ]);
    expect(both((w) => passLabel({ name: " " }, w))).toEqual(["Removed med time", "Ronda eliminada"]);
    expect(both((w) => m.scheduleZoneNote("America/New_York", ZONE, w))).toEqual([
      "Times are in New York time",
      "Las horas son las de New York",
    ]);
  });

  it("read why a medication stopped", () => {
    const stopped = { status: "discontinued", stoppedOn: "2026-11-02", stopReason: "sideEffects" } as const;
    expect(m.stoppedText(stopped, "en-US")).toBe("Discontinued Nov 2, 2026 · Side effects");
    expect(m.stoppedText(stopped, undefined, SPANISH)).toBe("Suspendido el 2 nov 2026 · Efectos secundarios");
    expect(
      both((w) => m.stoppedText({ ...stopped, stoppedOn: null, stopReason: null }, undefined, w)),
    ).toEqual(["Discontinued, date unknown", "Suspendido, fecha desconocida"]);
  });

  it("read a change", () => {
    const details = { medicationId: "m", medicationName: "Metformin" };
    const change = (over: object) => both((w) => m.changeText({ ...details, ...over } as never, [], w));
    expect(change({ change: "started" })).toEqual(["Started", "Se empezó"]);
    expect(
      change({
        change: "changed",
        fields: ["dose", "form"],
        before: { dose: null, form: "tablet" },
        after: { dose: "10 mg", form: "capsule" },
      }),
    ).toEqual([
      "Changed dose none → 10 mg, form tablet → capsule",
      "Se cambió dosis nada → 10 mg, forma tableta → cápsula",
    ]);
    expect(change({ change: "stopped", stopStatus: "discontinued", stopReason: "ineffective" })).toEqual([
      "Discontinued: not working",
      "Suspendido: no hace efecto",
    ]);
    const slots = (...times: string[]) => ({
      schedule: { type: "scheduled", slots: times.map((time) => ({ time })) },
    });
    expect(
      change({
        change: "changed",
        fields: ["schedule"],
        before: slots("08:00"),
        after: slots("09:00", "21:00"),
      }),
    ).toEqual([
      "Added 9:00 and 21:00; removed 8:00",
      `Se agregó ${es("09:00")} y ${es("21:00")}; se quitó ${es("08:00")}`,
    ]);
  });

  it("read a dose, and warn of one too many", () => {
    expect(both((w) => m.doseText({ status: "given", amount: "1 tablet" }, w))).toEqual([
      "Given 1 tablet",
      "Se dio 1 tablet",
    ]);
    expect(both((w) => m.doseText({ status: "refused", amount: null }, w))).toEqual(["Refused", "Rechazada"]);
    const at = (hour: number) => `2026-11-19T${hour}:00:00Z`;
    const over = (count: number) =>
      both((w) =>
        m.overMaxText({ count, max: 1, extra: [1], givenAt: [16, 18, 20].slice(0, count).map(at) }, ZONE, w),
      );
    expect(over(1)).toEqual([
      "Given once in the last 24 hours (most 1): 8:00",
      `Se dio una vez en las últimas 24 horas (máximo 1): ${es("08:00")}`,
    ]);
    expect(over(2)).toEqual([
      "Given twice in the last 24 hours (most 1): 8:00 and 10:00",
      `Se dio dos veces en las últimas 24 horas (máximo 1): ${es("08:00")} y ${es("10:00")}`,
    ]);
    expect(over(3)[1]).toBe(
      `Se dio 3 veces en las últimas 24 horas (máximo 1): ${es("08:00")}, ${es("10:00")} y ${es("12:00")}`,
    );
  });

  it("read yesterday's missed doses: none, one and two", () => {
    const slot = (name: string, time: string) => ({ medication: { name }, time });
    expect(both((w) => m.missedText([], w))).toEqual([null, null]);
    expect(both((w) => m.missedText([slot("Metformin", "20:00")], w))).toEqual([
      "Not recorded yesterday: Metformin at 20:00",
      `Sin registrar ayer: Metformin (${es("20:00")})`,
    ]);
    expect(both((w) => m.missedText([slot("Metformin", "20:00"), slot("Insulin", "21:00")], w))[1]).toBe(
      `Sin registrar ayer: Metformin (${es("20:00")}) e Insulin (${es("21:00")})`,
    );
  });

  it("read a med time: its state, its one tap, who logged it", () => {
    const pass = { name: "Evening", slots: [{ medication: { name: "A" } }], open: [1], time: "20:00" };
    expect(both((w) => m.passStateText({ state: "overdue", partly: true, open: [1] }, w))).toEqual([
      "Overdue · 1 left",
      "Atrasada · queda 1",
    ]);
    expect(both((w) => m.givePassText(pass, w))).toEqual([
      "Give evening meds (1)",
      "Dar los medicamentos de Evening (1)",
    ]);
    expect(both((w) => m.givenAllLabel(pass, w))).toEqual([
      "Given all: Evening, 20:00",
      `Todo dado: Evening, ${es("20:00")}`,
    ]);
    const logged = (...ids: string[]) =>
      both((w) =>
        m.passLoggedText({ ...pass, open: [], loggedBy: ids.map((userId) => ({ userId })) }, (id) => id, w),
      );
    expect(logged()).toEqual([null, null]);
    expect(logged("Ann")).toEqual(["Ann logged 1 of 1", "Ann: 1 de 1 registradas"]);
    expect(logged("Ann", "you")[0]).toBe("Ann and you logged 1 of 1");
  });
});
