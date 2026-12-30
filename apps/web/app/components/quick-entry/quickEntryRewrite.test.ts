import type { QuickEntryContext, QuickEntryKind } from "@caretook/data/schema";

import { readingHalves } from "@caretook/data/domain";
import { parseQuickEntry } from "@caretook/data/schema";
import { expect, test } from "vitest";
import { partKey, placesOf, rewriteLine } from "./quickEntryCards";

// A half's answer rewrites the line, which the parser may then part otherwise: what the person took away or made
// a note stays so. Every line is made up.

const context: QuickEntryContext = {
  now: new Date("2026-11-20T06:30:00Z"),
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [
    { id: "11111111-1111-4111-8111-111111111111", name: "Metformin", strength: "500 mg", dose: "1 tablet" },
  ],
  providers: [],
};
const read = (line: string) => parseQuickEntry(line, context).parts;

/** The line and what it saves once its half is Yes, with the cards named by `removed` gone and `notes` made notes. */
const answered = (text: string, { removed = [], notes = [] }: { removed?: string[]; notes?: string[] }) => {
  const parts = read(text);
  const keyOf = (words: string) => {
    const at = parts.findIndex((part) => part.text === words);
    expect(at, `${words} in ${JSON.stringify(parts.map((part) => part.text))}`).toBeGreaterThanOrEqual(0);
    return partKey(at, parts[at]!);
  };
  const kindAt = (words: string, kind: QuickEntryKind) =>
    parts.find((part) => part.text === words)!.readings.findIndex((reading) => reading.kind === kind);
  const [half] = readingHalves(text, read);
  const next = rewriteLine(
    {
      text,
      parts,
      state: {
        chosen: new Map(notes.map((words) => [keyOf(words), kindAt(words, "note")])),
        removed: new Set(removed.map(keyOf)),
        errors: new Map(),
      },
    },
    { ...half!, said: half!.half },
    read,
  );
  const saved = read(next.text).flatMap((part, i) => {
    const key = partKey(i, part);
    return next.removed.has(key) ? [] : [part.readings[next.chosen.get(key) ?? 0]!.kind];
  });
  return [next.text, saved];
};

test.each([
  ["Weight 172 1/2; pulse 80", { removed: ["pulse 80"] }, "Weight 172.5", ["vital"]],
  ["Pulse 80; weight 172 1/2", { removed: ["Pulse 80"] }, "weight 172.5", ["vital"]],
  ["Weight 72 and a half; gave metformin", { removed: ["gave metformin"] }, "Weight 72.5", ["vital"]],
  // The half's own leftover, taken away, isn't the weight.
  [
    "Weight 172 and a half pounds; gave metformin",
    { removed: ["a half pounds"] },
    "Weight 172.5 pounds; gave metformin",
    ["vital", "dose"],
  ],
  [
    "Weight 72, and a half, metformin at 8",
    { removed: ["a half, metformin at 8"] },
    "Weight 72.5",
    ["vital"],
  ],
  [
    "Weight 72, and a half, metformin at 8",
    { notes: ["a half, metformin at 8"] },
    "Weight 72.5, metformin at 8",
    ["vital", "note"],
  ],
  ["Weight 72 and a half; gave metformin", {}, "Weight 72.5; gave metformin", ["vital", "dose"]],
])("%s, with %j, answered Yes", (text, left, line, saved) => {
  expect(answered(text, left)).toEqual([line, saved]);
});

test("a part put together from two is placed over both", () => {
  const text = "pulse 72; Weight 72 and a half; bp 120/72";
  const parts = read(text);
  const [first] = placesOf(text, parts);
  expect(first).toMatchObject({ start: 0 });
  expect(first!.end).toBeGreaterThan(text.indexOf("Weight 72"));
});
