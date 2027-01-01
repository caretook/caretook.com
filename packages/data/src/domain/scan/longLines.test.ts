import { expect, test } from "vitest";
import { readLabLine } from "../labs/labLine";
import { PAPER_LISTS } from "./paperLists.fixture";
import { paperStay } from "./paperMoment";
import { paperOf } from "./paperTarget";
import { mixesPapers } from "./paperWhose";
import { PASTED_MAX, pastedText } from "./pastedText";

// A rule that looks over a line again and again can hold the phone for seconds, or for good, on odd text. Each of
// these did before its rule was mended or its line made shorter. The limit is many times what one takes now, so a
// slow machine passes; a rule whose time runs away with the line doesn't.
const LIMIT_MS = 4000;

const MEDICINES = "Medications\nLisinopril 10 mg tablet, take 1 tablet daily";
const paper = (odd: string) =>
  paperOf(pastedText(`Visit summary\nDate of visit: 10/03/2026\n${odd}\n\n${MEDICINES}`), PAPER_LISTS);

const stayOf = (text: string) =>
  paperStay([{ kind: "visit", heading: "", text: { lines: [{ text }], barcodes: [] } }]);

test.each<[string, () => unknown]>([
  ["a heading of one word over and over", () => paper(`${"medication ".repeat(29)}xq`)],
  ["a pasted line of one wide gap", () => paper(`Seen by${" ".repeat(PASTED_MAX - 200)}q`)],
  ["a pasted line with no end", () => paper("Seen by the nurse ".repeat(1000))],
  ["a label with no colon, then a wide gap", () => stayOf(`${"b ".repeat(60_000)}${" ".repeat(60_000)}1`)],
  ["a time's PM, over and over", () => stayOf("PM:".repeat(60_000))],
  ["blanks of two kinds in turn", () => stayOf(" \t".repeat(60_000))],
  ["a birth date's label, then tabs", () => mixesPapers([`dob${"\t".repeat(60_000)}`])],
  ["a typed lab line of commas", () => readLabLine(`x${",".repeat(100_000)}x`)],
])("%s is read in time", (_what, read) => {
  const from = performance.now();
  read();
  expect(performance.now() - from).toBeLessThan(LIMIT_MS);
});
