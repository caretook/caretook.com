import type { AssistantAction, PreviewContext, UnitChoices, VitalReading } from "../db/schema";

import { describe, expect, it } from "vitest";
import {
  actionPreview,
  formatReading,
  readingParts,
  UNIT_LABEL,
  VITALS,
  vitalNumber,
  whenText,
  withUnit,
} from "../db/schema";
import { serverText } from "./server";
import { ENGLISH, wordsOf } from "./words";

const inSpanish = (locale?: string) => wordsOf(serverText("es", { throwOnMissing: true }), "es", locale);
const SPANISH = inSpanish("es-419");
/** Written with a decimal comma. */
const SPAIN = inSpanish("es-ES");
const US: UnitChoices = { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "fl oz", energy: "kcal" };
const METRIC: UnitChoices = {
  temperature: "c",
  weight: "kg",
  glucose: "mmol/L",
  volume: "mL",
  energy: "kcal",
};
const ZONE = "America/Los_Angeles";
/** Thursday, Nov 19, 2026 at 8:00 in Los Angeles. */
const NOW = new Date("2026-11-19T16:00:00Z");
const at = NOW.toISOString();

const both = <T>(write: (words?: typeof ENGLISH) => T) => {
  expect(write(ENGLISH)).toEqual(write());
  return [write(), write(SPANISH)];
};

describe("a reading, in English and Spanish", () => {
  const cases: [VitalReading, UnitChoices, string, string][] = [
    [{ type: "bloodPressure", systolic: 128, diastolic: 82 }, US, "BP 128/82 mmHg", "PA 128/82 mmHg"],
    [{ type: "heartRate", value: 71 }, US, "HR 71 bpm", "FC 71 bpm"],
    [{ type: "temperature", value: 37 }, US, "Temp 98.6 °F", "Temp. 98.6 °F"],
    [{ type: "temperature", value: 37 }, METRIC, "Temp 37 °C", "Temp. 37 °C"],
    [{ type: "spo2", value: 97 }, US, "SpO₂ 97%", "SpO₂ 97%"],
    [{ type: "respiratoryRate", value: 18 }, US, "Resp 18/min", "Resp. 18/min"],
    [{ type: "weight", value: 68.0389 }, US, "Weight 150 lb", "Peso 150 lb"],
    [{ type: "bloodGlucose", value: 100 }, METRIC, "Glucose 5.6 mmol/L", "Glucosa 5.6 mmol/L"],
    [{ type: "bowelMovement", bristol: 4 }, US, "BM type 4", "Evac. tipo 4"],
    [{ type: "bowelMovement", bristol: null }, US, "BM", "Evac."],
    [{ type: "urineOutput", value: 250 }, METRIC, "Urine 250 mL", "Orina 250 mL"],
    [{ type: "urineOutput", value: null }, METRIC, "Urine (not measured)", "Orina (sin medir)"],
    [{ type: "sleep", value: 7.5 }, US, "Sleep 7.5 h", "Sueño 7.5 h"],
  ];
  it.each(cases)("%j", (reading, units, english, spanish) => {
    expect(both((w) => formatReading(reading, units, w))).toEqual([english, spanish]);
  });

  const parts: [VitalReading, UnitChoices, [string, string], [string, string]][] = [
    [
      { type: "bloodPressure", systolic: 128, diastolic: 82 },
      US,
      ["BP 128/82 ", "mmHg"],
      ["PA 128/82 ", "mmHg"],
    ],
    [{ type: "spo2", value: 97 }, US, ["SpO₂ 97", "%"], ["SpO₂ 97", "%"]],
    [{ type: "respiratoryRate", value: 18 }, US, ["Resp 18", "/min"], ["Resp. 18", "/min"]],
    [{ type: "bloodGlucose", value: 100 }, METRIC, ["Glucose 5.6 ", "mmol/L"], ["Glucosa 5.6 ", "mmol/L"]],
    [{ type: "bowelMovement", bristol: 4 }, US, ["BM type 4", ""], ["Evac. tipo 4", ""]],
    [{ type: "urineOutput", value: null }, US, ["Urine (not measured)", ""], ["Orina (sin medir)", ""]],
  ];
  it.each(parts)("sets the unit apart: %j", (reading, units, english, spanish) => {
    const split = ([before, unit]: [string, string]) => ({ before, unit, after: "" });
    expect(both((w) => readingParts(reading, units, w))).toEqual([split(english), split(spanish)]);
  });

  it("keeps a language's own order, with words past the unit", () => {
    const t = (_key: string, { vital, value }: { vital: string; value: string }) => `${value} (${vital})`;
    const valueFirst = { ...ENGLISH, of: () => t } as unknown as typeof ENGLISH;
    const reading = { type: "heartRate", value: 71 } as const;
    expect(readingParts(reading, US, valueFirst)).toEqual({ before: "71 ", unit: "bpm", after: " (HR)" });
    expect(formatReading(reading, US, valueFirst)).toBe("71 bpm (HR)");
  });

  it("keeps the unit chosen and writes the decimal as the locale does", () => {
    const reading = { type: "temperature", value: 37 } as const;
    expect(formatReading(reading, US, SPAIN)).toBe("Temp. 98,6 °F");
    const field = VITALS.temperature.fields[0]!;
    expect(vitalNumber(field, 37, US)).toBe("98.6");
    expect(vitalNumber(field, 37, US, SPAIN)).toBe("98,6");
    expect(withUnit("98,6", UNIT_LABEL.f)).toBe("98,6 °F");
  });
});

describe("quick entry's preview, in English and Spanish", () => {
  const MED = "11111111-1111-4111-8111-111111111111";
  const PASS = "77777777-7777-4777-8777-777777777777";
  const LEE = "55555555-5555-4555-8555-555555555555";
  const SOTO = "66666666-6666-4666-8666-666666666666";
  const IBARRA = "88888888-8888-4888-8888-888888888888";
  const context: PreviewContext = {
    units: US,
    now: NOW,
    medications: new Map([[MED, { name: "Metformin", strength: "500 mg" }]]),
    providers: new Map([
      [LEE, { name: "Dr. Lee" }],
      [SOTO, { name: "Dr. Soto" }],
      [IBARRA, { name: "Dr. Ibarra" }],
    ]),
    timeZone: ZONE,
  };
  const preview = (action: AssistantAction, more: Partial<PreviewContext> = {}) =>
    both((w) => actionPreview(action, { ...context, ...more }, w));

  it("no readings, one or two", () => {
    const titles = (readings: VitalReading[]) =>
      preview({ type: "logVital", readings, occurredAt: at }).map((p) => p.title);
    const pressure: VitalReading = { type: "bloodPressure", systolic: 130, diastolic: 85 };
    expect(titles([])).toEqual(["", ""]);
    expect(titles([pressure])).toEqual(["BP 130/85 mmHg", "PA 130/85 mmHg"]);
    expect(titles([pressure, { type: "heartRate", value: 72 }])).toEqual([
      "BP 130/85 mmHg, HR 72 bpm",
      "PA 130/85 mmHg, FC 72 bpm",
    ]);
  });

  it.each([
    [undefined, "Given all", "Todo dado"],
    [0, "Given all", "Todo dado"],
    [1, "Given all · 1 medication", "Todo dado · 1 medicamento"],
    [2, "Given all · 2 medications", "Todo dado · 2 medicamentos"],
    [12, "Given all · 12 medications", "Todo dado · 12 medicamentos"],
    [1_000_000, "Given all · 1000000 medications", "Todo dado · 1000000 de medicamentos"],
  ])("a pass with %s open", (open, english, spanish) => {
    const passes = new Map([[PASS, { name: "Evening", open }]]);
    expect(preview({ type: "givePass", passId: PASS, occurredAt: at }, { passes })).toEqual([
      { title: "Evening medications", detail: english, when: "Now" },
      { title: "Medicamentos de Evening", detail: spanish, when: "Ahora" },
    ]);
  });

  it("a pass or a medication this device doesn't know", () => {
    expect(preview({ type: "givePass", passId: PASS, occurredAt: at })).toMatchObject([
      { title: "Medications", detail: "Given all" },
      { title: "Medicamentos", detail: "Todo dado" },
    ]);
    const dose = { type: "logDose", medicationId: PASS, status: "refused", occurredAt: at } as const;
    expect(preview(dose)).toMatchObject([
      { title: "Medication", detail: "Refused" },
      { title: "Medicamento", detail: "Rechazada" },
    ]);
  });

  it("a dose, and a symptom as it was typed", () => {
    const dose = { type: "logDose", medicationId: MED, status: "given", amount: "1 tablet" } as const;
    expect(preview({ ...dose, occurredAt: at })).toMatchObject([
      { title: "Metformin 500 mg", detail: "Given 1 tablet" },
      { title: "Metformin 500 mg", detail: "Se dio 1 tablet" },
    ]);
    const symptom = { type: "logSymptom", name: "Pain", severity: 4, occurredAt: at } as const;
    expect(preview(symptom).map((p) => p.title)).toEqual(["Pain 4", "Pain 4"]);
  });

  it.each([
    [[], null, null],
    [[LEE], "with Dr. Lee", "con Dr. Lee"],
    [[LEE, SOTO], "with Dr. Lee and Dr. Soto", "con Dr. Lee y Dr. Soto"],
    [[LEE, SOTO, IBARRA], "with Dr. Lee, Dr. Soto and Dr. Ibarra", "con Dr. Lee, Dr. Soto y Dr. Ibarra"],
  ])("a note naming providers: %j", (providerIds, english, spanish) => {
    const note = { type: "addNote", text: "Good day", occurredAt: at, providerIds } as const;
    expect(preview({ ...note, providerIds: [...providerIds] }).map((p) => p.detail)).toEqual([
      english,
      spanish,
    ]);
  });

  it("an event's place and provider", () => {
    const event = {
      type: "addEvent",
      title: "Checkup",
      occurredAt: "2026-11-24T22:00:00.000Z",
      allDay: true,
      place: "12 River Rd",
      providerIds: [LEE],
      timeZone: ZONE,
    } as const;
    expect(preview({ ...event, providerIds: [LEE] })).toEqual([
      { title: "Checkup", detail: "12 River Rd · with Dr. Lee", when: "Tuesday, Nov 24 · All day" },
      { title: "Checkup", detail: "12 River Rd · con Dr. Lee", when: "martes, 24 nov · Todo el día" },
    ]);
  });

  it("a todo's due day and repeat", () => {
    const when = (more: object) =>
      preview({ type: "addTodo", title: "Bins out", ...more }, { recipientTimeZone: ZONE }).map(
        (p) => p.when,
      );
    expect(when({})).toEqual(["No due date", "Sin fecha de vencimiento"]);
    expect(when({ dueOn: "2026-11-20" })).toEqual(["Due tomorrow", "Vence mañana"]);
    const repeatRule = "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO";
    expect(when({ dueOn: "2026-11-23", repeatRule })).toEqual([
      "Due Mon · Repeats weekly on Monday",
      "Vence lun · Se repite cada lunes",
    ]);
  });

  it.each([
    ["2026-11-19T16:01:00Z", false, "Now", "Ahora"],
    ["2026-11-19T15:30:00Z", false, "7:30 AM", "7:30 a.m."],
    ["2026-11-19T05:00:00Z", false, "Yesterday 9:00 PM", "Ayer, 9:00 p.m."],
    ["2026-11-20T08:00:00Z", true, "Tomorrow · All day", "Mañana · Todo el día"],
    ["2026-11-24T22:00:00Z", false, "Tuesday, Nov 24 2:00 PM", "martes, 24 nov, 2:00 p.m."],
  ])("when: %s", (iso, allDay, english, spanish) => {
    const text = both((w) => whenText(iso, { now: NOW, timeZone: ZONE, allDay }, w));
    // Intl puts narrow or no-break spaces in times.
    expect(text.map((line) => line.replace(/[\u00a0\u202f]/g, " "))).toEqual([english, spanish]);
  });

  it("a locale given is the one written in", () => {
    const iso = "2026-11-24T22:00:00Z";
    expect(whenText(iso, { now: NOW, timeZone: ZONE, locale: "en-US", allDay: true }, SPANISH)).toBe(
      "Tuesday, Nov 24 · Todo el día",
    );
  });
});
