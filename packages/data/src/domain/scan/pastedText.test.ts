import { expect, test } from "vitest";
import { PASTED_MAX, pastedText } from "./pastedText";

const texts = (pasted: string) => pastedText(pasted).lines.map((line) => line.text);

test("a line each, with no place; empty lines and list marks go", () => {
  const read = pastedText("• Lisinopril 10 mg\r\n\r\n- Metformin 500 mg\n   \n* Aspirin 81 mg\n");
  expect(read.lines).toEqual([
    { text: "Lisinopril 10 mg" },
    { text: "Metformin 500 mg" },
    { text: "Aspirin 81 mg" },
  ]);
  expect(read.barcodes).toEqual([]);
});

test("a table's tabs stay, an empty first cell too", () => {
  expect(texts("Lisinopril\t10 mg\ttablet\n\t\ttake 1 daily")).toEqual([
    "Lisinopril\t10 mg\ttablet",
    "\t\ttake 1 daily",
  ]);
});

test("a number or a minus that starts a line is no list mark", () => {
  expect(texts("10 mg daily\n-5 from the last reading\n2. Metformin")).toEqual([
    "10 mg daily",
    "-5 from the last reading",
    "2. Metformin",
  ]);
});

test("past the limit it ends at the last whole line", () => {
  const line = "Lisinopril 10 mg tablet";
  const many = Array.from({ length: 1000 }, () => line);
  const read = texts(many.join("\n"));
  expect(read.length).toBe(Math.floor((PASTED_MAX + 1) / (line.length + 1)));
  expect(new Set(read)).toEqual(new Set([line]));
});

test("it says when its end was left out, for what is unread there may say anything", () => {
  const line = "Lisinopril 10 mg tablet";
  const many = Array.from({ length: 1000 }, () => line);
  expect(pastedText([...many, "STOP taking both medicines"].join("\n")).cut).toBe(true);
  expect(pastedText(many.slice(0, 100).join("\n")).cut).toBe(false);
  // Empty lines past the limit are nothing left out.
  expect(pastedText(`${many.slice(0, 100).join("\n")}${"\n".repeat(PASTED_MAX)}`).cut).toBe(false);
});
