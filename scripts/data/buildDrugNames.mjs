#!/usr/bin/env node
// The long list of medicine names (apps/web/app/lib/medications/data/drugNames.txt),
// from RxNorm's Prescribable Content (public domain, monthly):
//   https://www.nlm.nih.gov/research/umls/rxnorm/docs/prescribe.html
//
//   node scripts/data/buildDrugNames.mjs <RXNCONSO.RRF> <release date, YYYY-MM-DD>
//
// Ingredients and brands in medicines people are given: allergens, fillers and
// chemicals nobody types are left out, and so is any name that is only an everyday
// English word (a scan would take a line saying "Water" for a medicine).

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../../apps/web/app/lib/medications/data/drugNames.txt", import.meta.url));

/** RXNCONSO's columns. */
const [SOURCE, TYPE, NAME, SUPPRESSED] = [11, 12, 14, 16];

/** Ingredients that are words of directions or of other names, never a medicine's whole name on a label. */
const NOT_NAMES = new Set(
  (
    "air alcohol calcium chloride citrate copper ethanol glucose gold honey ice iodine iron magnesium oxygen " +
    "petrolatum phosphate potassium salicylate silver sodium starch succinate sucrose sulfate sulfur tartrate " +
    "water wax zinc acetate carbonate nitrate"
  ).split(" "),
);
const NOT_TAKEN =
  /allergenic|pollen|\bsmut\b|\bdander\b|\bfeather|\bvenom\b|\bmold\b|extract|\bcopolymer|\bacrylate|\bPEG-|\bpreparation\b|\bcation\b|homeopath/i;

/** The names to keep from RXNCONSO's rows. `englishWords`: everyday words, lower case. */
export function drugNamesFrom(rows, englishWords = new Set()) {
  const byType = (type) => [
    ...new Set(
      rows
        .filter((row) => row[SOURCE] === "RXNORM" && row[SUPPRESSED] === "N" && row[TYPE] === type)
        .map((row) => row[NAME]),
    ),
  ];
  // What a prescribable drug holds: "lisinopril 10 MG Oral Tablet", each part of a combination.
  const given = new Set();
  for (const drug of byType("SCD"))
    for (const part of drug.split(" / ")) {
      const words = part
        .replace(/^(?:\d+ (?:HR|ML|ACTUAT) )+/, "")
        .toLowerCase()
        .split(" ");
      for (let n = 1; n < words.length; n++) given.add(words.slice(0, n).join(" "));
    }
  const plain = (name) =>
    name.length >= 3 && name.length <= 40 && !/[()[\],;%]|^\W|\d{3}/.test(name) && !NOT_TAKEN.test(name);
  const ingredients = byType("IN").filter(
    (name) => plain(name) && given.has(name.toLowerCase()) && !NOT_NAMES.has(name.toLowerCase()),
  );
  const brands = byType("BN").filter(
    (name) => plain(name) && name.split(" ").length <= 3 && !englishWords.has(name.toLowerCase()),
  );
  // As the short list writes them: a capital first, the brand's own capitals kept unless it shouts.
  const written = (name) =>
    name === name.toUpperCase() && name.length > 4 && !/\d/.test(name)
      ? name[0] + name.slice(1).toLowerCase()
      : name[0].toUpperCase() + name.slice(1);
  const byFold = new Map();
  for (const name of [...ingredients, ...brands].map(written))
    if (!byFold.has(name.toLowerCase())) byFold.set(name.toLowerCase(), name);
  return [...byFold.keys()].sort().map((key) => byFold.get(key));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [conso, released] = process.argv.slice(2);
  if (!conso || !/^\d{4}-\d\d-\d\d$/.test(released ?? "")) {
    console.error("usage: buildDrugNames.mjs <RXNCONSO.RRF> <YYYY-MM-DD>");
    process.exit(64);
  }
  const rows = readFileSync(conso, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split("|"));
  // macOS's word list; its proper names start with a capital and aren't everyday words.
  const english = new Set(
    readFileSync("/usr/share/dict/words", "utf8")
      .split("\n")
      .filter((word) => /^[a-z]/.test(word)),
  );
  const names = drugNamesFrom(rows, english);
  writeFileSync(OUT, `# RxNorm Prescribable Content, ${released}\n${names.join("\n")}\n`);
  console.log(`${names.length} names`);
}
