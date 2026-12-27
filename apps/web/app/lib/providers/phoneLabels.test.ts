import { ENGLISH, wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import { PHONE_LABELS } from "./contactActions";
import { phoneLabelFrom, phoneLabelSuggestions } from "./phoneLabels";

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");

describe("phoneLabelSuggestions (B-3076)", () => {
  it("offers every usual label for an empty box", () => {
    expect(phoneLabelSuggestions("", ENGLISH)).toEqual(PHONE_LABELS);
    expect(phoneLabelSuggestions("  ", SPANISH)).toEqual(PHONE_LABELS);
  });

  it("finds a label by another common word, in either language", () => {
    expect(phoneLabelSuggestions("cell", ENGLISH)).toEqual(["Mobile"]);
    expect(phoneLabelSuggestions("Cell phone", ENGLISH)).toEqual(["Mobile"]);
    expect(phoneLabelSuggestions("work", ENGLISH)).toEqual(["Office"]);
    expect(phoneLabelSuggestions("reception", ENGLISH)).toEqual(["Front desk"]);
    expect(phoneLabelSuggestions("nurse", ENGLISH)).toEqual(["Nurse line"]);
    expect(phoneLabelSuggestions("emergency", ENGLISH)).toEqual(["After hours"]);
    expect(phoneLabelSuggestions("pharmacy refill", ENGLISH)).toEqual(["Refills"]);
    expect(phoneLabelSuggestions("celular", ENGLISH)).toEqual(["Mobile"]);
    expect(phoneLabelSuggestions("movil", SPANISH)).toEqual(["Mobile"]);
    expect(phoneLabelSuggestions("enfermeria", SPANISH)).toEqual(["Nurse line"]);
  });

  it("finds a label by its own name, on screen or in English, and by a word inside one", () => {
    expect(phoneLabelSuggestions("consult", SPANISH)).toEqual(["Office"]);
    expect(phoneLabelSuggestions("office", SPANISH)).toEqual(["Office"]);
    expect(phoneLabelSuggestions("desk", ENGLISH)).toEqual(["Front desk"]);
    expect(phoneLabelSuggestions("hours", ENGLISH)).toEqual(["After hours"]);
  });

  it("offers nothing for words it doesn't know", () => {
    expect(phoneLabelSuggestions("Billing", ENGLISH)).toEqual([]);
    expect(phoneLabelSuggestions("Sam's desk", ENGLISH)).toEqual([]);
  });
});

describe("phoneLabelFrom", () => {
  it.each([
    ["Office", "Office"],
    ["main", "Office"],
    ["O", "Office"],
    ["W", "Office"],
    ["Cell", "Mobile"],
    ["C", "Mobile"],
    ["M", "Mobile"],
    ["Cel.", "Mobile"],
    ["móvil", "Mobile"],
    ["Oficina", "Office"],
    ["After hours", "After hours"],
    ["Front desk", "Front desk"],
    ["citas", "Front desk"],
    ["direct", "Direct"],
    ["Toll free", "Toll free"],
    ["H", "H"],
    ["", ""],
  ])("saves the card's %j as %j", (printed, saved) => {
    expect(phoneLabelFrom(printed)).toBe(saved);
  });
});
