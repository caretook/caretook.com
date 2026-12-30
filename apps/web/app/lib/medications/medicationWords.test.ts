import type { AllergyLike } from "./allergies";

import { ENGLISH, wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { asNeededCountText, formatReading, intervalText } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import { groupHome } from "../core/urls";
import { addedNoticeText } from "./addedNotice";
import { allergyState, allergySummary, allergyText } from "./allergies";
import { medicationEntryText, medicationLabel } from "./medicationEntries";
import { medicationOriginFromState, medicationPageState } from "./medicationOrigin";
import { doseUndoLabel } from "./passUndo";

// What the medication builders of this folder say in each language: English
// (the same with words and without) and Spanish. User stories 14 and 19.

const inSpanish = (locale?: string) => wordsOf(serverText("es", { throwOnMissing: true }), "es", locale);
const SPANISH = inSpanish();

const both = <T>(write: (words?: typeof ENGLISH) => T): [T, T] => {
  expect(write(ENGLISH)).toEqual(write());
  return [write(), write(SPANISH)];
};

const allergy = (severity: AllergyLike["severity"], reaction: string | null = null): AllergyLike => ({
  id: severity,
  substance: "Penicillin",
  reaction,
  severity,
});

describe("allergies", () => {
  it.each([
    ["mild", "Penicillin (hives, mild)", "Penicillin (hives, leve)"],
    ["moderate", "Penicillin (hives, moderate)", "Penicillin (hives, moderada)"],
    ["severe", "Penicillin (hives, severe)", "Penicillin (hives, grave)"],
    ["unknown", "Penicillin (hives)", "Penicillin (hives)"],
  ] as const)("%s, with its reaction as it was written", (severity, english, spanish) => {
    expect(both((w) => allergyText(allergy(severity, " hives "), w))).toEqual([english, spanish]);
  });

  it("without a reaction", () => {
    expect(both((w) => allergyText(allergy("severe"), w))).toEqual([
      "Penicillin (severe)",
      "Penicillin (grave)",
    ]);
    expect(both((w) => allergyText(allergy("unknown", "  "), w))).toEqual(["Penicillin", "Penicillin"]);
  });

  it("the region's three states", () => {
    const summary = (allergies: AllergyLike[], none: string | null) =>
      both((w) => allergySummary(allergyState(allergies, none), w));
    expect(summary([allergy("mild"), allergy("severe")], null)).toEqual([
      "Penicillin (severe) · Penicillin (mild)",
      "Penicillin (grave) · Penicillin (leve)",
    ]);
    expect(summary([], "2026-11-01T00:00:00Z")).toEqual(["No known allergies", "Sin alergias conocidas"]);
    expect(summary([], null)).toEqual(["Allergies not recorded", "Alergias sin registrar"]);
  });
});

describe("the timeline's doses and changes", () => {
  it("name the medication, a removed one and one that isn't here", () => {
    const named = (deletedAt: string | null) =>
      both((w) =>
        medicationLabel(
          { name: "Lisinopril", ingredients: { lines: [{ strength: "10 mg" }] }, deletedAt },
          w,
        ),
      );
    expect(named(null)).toEqual(["Lisinopril 10 mg", "Lisinopril 10 mg"]);
    expect(named("2026-11-01T00:00:00Z")).toEqual(["Removed medication", "Medicamento eliminado"]);
    expect(both((w) => medicationLabel(null, w))).toEqual(["Medication", "Medicamento"]);
  });

  it("say what happened, and that a removed medication changed", () => {
    const given = {
      kind: "dose" as const,
      details: { medicationId: "m", status: "given" as const, amount: "0.5 tablet" },
    };
    // The amount is the caretaker's own text, whatever the language's decimals.
    expect(both((w) => medicationEntryText(given, w)?.what)).toEqual([
      "Given 0.5 tablet",
      "Se dio 0.5 tablet",
    ]);
    const removed = {
      kind: "medicationChange" as const,
      details: { medicationId: "m", change: "started" as const },
      medication: { id: "m", name: "", ingredients: null, deletedAt: "2026-11-01T00:00:00Z" },
    };
    expect(both((w) => medicationEntryText(removed as never, w)?.what)).toEqual([
      "Removed medication changed",
      "Cambió un medicamento eliminado",
    ]);
  });
});

describe("notices and the Back link", () => {
  it("say what was logged and added", () => {
    const logged = (status: "given" | "skipped" | "refused") =>
      both((w) => doseUndoLabel("Tylenol", status, w));
    expect(logged("given")).toEqual(["Tylenol logged", "Tylenol: dosis registrada"]);
    expect(logged("skipped")).toEqual(["Tylenol marked skipped", "Tylenol: dosis marcada como omitida"]);
    expect(logged("refused")).toEqual(["Tylenol marked refused", "Tylenol: dosis marcada como rechazada"]);
    expect(both((w) => addedNoticeText({ name: "Ibuprofen" }, w))).toEqual([
      "Added Ibuprofen",
      "Se agregó Ibuprofen",
    ]);
  });

  it.each([
    ["medications/schedule", "Schedule", "Horario"],
    ["medications/passes", "Med times", "Rondas"],
    ["profile/conditions/c1", "Condition", "Afección"],
    ["elsewhere", "Medications", "Medicamentos"],
  ])("Back from %s", (path, english, spanish) => {
    const state = medicationPageState(`${groupHome("g")}/${path}`);
    expect(both((w) => medicationOriginFromState("g", state, w).label)).toEqual([english, spanish]);
  });
});

describe("numbers", () => {
  it("count in whole sentences", () => {
    expect([1, 8].map((h) => intervalText({ everyMinutes: h * 60, from: "due" }, SPANISH))).toEqual([
      "cada hora, desde la hora prevista",
      "cada 8 horas, desde la hora prevista",
    ]);
    expect(asNeededCountText({ count: 2, max: 4 }, SPANISH)).toBe("2 de 4 en las últimas 24 horas");
  });

  it("take the decimal mark of the reader's region", () => {
    const reading = (words: typeof ENGLISH) =>
      formatReading(
        { type: "temperature", value: 37 },
        { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "fl oz", energy: "kcal" },
        words,
      );
    expect(reading(inSpanish("es-MX"))).toContain("98.6");
    expect(reading(inSpanish("es-ES"))).toContain("98,6");
  });
});
