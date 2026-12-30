import type { FixtureLabel } from "./labels.fixture";
import type { ScanLanguage } from "./words";

import { DIRECTIONS_WORDS } from "./directionsWords";
import { drugNames, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { medicationTarget } from "./medicationTarget";
import { scanTokens } from "./scanText";

// The medicine label's reader over a short list of names, and what a label's directions and strength become
// when a row of it reads wrong: for the everyday tests (one label a language) and the full set (every label).

const NAMES = drugNames([
  "Amlodipine (Norvasc)",
  "Atorvastatin (Lipitor)",
  "Gabapentin (Neurontin)",
  "Hydrocodone",
  "Acetaminophen (Tylenol)",
  "Aspirin",
  "Levothyroxine (Synthroid)",
  "Lisinopril (Zestril)",
  "Losartan (Cozaar)",
  "Metformin (Glucophage)",
  "Metoprolol (Lopressor, Toprol)",
  "Omeprazole (Prilosec)",
  "Potassium chloride",
  "Sertraline (Zoloft)",
]);

export const target = (fillFirst = false, languages?: readonly ScanLanguage[]) =>
  medicationTarget({
    fillFirst,
    languages,
    matchName: (text) => matchDrug(text, NAMES),
    nearestNames: (text) => nearestDrugs(text, NAMES),
    nearName: (text) => nearDrug(text, NAMES),
    passes: [],
    now: () => new Date("2026-12-23T18:00:00Z"),
  });

/**
 * Each direction or strength of `label` that a strange word or row, or a row cut inside a word, changed with no
 * doubt said, in every place of the label.
 * What no rule on the words can see is not tried here: an edge that takes exactly a word ("BY MOUTH" read "BY")
 * or a digit, and a row never seen, leave a value that reads whole. The form never calls a scanned value
 * confirmed: each is the person's to compare with the label.
 */
export const unmarkedChanges = (label: FixtureLabel): string[] => {
  const readOf = (texts: readonly string[]) =>
    target(true).read({ lines: texts.map((text) => ({ text })), barcodes: [] });
  const unmarked: string[] = [];
  const rows = label.lines.map((line) => line.text);
  const whole = readOf(rows).values;
  const tried = new Map<string, string[]>();
  rows.forEach((row, at) => {
    const put = (how: string, ...rowsNow: string[]) =>
      tried.set(`${label.id} row ${at} ${how}`, [...rows.slice(0, at), ...rowsNow, ...rows.slice(at + 1)]);
    put("a strange row before", "ZORBLAT", row);
    put("a strange row after", row, "ZORBLAT");
    const said = row.split(" ");
    said.forEach((word, i) => {
      // A plain word of five letters or more, less one or two at an end.
      if (!/^[A-Za-z]{5,}$/.test(word)) return;
      // But a piece that is a plain word itself ("TIME" of "TIMES"): that no rule can see either.
      for (const piece of [word.slice(1), word.slice(2), word.slice(0, -1), word.slice(0, -2)])
        if (!DIRECTIONS_WORDS.has(piece.toLowerCase()))
          put(`"${piece}" for word ${i}`, [...said.slice(0, i), piece, ...said.slice(i + 1)].join(" "));
    });
  });
  for (const [how, texts] of tried) {
    const { values, doubt } = readOf(texts);
    for (const key of ["directions", "strength"] as const) {
      const now = values[key];
      if (now === undefined || doubt?.includes(key)) continue;
      if (scanTokens(now).join(" ") !== scanTokens(whole[key] ?? "").join(" "))
        unmarked.push(`${how}: ${key} "${now}"`);
    }
  }
  return unmarked;
};
