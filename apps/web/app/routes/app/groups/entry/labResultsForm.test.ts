import type { LabResult } from "@caretook/data/schema";

import { describe, expect, it } from "vitest";
import { numberMarks, numberText, readResults, readTyped, resultBlock } from "./labResultsForm";

// How the results sheet reads what's typed. Every value is made up.

const EN = numberMarks("en-US");
/** Spain's Spanish writes "1.200,5"; Latin America's (`es-419`) writes "1,200.5". */
const ES = numberMarks("es-ES");
const LATAM = numberMarks("es-419");

const typed = (text: string, marks = EN) => {
  const read = readTyped(text, marks);
  return read.is === "number" ? read.value : read.is;
};

describe("a typed number", () => {
  it("is digits with a minus and one decimal mark, either mark in any language", () => {
    expect(["131", " 4.1 ", "4,1", "-1.5", "−2", "1.025", ".5", "0"].map((text) => typed(text))).toEqual([
      131, 4.1, 4.1, -1.5, -2, 1.025, 0.5, 0,
    ]);
    expect(["4,1", "4.1", "1,025"].map((text) => typed(text, ES))).toEqual([4.1, 4.1, 1.025]);
    expect(typed("1.025", LATAM)).toBe(1.025);
  });

  it("is unclear with the locale's thousands mark before three digits, or several marks", () => {
    expect(["1,200", "-1,200", "1,234.5", "1.2.3"].map((text) => typed(text))).toEqual(
      Array(4).fill("unclear"),
    );
    expect([typed("1.200", ES), typed("1,200", LATAM)]).toEqual(["unclear", "unclear"]);
  });

  it("is words otherwise", () => {
    expect(["negative", "<5", "1:80", "1,200 cells", "3+", "."].map((text) => typed(text))).toEqual(
      Array(6).fill("words"),
    );
  });

  it("fills its field with the locale's decimal mark and no thousands marks", () => {
    expect([numberText(12345.6, EN), numberText(12345.6, ES), numberText(0.0000001, EN)]).toEqual([
      "12345.6",
      "12345,6",
      "0.0000001",
    ]);
  });
});

describe("the report's values", () => {
  const MESSAGES = { thousands: "thousands", notNumber: "not a number", generic: "generic" };
  const read = (stored: LabResult[], edit: Partial<ReturnType<typeof resultBlock>["draft"]>, marks = EN) =>
    readResults(
      stored.map((result, key) => {
        const block = resultBlock(key, result, marks);
        return key ? block : { ...block, draft: { ...block.draft, ...edit } };
      }),
      stored,
      marks,
      MESSAGES,
    );

  it("keeps a stored field nobody touched as it is, though it would read otherwise if typed", () => {
    // Words that look like a number, and one its marks make unclear.
    const stored: LabResult[] = [
      { name: "Titer", text: "12", unit: "U" },
      { name: "Count", text: "1,200", flag: null },
    ];
    expect(read(stored, {})).toEqual({ ok: true, results: stored, changed: false });
    expect(read(stored, { unit: "IU" })).toEqual({
      ok: true,
      results: [{ name: "Titer", text: "12", unit: "IU" }, stored[1]],
      changed: true,
    });
  });

  it("says every problem on its own field", () => {
    const stored: LabResult[] = [{ name: "Sodium", value: 140, low: 135, high: 145 }];
    const result = read(stored, { name: " ", result: "1,400", low: "low", high: "1,450" });
    expect(!result.ok && result.errors.get(0)).toEqual({
      name: expect.any(String) as string,
      result: "thousands",
      low: "not a number",
      high: "thousands",
    });
  });

  it("refuses the list, on no field, for a stored field it doesn't know, in an edited value or another", () => {
    const newer = { name: "Potassium", value: 4.1, method: "ISE" } as LabResult;
    const sodium: LabResult = { name: "Sodium", value: 140 };
    for (const stored of [
      [sodium, newer],
      [newer, sodium],
    ])
      expect(read(stored, { unit: "mmol/L" })).toEqual({
        ok: false,
        errors: new Map(),
        listError: "generic",
      });
  });
});
