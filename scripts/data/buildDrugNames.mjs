#!/usr/bin/env node
// The long list of medicine names (apps/web/app/lib/medications/data/drugNames.txt),
// from RxNorm's Prescribable Content (public domain, monthly):
//   https://www.nlm.nih.gov/research/umls/rxnorm/docs/prescribe.html
//
//   node scripts/data/buildDrugNames.mjs <RXNCONSO.RRF> <RXNREL.RRF> <release date, YYYY-MM-DD>
//
// Ingredients and brands in medicines people are given: allergens, fillers and
// chemicals nobody types are left out, and so is any name that is only an everyday
// English word (a scan would take a line saying "Water" for a medicine).
//
// A brand stands in brackets after what it is a brand of, as the short list writes
// it ("Desvenlafaxine (Khedezla, Pristiq)", "Hydrochlorothiazide-lisinopril
// (Zestoretic)"): RXNREL says which, "tradename_of". A scan tells by it that two
// rows are one medicine.
//
// A line ends in a * where its name is no single substance: a brand alone, or a
// combination. An ingredient box suggests from the rest; each part of a combination
// has a line of its own.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../../apps/web/app/lib/medications/data/drugNames.txt", import.meta.url));

/** RXNCONSO's columns. */
const [ID, SOURCE, TYPE, NAME, SUPPRESSED] = [0, 11, 12, 14, 16];
/** RXNREL's: the second is the first's brand where the relation is "tradename_of". */
const [REL_OF, REL_BRAND, REL_NAME] = [0, 4, 7];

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

/**
 * The names to keep from RXNCONSO's rows, a line each. `englishWords`: everyday words, lower case. `relations`:
 * RXNREL's rows, which put each brand after its ingredient or ingredients; without them every name is bare.
 */
export function drugNamesFrom(rows, englishWords = new Set(), relations = []) {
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
  // Each brand's ingredients, by RxNorm's ids: a brand of two is the combination's, never one part's.
  const idsOf = (type) => {
    const ids = new Map();
    for (const row of rows)
      if (row[SOURCE] === "RXNORM" && row[SUPPRESSED] === "N" && row[TYPE] === type)
        ids.set(row[ID], row[NAME]);
    return ids;
  };
  const [ingredientIds, brandIds] = [idsOf("IN"), idsOf("BN")];
  const partsOf = new Map();
  for (const row of relations) {
    const [part, brand] = [ingredientIds.get(row[REL_OF]), brandIds.get(row[REL_BRAND])];
    if (row[REL_NAME] !== "tradename_of" || !part || !brand) continue;
    partsOf.set(brand.toLowerCase(), [...(partsOf.get(brand.toLowerCase()) ?? []), part.toLowerCase()]);
  }
  /** The generic a brand is one of, as a name of this list or a combination of them; none where a part isn't here. */
  const brandsOf = new Map();
  const kept = new Set(ingredients.map((name) => name.toLowerCase()));
  const branded = new Set();
  for (const brand of brands) {
    const key = written(brand).toLowerCase();
    const parts = [...new Set(partsOf.get(brand.toLowerCase()) ?? [])].sort();
    if (byFold.get(key) !== written(brand) || !parts.length || !parts.every((part) => kept.has(part)))
      continue;
    const generic = parts.map((part, i) => (i ? part : byFold.get(part))).join("-");
    // A mix of many things is nobody's generic name: its brand stays a name alone.
    if (parts.length > 3 || generic.length > 40) continue;
    brandsOf.set(generic, [...(brandsOf.get(generic) ?? []), written(brand)]);
    branded.add(key);
  }
  const lines = new Map();
  for (const [key, name] of byFold) if (!branded.has(key)) lines.set(key, name);
  for (const [generic, names] of brandsOf)
    lines.set(generic.toLowerCase(), `${generic} (${names.sort().join(", ")})`);
  return [...lines.keys()].sort().map((key) => (kept.has(key) ? lines.get(key) : `${lines.get(key)}*`));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [conso, rel, released] = process.argv.slice(2);
  if (!conso || !rel || !/^\d{4}-\d\d-\d\d$/.test(released ?? "")) {
    console.error("usage: buildDrugNames.mjs <RXNCONSO.RRF> <RXNREL.RRF> <YYYY-MM-DD>");
    process.exit(64);
  }
  const read = (file) =>
    readFileSync(file, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split("|"));
  const rows = read(conso);
  // macOS's word list; its proper names start with a capital and aren't everyday words.
  const english = new Set(
    readFileSync("/usr/share/dict/words", "utf8")
      .split("\n")
      .filter((word) => /^[a-z]/.test(word)),
  );
  const names = drugNamesFrom(
    rows,
    english,
    read(rel).filter((row) => row[REL_NAME] === "tradename_of"),
  );
  writeFileSync(
    OUT,
    `# RxNorm Prescribable Content, ${released}\n# A * at the end: no single substance (a brand alone, or a combination).\n${names.join("\n")}\n`,
  );
  console.log(`${names.length} names`);
}
