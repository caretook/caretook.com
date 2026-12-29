#!/usr/bin/env node
// The supplement ingredient names (apps/web/app/lib/medications/data/supplementNames.txt), from the labels in
// the NIH Office of Dietary Supplements' Dietary Supplement Label Database (DSLD, CC0 1.0):
//   https://api.ods.od.nih.gov/dsld/s3/data/DSLD-full-database-CSV.zip
//
//   node scripts/data/buildSupplementNames.mjs <folder of the unpacked CSV files> <release date, YYYY-MM-DD> [out file]
//
// The download is large and stays out of the repo. A name counts the labels it is on, all its forms together
// ("organic Turmeric (rhizome) powder" is Turmeric), and the common ones are kept: what is on few labels is
// mostly typos and makers' own words. Blends, a food's nutrition rows and trademarks are left out.

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(
  new URL("../../apps/web/app/lib/medications/data/supplementNames.txt", import.meta.url),
);

/** The fewest labels a name is on to be kept. */
const LABELS_MIN = 60;

/** Rows of a food's nutrition table, and words that name no one ingredient. */
const NOT_NAMES =
  /\b(?:calories|carbohydrates?|carbs?|cholesterol|(?:saturated|trans|total|unsaturated|polyunsaturated|monounsaturated) fat|fat|sugars?|sodium|dietary fiber|(?:in)?soluble fiber|fiber|^protein$|total|other|added|blend|complex|matrix|formula|proprietary|mix(?:ture)?|mixed|ingredients?|enzymes|probiotics?|cultures?|support|system|less than|providing|standardi[sz]ed|contains?|from|with|and|or|per|active|various|certified|trace)\b/i;
/** How it was grown or made, before a name. */
const BEFORE =
  /^(?:(?:certified|organic|organically grown|natural|naturally occurring|wild|wildcrafted|wild crafted|raw|pure|purified|fresh|dried|whole|freeze[- ]dried|micronized|fermented|concentrated|hydrolyzed|elemental|chelated|buffered|high potency|pharmaceutical grade|vegan|food|cultivar|ultra pure|premium|free|supercritical|decaffeinated|deodorized|odorless|defatted)\s+)+/i;
/** The form it is in, after a name. */
const AFTER =
  /[\s,]+(?:(?:dry|dried|liquid|fluid|hydroalcoholic|supercritical|aqueous|water|alcohol|ethanolic|standardized|freeze[- ]dried|concentrated?|strong)\s+)*(?:extracts?|powders?|pwd|concentrates?|isolate|granules|juice|tincture|supercritical|fluidextract|homeopathic|dried|hydroethanolic|glycerite|ext\.?|usp)$/i;
/** The part of a plant or an animal, after its name. */
const PART =
  /\s+(?:roots?|rhizomes?|leaf|leaves|fruits?|seeds?|barks?|flowers?|flowering tops?|bulbs?|cloves?|herbs?|berry|berries|peels?|rinds?|stems?|stalks?|husks?|hulls?|aerial parts?|tops?|whole plant|plant|vegetable|tubers?|mushrooms?|mycelium|fruiting bod(?:y|ies)|sclerotium|resin|whole fruit|algae|sprouts?|beans?|gum|kernels?|skins?)$/i;
/** Makers' names, as words of a name; most others have a capital inside ("BioPerine"). */
const TRADEMARKS =
  /\b(?:sensoril|magtein|aquamin|suntheanine|meriva|ksm-?66|albion|traacs|cinnulin|pycnogenol|chromax|lactospore|setria|benfopure|benfoboost|benfomax|kaneka|fibersol|svetol|testofen|capsimax|bioperine|theracurmin|infinergy|nitrosigine|kre-alkalyn|quatrefolic|cognizin|pikatropin|dynamine|paradoxine|sustamine|ampiberry|leucoselect|bc30|calci-k|no3-t|niagen|neptune|bioenergy|advantra|q-sorb|ester-omega|peak atp|pomella|creapure|sunfiber|boswellin|gugulipid|cluster dextrin|phytosome)\b/i;
/** Everyday words, organs and fillers: a row that says one names no supplement a person would type. */
const TOO_PLAIN = new Set(
  (
    "energy water salt starch flavoring heart kidney liver spleen adrenal pancreas " +
    "parotid pituitary orchic thymus date gold tin " +
    // Said of several: black, cayenne or bell pepper, the last word left of a misread row.
    "pepper mushroom " +
    // Groups of bacteria, never one of them, and half of a name.
    "lactobacillus bifidobacterium sulfate"
  )
    .split(" ")
    .concat("distilled water", "vanilla flavor", "typical fatty acid profile", "grain alcohol")
    // Methylsulfonylmethane, spelled apart.
    .concat("methyl sulphonyl methane")
    // A trademark of 7-Keto DHEA, and a food's claim.
    .concat("7-keto", "complete protein")
    // Typos on too many labels for `isSlip` to tell from a name, as Banaba is one beside Banana.
    .concat("gingko biloba", "hawthorne", "diindolymethane", "oats"),
);
/** Common on labels under few enough spellings to miss, or worth keeping whatever the count. */
const ALWAYS = ["CoQ10", "Flaxseed", "L-Theanine", "MSM", "Thiamin"];

/** The rows of a CSV file, each its cells; a quoted cell may hold commas, doubled quotes and line ends. */
export function csvRows(text) {
  const rows = [];
  let [row, cell, quoted] = [[], "", false];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "," || c === "\n") {
      row.push(cell);
      cell = "";
      if (c === "\n") {
        rows.push(row);
        row = [];
      }
    } else if (c !== "\r") cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

/** Two spellings are one name where only spaces, hyphens, dots or capitals differ: "Co-Enzyme Q-10". */
const keyOf = (name) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The ingredient a label's row names, without its form; null where it is no one ingredient's name. */
export function plainName(printed, category = "") {
  if (category === "blend" || category === "TBD") return null;
  let name = printed
    .replace(/\s*[([{][^)\]}]*[)\]}]?/g, " ")
    .replace(/[™®*†‡]/g, "")
    // "Turmeric; Powder". Before a number it stands for a comma: "Beta 1;3-1;6 Glucans" is one name.
    .replace(/;(?!\s*\d).*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  for (let before = ""; before !== name;) {
    before = name;
    name = name.replace(BEFORE, "").replace(AFTER, "").trim();
  }
  // A strain's code: "Bacillus subtilis DE111".
  if (category === "bacteria") name = name.replace(/\s+(?:strain\b.*|\S*\d.*|[A-Z]{2,}.*)$/, "");
  if (name.length < 3 || name.length > 40 || name.split(" ").length > 4) return null;
  if (/[,:;%/+&"]|\d{3}|\d\s*(?:mg|mcg|g|iu)\b|^\W|^\d(?!-\p{L})/iu.test(name) || NOT_NAMES.test(name))
    return null;
  // "L. casei" is said in full on other labels.
  if (/^\p{L}\.\s/u.test(name) || TOO_PLAIN.has(name.toLowerCase())) return null;
  if (/\p{Ll}\p{Lu}/u.test(name.replace(/HCl\b/g, "")) || TRADEMARKS.test(name)) return null;
  return name;
}

/** One letter more, less or other: how a typo differs from its word. */
function oneOff(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let from = 0;
  while (from < a.length && a[from] === b[from]) from++;
  const [restA, restB] = [a.slice(from), b.slice(from)];
  return restA.slice(1) === restB.slice(1) || restA.slice(1) === restB || restA === restB.slice(1);
}
/** Labels a word must be on for each of a near one's for that to be its typo, or its other number ("Oranges"). */
const TYPO_TIMES = 8;

/** As Caretook writes a name: only its first word with a capital, but for letters, numbers and short forms. */
export const written = (name) =>
  name
    .split(" ")
    .map((word, i) => {
      const cased = /\d|^\p{L}$|^[\p{Lu}-]{2,5}$|HCl|^\p{L}-/u.test(word);
      if (i) return cased ? word : word.toLowerCase();
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");

/**
 * The names to keep, in the order of the alphabet. `rows`: each a label's id, the name it prints and its category.
 * `always`: names kept however few labels have them, spelled as given.
 */
export function supplementNamesFrom(rows, { always = ALWAYS, labelsMin = LABELS_MIN } = {}) {
  const found = new Map();
  for (const [label, printed, category] of rows) {
    const name = plainName(printed, category);
    if (!name) continue;
    const key = keyOf(name);
    const one = found.get(key) ?? found.set(key, { labels: new Set(), spelled: new Map() }).get(key);
    one.labels.add(label);
    one.spelled.set(name, (one.spelled.get(name) ?? 0) + 1);
  }
  const many = (key) => found.get(key)?.labels.size ?? 0;
  const common = [...found].filter(([, { labels }]) => labels.size >= labelsMin).map(([key]) => key);
  /** "Phosphorous" beside Phosphorus, "Carrots" beside Carrot; never "Leucine" beside L-Leucine, or a vitamin's letter. */
  const isSlip = (key) =>
    key.length > 5 &&
    !/\d|^vitamin/.test(key) &&
    common.some((other) => {
      // "Elderberries".
      if (key === other.replace(/y$/, "ies") && key !== other) return many(other) > many(key);
      if (other === key || other[0] !== key[0] || !oneOff(key, other)) return false;
      if (other === `l${key}` || key === `l${other}`) return false;
      const plural = other === `${key}s` || key === `${other}s`;
      return many(other) > many(key) * (plural ? 1 : TYPO_TIMES);
    });
  const kept = new Map(always.map((name) => [keyOf(name), name]));
  for (const [key, { labels, spelled }] of found) {
    if (labels.size < labelsMin || kept.has(key) || isSlip(key)) continue;
    const [name] = [...spelled].sort(([a, m], [b, n]) => n - m || (a < b ? -1 : 1))[0];
    // "Turmeric root" is Turmeric; "Grape seed", on more labels than Grape, is a name of its own.
    const whole = name.replace(PART, "");
    if (whole !== name && many(keyOf(whole)) >= labels.size) continue;
    kept.set(key, written(name));
  }
  // "L-Leucine" and Leucine are one: under two names a scan's looks would count apart. The bare one stays,
  // as the list of medicines has it.
  for (const [key, name] of [...kept]) {
    if (!/^L-/.test(name) || !kept.has(key.slice(1))) continue;
    kept.delete(always.includes(name) ? key.slice(1) : key);
  }
  return [...kept.values()].sort((a, b) => a.localeCompare(b, "en"));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [folder, released, out = OUT] = process.argv.slice(2);
  if (!folder || !/^\d{4}-\d\d-\d\d$/.test(released ?? "")) {
    console.error("usage: buildSupplementNames.mjs <CSV folder> <YYYY-MM-DD> [out file]");
    process.exit(64);
  }
  const rows = [];
  for (const file of readdirSync(folder).filter((name) => /^DietarySupplementFacts_\d+\.csv$/.test(name))) {
    const [head, ...body] = csvRows(readFileSync(join(folder, file), "utf8").replace(/^\uFEFF/, ""));
    const [id, name, category] = ["DSLD ID", "Ingredient", "DSLD Ingredient Categories"].map((column) => {
      const at = head.indexOf(column);
      if (at < 0) throw new Error(`${file} has no column "${column}"`);
      return at;
    });
    for (const row of body) if (row[name]) rows.push([row[id], row[name], row[category]]);
  }
  const names = supplementNamesFrom(rows);
  writeFileSync(
    out,
    `# NIH Office of Dietary Supplements, Dietary Supplement Label Database (DSLD), ${released}\n${names.join("\n")}\n`,
  );
  console.log(`${names.length} names of ${released}`);
}
