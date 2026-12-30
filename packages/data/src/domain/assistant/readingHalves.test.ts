import { expect, test } from "vitest";
import { parseQuickEntry, type QuickEntryContext } from "../../db/schema/assistant/quickEntry";
import { readingHalves } from "./readingHalves";

// The halves after a reading that Jot asks about (B-4754). Every line is made up.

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
const halves = (text: string) => readingHalves(text, read);

test.each([
  ["She weighs 172 and a half", "172 and a half", "172.5", "172"],
  ["She weighs 172, and a half", "172, and a half", "172.5", "172"],
  ["She weighs 172 1/2", "172 1/2", "172.5", "172"],
  ["She weighs 172½ today", "172½", "172.5", "172"],
  ["She weighs 172 and 1/2 pounds", "172 and 1/2", "172.5", "172"],
  ["172 and a half pounds", "172 and a half", "172.5", "172"],
  ["She weighs 172 pounds and a half", "172 pounds and a half", "172.5 pounds", "172 pounds"],
  ["Weight 172 pounds and 1/2", "172 pounds and 1/2", "172.5 pounds", "172 pounds"],
  ["Weight 72kg and 1/2", "72kg and 1/2", "72.5kg", "72kg"],
  ["Weight kg 72 and a half", "72 and a half", "72.5", "72"],
  ["Sugar 5 mmol/L and a half", "5 mmol/L and a half", "5.5 mmol/L", "5 mmol/L"],
  ["Her temp is 99 1/2 at 8", "99 1/2", "99.5", "99"],
  ["She weighs 172 and a half fasting", "172 and a half", "172.5", "172"],
  ["Weight 172 1/2 without shoes", "172 1/2", "172.5", "172"],
  ["Weight 72 1/2 O2 sat 97", "72 1/2", "72.5", "72"],
  ["She weighs 172 and a half and ate lunch", "172 and a half", "172.5", "172"],
  ["Weight 172 and ½ pounds", "172 and ½", "172.5", "172"],
  ["Weight 172, and 1/2 pounds", "172, and 1/2", "172.5", "172"],
  ["Weight 172 1/4 pounds", "172 1/4", "172.25", "172"],
  ["Weight 172¾", "172¾", "172.75", "172"],
  ["Weight 172 and three quarters", "172 and three quarters", "172.75", "172"],
  ["Weight 172 & 1/2", "172 & 1/2", "172.5", "172"],
  ["Weight 172 1/2 no shoes", "172 1/2", "172.5", "172"],
  ["Weight 172 1/2 before meds", "172 1/2", "172.5", "172"],
  ["Weight 172 1/2 after morning pills", "172 1/2", "172.5", "172"],
  ["Weight 172 and a half after 8 hours of fasting", "172 and a half", "172.5", "172"],
  // An eighth may be a day, so No keeps it.
  ["Weight 172 3/8 pounds", "172 3/8", "172.375", "172, 3/8"],
  ["Weight 172 1/2 her lunch", "172 1/2", "172.5", "172, 1/2"],
  // What the half is of may come next: No keeps it there.
  ["Weight 172 and a half scone", "172 and a half", "172.5", "172, a half"],
  ["Slept 7 and a half hours", "7 and a half", "7.5", "7"],
  ["7 and a half hours sleep", "7 and a half", "7.5", "7"],
  // Its own comma ends it: not the dose's after it.
  ["Weight 172, and a half, metformin at 8", "172, and a half", "172.5", "172"],
])("is asked about, with the number it makes and the number alone: %s", (line, heard, half, whole) => {
  const start = line.indexOf(heard);
  const number = /\d+/.exec(heard)![0];
  expect(halves(line)).toEqual([{ heard, start, end: start + heard.length, number, half, whole }]);
});

test("one is asked about though the line has the same reading, whole, already", () => {
  expect(halves("Weight 172.5 this morning, weight 172 and a half tonight")).toHaveLength(1);
});

test("each is asked about in its own place, beside a half that is a dose's", () => {
  const text =
    "Gave metformin at 8\nWeight 172 and a half, temp 99 and a half\nWeight 172 and a half tablet of metformin";
  expect(halves(text)).toMatchObject([
    { start: text.indexOf("172"), half: "172.5" },
    { start: text.indexOf("99"), half: "99.5" },
  ]);
});

test.each([
  // A dose's half, a time's, a date's and a note's: the reading beside it is whole.
  "Weight 172 and a half tablet of metformin",
  "Weight 72 and a half 500 mg tablet of metformin",
  "Pulse 72, 1/2 tablet metformin",
  "Gave metformin 1 and a half",
  "Pulse 72 an hour and a half ago",
  "Weight 172 2 and a half hours ago",
  "Weight 172 1/2/26",
  "Walked 2 and a half miles",
  // A half of something named is that thing's.
  "Weight 172, and a half cup of water",
  "Weight 172 and a half sandwich",
  "Weight 172 and half of her lunch",
  "Weight 72, and half her blood pressure pill",
  "Weight 72 and a half blood pressure pill",
  "Weight 72 and 1/2 her tablet",
  "Weight 72, a half scone",
  "Weight 72 and half her 500 mg tablet",
  "Weight 72 and 1/2 her 500 mg tablet",
  "Weight 172 and half a banana",
  "Weight 72 and a quarter past 8",
  "Pulse 72 1/2 hour after her walk",
  // Whole, or not typed to its end.
  "She weighs 172.5",
  "She weighs 172 1",
  "She weighs 172 and a",
])("is not asked about where no reading lost it: %s", (line) => {
  expect(halves(line)).toEqual([]);
});

test("many doses' halves read the line again once", () => {
  let times = 0;
  const line = Array.from({ length: 12 }, () => "gave metformin 1 and a half").join("; ");
  expect(readingHalves(line, (one) => (times++, read(one)))).toEqual([]);
  expect(times).toBe(2);
});

test("many halves in one line read it again once, not once for each", () => {
  let times = 0;
  const line = Array.from({ length: 12 }, (_, i) => `weight ${170 + i} and a half`).join(", ");
  const asked = readingHalves(line, (one) => {
    times++;
    return read(one);
  });
  expect(asked).toHaveLength(12);
  expect(times).toBe(2);
});
