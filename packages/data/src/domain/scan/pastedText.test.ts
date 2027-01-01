import { expect, test } from "vitest";
import { LINE_MAX, PASTED_MAX, pastedText, shortRows } from "./pastedText";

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

test("a line past the longest is several, broken after a sentence or a comma, with no word lost", () => {
  const said = (mark: string) => `Lisinopril 10 mg tablet daily${mark} `.repeat(100).trim();
  for (const mark of [".", ","]) {
    const read = texts(said(mark));
    expect(read.length).toBeGreaterThan(1);
    expect(Math.max(...read.map((line) => line.length))).toBeLessThanOrEqual(LINE_MAX);
    expect(read.every((line) => line.startsWith("Lisinopril"))).toBe(true);
    expect(read.join(" ")).toBe(said(mark));
  }
  // An early space is better than a cut through a word.
  expect(texts(`${"a".repeat(400)} ${"b".repeat(700)}`).map((line) => line.length)).toEqual([400, 700]);
  // With nowhere to break it still ends.
  expect(texts("x".repeat(LINE_MAX * 2 + 1)).map((line) => line.length)).toEqual([LINE_MAX, LINE_MAX, 1]);
});

test("a gap longer than any table's is shortened, and stays a gap", () => {
  const [line] = texts(`Lisinopril${" ".repeat(5000)}10 mg`);
  expect(line).toMatch(/^Lisinopril {2,40}10 mg$/);
});

test("a PDF's long line is rows one under another, and a short one is as it was", () => {
  const box = { x: 10, y: 20, width: 300, height: 8 };
  const short = { id: "a", text: "Metformin 500 mg", box, page: 1 };
  expect(shortRows([short])).toEqual([short]);
  const rows = shortRows([{ ...short, text: "Metformin 500 mg. ".repeat(100).trim() }]);
  expect(rows.map((row) => row.box?.y)).toEqual([20, 28]);
  expect(rows.map((row) => row.page)).toEqual([1, 1]);
});
