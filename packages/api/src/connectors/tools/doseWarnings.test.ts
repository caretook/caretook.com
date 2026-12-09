import { describe, expect, it } from "vitest";
import { doseWarningText, type AsNeededRoundWarning } from "@caretook/data/schema";
import { roundWarningTexts } from "./doseWarnings";

// give_pass's as-needed round warnings name each medication as Today's Given
// all does, and the same text for two medications stays two warnings. All
// data is fictional.

const LA = "America/Los_Angeles";

describe("roundWarningTexts", () => {
  it("a round with two medications both too soon gives two warnings, each with its title", () => {
    const givenAt = "2026-03-02T16:00:00.000Z";
    const tooSoon = { type: "tooSoon", givenAt, minMinutes: 240 } as const;
    const round = {
      medications: [
        { medication: { id: "m-1", name: "Testamol", strength: "500 mg" } },
        { medication: { id: "m-2", name: "Fictiprofen", strength: null } },
      ],
      warnings: (): AsNeededRoundWarning[] => [
        { ...tooSoon, medicationId: "m-1" },
        { ...tooSoon, medicationId: "m-2" },
      ],
    };

    const text = doseWarningText(tooSoon, LA);
    expect(roundWarningTexts(round, new Date("2026-03-02T17:00:00.000Z"), LA)).toEqual([
      `Testamol 500 mg: ${text}`,
      `Fictiprofen: ${text}`,
    ]);
  });

  it("a warning for a medication not in the round gives the warning alone, with no leading ': '", () => {
    const overMax = { type: "overMax", count: 4, max: 4 } as const;
    const round = {
      medications: [{ medication: { id: "m-1", name: "Testamol", strength: "500 mg" } }],
      warnings: (): AsNeededRoundWarning[] => [
        { ...overMax, medicationId: "m-1" },
        { ...overMax, medicationId: "m-gone" },
      ],
    };

    const text = doseWarningText(overMax, LA);
    expect(roundWarningTexts(round, new Date("2026-03-02T17:00:00.000Z"), LA)).toEqual([
      `Testamol 500 mg: ${text}`,
      text,
    ]);
  });
});
