import type { Words } from "@caretook/data/i18n";
import type { PrepEntry, PrepPeriod, VisitPrepData, VisitWindow } from "./visitPrep";

import { ENGLISH, visitText, wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { clockText } from "@caretook/data/domain";
import { resolveUnits } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import { hasVisitPrep, visitPrepHeading, visitPrepSection } from "./visitPrep";
import type { PeriodSpan } from "@caretook/data/domain";

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");
const ZONE = "America/Los_Angeles";
const NOW = new Date("2026-11-19T18:00:00Z");
const WINDOW: VisitWindow = { from: "2026-10-20T17:00:00Z", to: NOW.toISOString(), lastVisit: null };
const BEFORE = "2026-10-01T16:00:00Z";
const DURING = "2026-11-02T20:00:00Z";

const data = (v: Partial<VisitPrepData> = {}): VisitPrepData => ({
  entries: [],
  medications: [],
  passes: [],
  periods: [],
  placeNames: new Map(),
  appointmentId: "appt",
  units: resolveUnits(null),
  timeZone: ZONE,
  now: NOW,
  ...v,
});

/** What a builder writes: in English unless told, the same when told, and in Spanish. */
const both = <T>(write: (words?: Words) => T) => {
  expect(write(ENGLISH)).toEqual(write());
  return [write(), write(SPANISH)];
};
/** The section's lines under its heading, in each language. */
const lines = (v: Partial<VisitPrepData>, window = WINDOW) =>
  both((words) =>
    visitPrepSection(data(v), window, {}, words)
      .slice(1)
      .map((l) => l.text),
  );
/** The one line under the one subheading, in each language. */
const line = (v: Partial<VisitPrepData>, window = WINDOW) => lines(v, window).map((texts) => texts[1]);

let n = 0;
const entry = (kind: string, occurredAt: string, v: Partial<PrepEntry> = {}): PrepEntry => ({
  id: `e${++n}`,
  kind,
  occurredAt,
  title: null,
  details: null,
  ...v,
});
const vital = (occurredAt: string, ...readings: object[]) =>
  entry("vital", occurredAt, { details: { readings } as PrepEntry["details"] });
const symptom = (occurredAt: string, name: string, severity: number | null = null) =>
  entry("symptom", occurredAt, { details: { name, severity } });
const times = <T>(count: number, make: () => T) => Array.from({ length: count }, make);

describe("the section's frame, in English and Spanish", () => {
  it("heads it with the dates, and the year of another year", () => {
    expect(both((w) => visitPrepHeading(WINDOW, data(), false, w))).toEqual([
      "Since your last visit · Oct 20 – Nov 19",
      "Desde tu última visita · 20 oct – 19 nov",
    ]);
    expect(both((w) => visitPrepHeading(WINDOW, data(), true, w))).toEqual([
      "Since your last visit · Oct 20 – Nov 19 (updated Nov 19)",
      "Desde tu última visita · 20 oct – 19 nov (actualizado el 19 nov)",
    ]);
    const lastYear = { ...WINDOW, from: "2025-12-01T17:00:00Z" };
    expect(both((w) => visitPrepHeading(lastYear, data(), false, w))).toEqual([
      "Since your last visit · Dec 1, 2025 – Nov 19",
      "Desde tu última visita · 1 dic 2025 – 19 nov",
    ]);
  });

  it("is recognized in either language, and only with its dates", () => {
    for (const words of [ENGLISH, SPANISH]) {
      for (const rerun of [true, false]) {
        const heading = visitPrepHeading(WINDOW, data(), rerun, words);
        expect(hasVisitPrep(`Notes\n${heading}\nmore`)).toBe(true);
        expect(hasVisitPrep(`Re: ${heading}`)).toBe(false);
        expect(hasVisitPrep(heading.split(" · ")[0]!)).toBe(false);
      }
    }
  });

  it("says when there's nothing", () => {
    expect(lines({})).toEqual([
      ["Nothing was logged in this time."],
      ["No se registró nada en este tiempo."],
    ]);
  });
});

describe("vitals, in English and Spanish", () => {
  const weight = (value: number) => ({ type: "weight", value });

  it("count no measured value, one and two", () => {
    const urine = (count: number) => ({
      entries: times(count, () => vital(DURING, { type: "urineOutput", value: null })),
    });
    expect(lines(urine(0))[0]).toEqual(["Nothing was logged in this time."]);
    expect(line(urine(1))).toEqual(["Urine output: 1 reading", "Orina: 1 lectura"]);
    expect(line(urine(2))).toEqual(["Urine output: 2 readings", "Orina: 2 lecturas"]);
  });

  it("read one, two and many, with no time before", () => {
    const rate = (...values: number[]) => ({
      entries: values.map((value) => vital(DURING, { type: "heartRate", value })),
    });
    expect(line(rate(70))).toEqual([
      "Heart rate: 1 reading, 70 bpm, average 70 bpm",
      "Frecuencia cardíaca: 1 lectura, 70 bpm, promedio 70 bpm",
    ]);
    expect(line(rate(70, 76))).toEqual([
      "Heart rate: 2 readings, 70–76 bpm, average 73 bpm",
      "Frecuencia cardíaca: 2 lecturas, 70–76 bpm, promedio 73 bpm",
    ]);
    expect(line(rate(...times(21, () => 80)))).toEqual([
      "Heart rate: 21 readings, 80 bpm, average 80 bpm",
      "Frecuencia cardíaca: 21 lecturas, 80 bpm, promedio 80 bpm",
    ]);
  });

  it("say up, down or about the same, for one and for two", () => {
    const against = (before: number, ...now: number[]) =>
      line({
        entries: [vital(BEFORE, weight(before)), ...now.map((value) => vital(DURING, weight(value)))],
        units: resolveUnits({ units: { weight: "kg" } }),
      });
    expect(against(60, 65)).toEqual([
      "Weight: 1 reading, 65 kg, average 65 kg, up from 60 kg",
      "Peso: 1 lectura, 65 kg, promedio 65 kg, subió desde 60 kg",
    ]);
    expect(against(60, 64, 66)).toEqual([
      "Weight: 2 readings, 64–66 kg, average 65 kg, up from 60 kg",
      "Peso: 2 lecturas, 64–66 kg, promedio 65 kg, subió desde 60 kg",
    ]);
    expect(against(60, 55.5)).toEqual([
      "Weight: 1 reading, 55.5 kg, average 55.5 kg, down from 60 kg",
      "Peso: 1 lectura, 55.5 kg, promedio 55.5 kg, bajó desde 60 kg",
    ]);
    expect(against(60, 54, 56)).toEqual([
      "Weight: 2 readings, 54–56 kg, average 55 kg, down from 60 kg",
      "Peso: 2 lecturas, 54–56 kg, promedio 55 kg, bajó desde 60 kg",
    ]);
    expect(against(60, 60.2)).toEqual([
      "Weight: 1 reading, 60.2 kg, average 60.2 kg, about the same as before (60 kg)",
      "Peso: 1 lectura, 60.2 kg, promedio 60.2 kg, casi igual que antes (60 kg)",
    ]);
    expect(against(60, 60, 60.4)[1]).toBe(
      "Peso: 2 lecturas, 60–60.4 kg, promedio 60.2 kg, casi igual que antes (60 kg)",
    );
  });

  it("write thousands and decimals as the language does", () => {
    const entries = [vital(DURING, { type: "urineOutput", value: 1250 })];
    const spain = { ...SPANISH, locale: "es-ES" };
    expect(line({ entries })[0]).toBe("Urine output: 1 reading, 1,250 mL, average 1,250 mL");
    const kg = resolveUnits({ units: { weight: "kg" } });
    const inSpain = visitPrepSection(
      data({ entries: [vital(DURING, weight(60.5))], units: kg }),
      WINDOW,
      {},
      spain,
    );
    expect(inSpain.at(-1)?.text).toBe("Peso: 1 lectura, 60,5 kg, promedio 60,5 kg");
  });

  it("read blood pressure as a pair", () => {
    const pressure = (systolic: number, diastolic: number) => ({
      type: "bloodPressure",
      systolic,
      diastolic,
    });
    const before = vital(BEFORE, pressure(122, 78));
    const now = [vital(DURING, pressure(132, 84)), vital(DURING, pressure(140, 84))];
    expect(line({ entries: [now[0]!] })).toEqual([
      "Blood pressure: 1 reading, 132 / 84 mmHg, average 132/84",
      "Presión arterial: 1 lectura, 132 / 84 mmHg, promedio 132/84",
    ]);
    expect(line({ entries: [before, ...now] })).toEqual([
      "Blood pressure: 2 readings, 132–140 / 84 mmHg, average 136/84, up from 122/78",
      "Presión arterial: 2 lecturas, 132–140 / 84 mmHg, promedio 136/84, subió desde 122/78",
    ]);
  });

  it("count bowel movements, with no type, one and several", () => {
    const bowel = (...types: (number | null)[]) =>
      line({ entries: types.map((bristol) => vital(DURING, { type: "bowelMovement", bristol })) });
    expect(bowel(null)).toEqual(["Bowel movement: once", "Evacuación intestinal: una vez"]);
    expect(bowel(null, null)).toEqual(["Bowel movement: 2 times", "Evacuación intestinal: 2 veces"]);
    expect(bowel(4)).toEqual(["Bowel movement: once, type 4", "Evacuación intestinal: una vez, tipo 4"]);
    expect(bowel(4, 4, 4)).toEqual([
      "Bowel movement: 3 times, type 4",
      "Evacuación intestinal: 3 veces, tipo 4",
    ]);
    expect(bowel(3, 5)).toEqual([
      "Bowel movement: 2 times, types 3–5",
      "Evacuación intestinal: 2 veces, tipos 3–5",
    ]);
  });
});

describe("lab results, in English and Spanish", () => {
  const sodium = (occurredAt: string, value: number) => ({
    entryId: occurredAt,
    occurredAt,
    timeZone: ZONE,
    allDay: false,
    result: { name: "Sodio", value, unit: "mmol/L", low: 135 },
  });

  it("read with and without the result before", () => {
    expect(lines({ labs: [sodium(DURING, 131.5)] })).toEqual([
      ["Lab results", "Sodio 131.5 mmol/L, Low (Nov 2)"],
      ["Resultados de laboratorio", "Sodio 131.5 mmol/L, Bajo (2 nov)"],
    ]);
    expect(line({ labs: [sodium(DURING, 138), sodium(BEFORE, 131)] })).toEqual([
      "Sodio 138 mmol/L (Nov 2). Before: 131 mmol/L, Low (Oct 1)",
      "Sodio 138 mmol/L (2 nov). Antes: 131 mmol/L, Bajo (1 oct)",
    ]);
  });
});

describe("symptoms, in English and Spanish", () => {
  const seen = (count: number, severity: number | null, known: boolean) =>
    line({
      entries: [
        ...(known ? [symptom(BEFORE, "Tos")] : []),
        ...times(count, () => symptom(DURING, "Tos", severity)),
      ],
    });

  it("count once, two and many, with the worst and what's new", () => {
    expect(seen(1, null, true)).toEqual(["Tos: once", "Tos: una vez"]);
    expect(seen(2, null, true)).toEqual(["Tos: 2 times", "Tos: 2 veces"]);
    expect(seen(1, 6, true)).toEqual(["Tos: once, worst 6/10", "Tos: una vez, intensidad máxima 6/10"]);
    expect(seen(12, 6, true)).toEqual(["Tos: 12 times, worst 6/10", "Tos: 12 veces, intensidad máxima 6/10"]);
    expect(seen(1, null, false)).toEqual(["Tos: once, new", "Tos: una vez, síntoma nuevo"]);
    expect(seen(2, null, false)).toEqual(["Tos: 2 times, new", "Tos: 2 veces, síntoma nuevo"]);
    expect(seen(1, 0, false)).toEqual([
      "Tos: once, worst 0/10, new",
      "Tos: una vez, intensidad máxima 0/10, síntoma nuevo",
    ]);
    expect(seen(2, 4, false)).toEqual([
      "Tos: 2 times, worst 4/10, new",
      "Tos: 2 veces, intensidad máxima 4/10, síntoma nuevo",
    ]);
  });

  it("keep a name as written, braces and all", () => {
    expect(line({ entries: [symptom(DURING, "{{count}} $t(nothing) <b>")] })).toEqual([
      "{{count}} $t(nothing) <b>: once, new",
      "{{count}} $t(nothing) <b>: una vez, síntoma nuevo",
    ]);
  });
});

describe("medications, in English and Spanish", () => {
  const medication = (v: Partial<VisitPrepData["medications"][number]> = {}) => ({
    id: "m-lis",
    name: "Lisinopril",
    strength: "10 mg",
    dose: null,
    status: "current" as const,
    schedule: { type: "asNeeded" as const },
    deletedAt: null,
    ...v,
  });
  const started = entry("medicationChange", DURING, {
    details: { medicationId: "m-lis", change: "started" },
  });

  it("name a change's medication: one listed, one gone, one removed", () => {
    const past = { status: "discontinued" as const };
    expect(lines({ entries: [started], medications: [medication(past)] })).toEqual([
      ["Medication changes", "Lisinopril 10 mg: Started (Nov 2)"],
      ["Cambios de medicamentos", "Lisinopril 10 mg: Se empezó (2 nov)"],
    ]);
    expect(line({ entries: [started] })).toEqual([
      "A medication: Started (Nov 2)",
      "Un medicamento: Se empezó (2 nov)",
    ]);
    expect(line({ entries: [started], medications: [medication({ ...past, deletedAt: DURING })] })).toEqual([
      "Removed medication changed (Nov 2)",
      "Cambió un medicamento eliminado (2 nov)",
    ]);
  });

  it("say a med time moved", () => {
    const details = {
      change: "passMoved" as const,
      passId: "pass-am",
      passName: "AM",
      beforeTime: "08:00",
      afterTime: "08:30",
      medicationIds: ["m-lis"],
    };
    expect(line({ entries: [entry("medicationChange", DURING, { details })] })).toEqual([
      "AM moved 8:00 → 8:30 (Nov 2)",
      `AM: pasó de ${clockText("08:00", SPANISH)} a ${clockText("08:30", SPANISH)} (2 nov)`,
    ]);
  });

  it("list the current ones", () => {
    expect(lines({ medications: [medication({ dose: "1 tab" })] })).toEqual([
      ["Current medications", "Lisinopril 10 mg · 1 tab · As needed"],
      ["Medicamentos actuales", "Lisinopril 10 mg · 1 tab · Según se necesite"],
    ]);
  });

  it("count the missed, skipped and refused: none, one, two and many", () => {
    // One slot a day, from Nov 1; the days not answered are missed.
    const missed = (statuses: ("given" | "skipped" | "refused" | null)[]) => {
      const day = (i: number) => `2026-11-${String(i + 1).padStart(2, "0")}`;
      const window = {
        ...WINDOW,
        from: "2026-11-01T08:00:00Z",
        to: `${day(statuses.length)}T08:00:00Z`,
      };
      const schedule = { type: "scheduled" as const, slots: [{ time: "09:00" }] };
      const doses = statuses.flatMap((status, i) =>
        status
          ? [
              {
                id: day(i),
                occurredAt: `${day(i)}T17:00:00.000Z`,
                details: { medicationId: "m-lis", status, scheduledFor: "09:00" },
              },
            ]
          : [],
      );
      return lines({ medications: [medication({ schedule })], doses }, window).map((texts) => texts.slice(2));
    };
    expect(missed(["given", "given"])).toEqual([[], []]);
    expect(missed([null, "given"])).toEqual([
      ["Doses not recorded", "Lisinopril 10 mg: 1 not recorded (of 2)"],
      ["Dosis sin registrar", "Lisinopril 10 mg: 1 sin registrar (de 2)"],
    ]);
    expect(missed([null, null, "skipped", "refused"]).map((texts) => texts[1])).toEqual([
      "Lisinopril 10 mg: 2 not recorded, 1 skipped, 1 refused (of 4)",
      "Lisinopril 10 mg: 2 sin registrar, 1 omitida, 1 rechazada (de 4)",
    ]);
    expect(missed([null, "skipped", "skipped", "refused", "refused"]).map((texts) => texts[1])).toEqual([
      "Lisinopril 10 mg: 1 not recorded, 2 skipped, 2 refused (of 5)",
      "Lisinopril 10 mg: 1 sin registrar, 2 omitidas, 2 rechazadas (de 5)",
    ]);
  });
});

describe("events and stays, in English and Spanish", () => {
  it("date an event, titled or not", () => {
    const entries = [entry("event", DURING, { title: "Fell" }), entry("event", DURING, { title: " " })];
    expect(lines({ entries })).toEqual([
      ["Events", "Nov 2: Fell", "Nov 2: Event"],
      ["Eventos", "2 nov: Fell", "2 nov: Evento"],
    ]);
  });

  it("date a stay, ended or not, by its type, its label and its place", () => {
    const stay = (
      type: string,
      label: string | null,
      endsAt: string | null,
      placeProviderId: string | null = null,
    ): PeriodSpan<PrepPeriod> => ({
      period: {
        id: `${type}-${label}`,
        type,
        label,
        placeProviderId,
        startedAt: DURING,
        createdAt: DURING,
        deletedAt: null,
      },
      startsAt: DURING,
      endsAt,
    });
    const periods = [
      stay("hospital", "Cardiac unit", "2026-11-05T20:00:00Z", "p-mercy"),
      stay("other", "Daughter's house", "2026-11-06T20:00:00Z"),
      stay("other", null, "2026-11-07T20:00:00Z"),
      stay("unheardOf", "A cabin", "2026-11-08T20:00:00Z"),
      stay("rehab", null, null),
    ];
    expect(lines({ periods, placeNames: new Map([["p-mercy", "Mercy"]]) })).toEqual([
      [
        "Hospital and other stays",
        "Hospital · Cardiac unit · Mercy: Nov 2 – Nov 5",
        "Daughter's house: Nov 2 – Nov 6",
        "Other: Nov 2 – Nov 7",
        "A cabin: Nov 2 – Nov 8",
        "Rehab: Nov 2 – now",
      ],
      [
        "Hospital y otras estancias",
        "Hospital · Cardiac unit · Mercy: 2 nov – 5 nov",
        "Daughter's house: 2 nov – 6 nov",
        "Otro: 2 nov – 7 nov",
        "A cabin: 2 nov – 8 nov",
        "Rehabilitación: desde el 2 nov",
      ],
    ]);
  });

  it("counts a million the Spanish way", () => {
    const t = SPANISH.of(visitText);
    expect(t("symptom.seen", { name: "Tos", count: 1_000_000 })).toBe("Tos: 1000000 de veces");
  });
});
