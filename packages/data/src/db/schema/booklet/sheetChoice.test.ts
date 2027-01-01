import { describe, expect, it } from "vitest";
import { VITAL_TYPES } from "../timeline/vitals";
import { SHEET_CHOICE_SYMPTOMS_MAX, sheetChoiceZSchema } from "./sheetChoice";

const uuid = (n: number) => `4b7d2e90-6c1a-4e8f-9b35-1d0a7c3fe${String(n).padStart(3, "0")}`;
const ids = (count: number) => Array.from({ length: count }, (_, i) => uuid(i));
const parses = (value: unknown) => sheetChoiceZSchema.safeParse(value).success;
const NONE = { pain: false, symptoms: [], vitals: [] };

describe("sheetChoiceZSchema", () => {
  it("takes none of anything, and everything", () => {
    expect(parses(NONE)).toBe(true);
    expect(parses({ pain: true, symptoms: ids(SHEET_CHOICE_SYMPTOMS_MAX), vitals: [...VITAL_TYPES] })).toBe(
      true,
    );
  });

  it.each([
    ["a symptom twice, in another case", { ...NONE, symptoms: [uuid(1), uuid(1).toUpperCase()] }],
    ["a vital twice", { ...NONE, vitals: ["sleep", "sleep"] }],
    ["a vital the app has not", { ...NONE, vitals: ["mood"] }],
    ["a symptom by its name", { ...NONE, symptoms: ["Nausea"] }],
    ["more symptoms than any sheet has", { ...NONE, symptoms: ids(SHEET_CHOICE_SYMPTOMS_MAX + 1) }],
    ["an unknown key", { ...NONE, nutrition: true }],
    ["a part left unsaid", { symptoms: [], vitals: [] }],
  ])("refuses %s", (_, value) => {
    expect(parses(value)).toBe(false);
  });
});
