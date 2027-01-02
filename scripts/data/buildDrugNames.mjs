#!/usr/bin/env node
// The long list of medicine names (apps/web/app/lib/medications/data/drugNames.txt),
// from RxNorm's Prescribable Content (public domain, monthly):
//   https://www.nlm.nih.gov/research/umls/rxnorm/docs/prescribe.html
//
//   node scripts/data/buildDrugNames.mjs <RXNCONSO.RRF> <RXNREL.RRF> <release date, YYYY-MM-DD> \
//     <product.txt> <its download's date>
//
// product.txt is the FDA's National Drug Code Directory (public domain), which says how each product is sold:
//   https://www.accessdata.fda.gov/cder/ndctext.zip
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
//
// An ingredient RxNorm names as no US label does ("ursodeoxycholate") goes by its
// label's name, its own in the brackets: "Ursodiol (Urso, Ursodeoxycholate)" (`labelNames`).
//
// After a name stands how it is sold (`saleMarks`): "Acetaminophen:Or". A brand with no mark is sold as its generic
// is; a name with none anywhere is one the FDA's directory doesn't have.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../../apps/web/app/lib/medications/data/drugNames.txt", import.meta.url));

/** RXNCONSO's columns. */
const [ID, SOURCE, TYPE, NAME, SUPPRESSED] = [0, 11, 12, 14, 16];
/** RXNREL's: the second is the first's brand where the relation is "tradename_of", its exact ingredient where "form_of". */
const [REL_OF, REL_BRAND, REL_NAME] = [0, 4, 7];

/** Ingredients that are words of directions or of other names, never a medicine's whole name on a label. */
const NOT_NAMES = new Set(
  (
    "air alcohol calcium chloride citrate copper ethanol glucose gold honey ice iodine iron magnesium oxygen " +
    "petrolatum phosphate potassium salicylate silver sodium starch succinate sucrose sulfate sulfur tartrate " +
    "water wax zinc acetate carbonate nitrate bitartrate docosahexaenoate eicosapentaenoate hypochlorite lactate " +
    "linoleate monofluorophosphate phenylacetate pyruvate thiosulfate benzoate"
  ).split(" "),
);
/** What a lab report names as a test: to a scan a blood protein is no medicine, its brands are. */
const LAB_TESTS =
  /^(?:alpha 1-antitrypsin|antithrombin iii|fibrinogen|immunoglobulin g|plasminogen|protein c|prothrombin|von willebrand factor)$/i;
const NOT_TAKEN =
  /allergenic|pollen|\bsmut\b|\bdander\b|\bfeather|\bvenom\b|\bmold\b|extract|\bcopolymer|\bacrylate|\bPEG-|\bpreparation\b|\bcation\b|homeopath|\bvirus$|\ballograft\b|\btissue\b/i;

/** A mix of more things than this is nobody's generic name. */
const MOST_PARTS = 3;
/** product.txt's columns. */
const [SOLD_AS, BRAND, GENERIC, CATEGORY, SUBSTANCES] = [2, 3, 5, 10, 13];
const SOLD = {
  "HUMAN PRESCRIPTION DRUG": "r",
  "HUMAN OTC DRUG": "o",
  VACCINE: "r",
  "PLASMA DERIVATIVE": "r",
  "CELLULAR THERAPY": "r",
};
/** A type fewer of a name's products have than this is said in a small letter: loratadine, 373 to 2. */
const COMMON_SHARE = 0.03;
const SALTS = new Set(
  (
    "hydrochloride hcl sodium potassium calcium sulfate tartrate succinate maleate acetate citrate phosphate " +
    "besylate mesylate fumarate bromide chloride hydrobromide"
  ).split(" "),
);
const NO_SUBSTANCE = new Set([...SALTS, "anhydrous", "monohydrate", "dihydrate", "medoxomil"]);
const wordsIn = (name) => name.toLowerCase().match(/[a-z0-9]+/g) ?? [];

/**
 * How a name is sold, from product.txt's rows: "r" by prescription, "o" over the counter, both where products of both
 * kinds have it, a capital where it is common; "" where none has it. A product counts once for a name: it is called
 * so, with a salt after it or not, or that is what is in it, whatever the order. Of several names: all their products.
 */
export function saleMarks(products) {
  /** By name, and by what is in it: the products, each by its place. */
  const [named, holding] = [new Map(), new Map()];
  const put = (map, key, at) => {
    if (key) map.set(key, (map.get(key) ?? new Set()).add(at));
  };
  /** A substance as it is, then without each salt at its end; never without its first word, which a mineral is. */
  const forms = (name, salts = NO_SUBSTANCE) => {
    const words = wordsIn(name);
    const all = [words.join(" ")];
    while (words.length > 1 && salts.has(words.at(-1))) {
      words.pop();
      all.push(words.join(" "));
    }
    return all;
  };
  const together = (parts) => [...new Set(parts)].sort().join("|");
  /** Every way to say what is in a product, each part in one of its forms. */
  const waysOf = (substances) =>
    substances.reduce((ways, one) => ways.flatMap((way) => forms(one).map((form) => [...way, form])), [[]]);
  for (const [at, row] of products.entries()) {
    // Homeopathic products put odd substances over the counter.
    if (!SOLD[row[SOLD_AS]] || /homeopathic/i.test(row[CATEGORY] ?? "")) continue;
    const substances = (row[SUBSTANCES] ?? "").split(";").filter((one) => one.trim());
    for (const name of [row[BRAND], row[GENERIC], ...(substances.length === 1 ? substances : [])]) {
      for (const form of forms(name ?? "", SALTS)) put(named, form, at);
    }
    if (substances.length <= MOST_PARTS)
      for (const way of waysOf(substances)) put(holding, together(way), at);
  }
  return (...names) => {
    const found = new Set(
      names.flatMap((name) => [
        ...(named.get(wordsIn(name).join(" ")) ?? []),
        ...(holding.get(together(name.split("-").map((part) => wordsIn(part).join(" ")))) ?? []),
      ]),
    );
    const counts = { r: 0, o: 0 };
    for (const at of found) counts[SOLD[products[at][SOLD_AS]]]++;
    const least = COMMON_SHARE * found.size;
    return ["r", "o"]
      .filter((sold) => counts[sold])
      .map((sold) => (counts[sold] >= least ? sold.toUpperCase() : sold))
      .join("");
  };
}

/**
 * What US labels call an ingredient that RxNorm names otherwise, by RxNorm's name: one of its exact ingredients that
 * is another word for it ("ursodiol" of "ursodeoxycholate") or its acid ("valproic acid" of "valproate"), never a salt
 * or a maker's version, where more of the directory's products go by it. Of several, the most used.
 */
export function labelNames(rows, relations, products) {
  const used = new Map();
  for (const row of products) {
    const words = wordsIn(row[GENERIC] ?? "");
    while (words.length > 1 && SALTS.has(words.at(-1))) words.pop();
    const name = words.join(" ");
    used.set(name, (used.get(name) ?? 0) + 1);
  }
  const named = (type) =>
    new Map(
      rows
        .filter((row) => row[SOURCE] === "RXNORM" && row[SUPPRESSED] === "N" && row[TYPE] === type)
        .map((row) => [row[ID], row[NAME]]),
    );
  const [ingredients, exact] = [named("IN"), named("PIN")];
  const found = new Map();
  for (const row of relations) {
    const [name, label] = [ingredients.get(row[REL_OF]), exact.get(row[REL_BRAND])];
    if (row[REL_NAME] !== "form_of" || !name || !label) continue;
    const words = wordsIn(label);
    if (NOT_NAMES.has(name) || /[^a-z]/i.test(name) || !/^[a-z]+(?: acid)?$/i.test(label)) continue;
    const uses = used.get(words.join(" ")) ?? 0;
    if (uses > (found.get(name)?.uses ?? used.get(name.toLowerCase()) ?? 0)) found.set(name, { label, uses });
  }
  return new Map([...found].map(([name, { label }]) => [name, label]));
}

/**
 * The names to keep from RXNCONSO's rows, a line each. `englishWords`: everyday words, lower case. `relations`:
 * RXNREL's rows, which put each brand after its ingredient or ingredients; without them every name is bare.
 * `saleOf`: how a name is sold (`saleMarks`). `labels`: an ingredient's name on labels (`labelNames`).
 */
export function drugNamesFrom(
  rxRows,
  englishWords = new Set(),
  relations = [],
  saleOf = () => "",
  labels = new Map(),
) {
  let rows = rxRows;
  const marked = (name, mark = saleOf(name)) => (mark ? `${name}:${mark}` : name);
  const byType = (type) => [
    ...new Set(
      rows
        .filter((row) => row[SOURCE] === "RXNORM" && row[SUPPRESSED] === "N" && row[TYPE] === type)
        .map((row) => row[NAME]),
    ),
  ];
  // What a prescribable drug holds: "lisinopril 10 MG Oral Tablet", "0.4 ML adalimumab …", each part of a combination.
  // A drug may say its exact part ("alendronic acid 10 MG Oral Tablet"), where its form says the ingredient
  // ("alendronate Oral Tablet").
  const given = new Set();
  for (const drug of [...byType("SCD"), ...byType("SCDF")])
    for (const part of drug.split(" / ")) {
      const words = part
        .replace(/^(?:[\d.]+ (?:HR|ML|ACTUAT|DAY) )+/i, "")
        .toLowerCase()
        .split(" ");
      for (let n = 1; n < words.length; n++) given.add(words.slice(0, n).join(" "));
    }
  // By its label's name from here on, where a prescribable drug says that too.
  const relabelled = new Map([...labels].filter(([, label]) => given.has(label.toLowerCase())));
  rows = rows.map((row) =>
    row[TYPE] === "IN" && relabelled.has(row[NAME]) ? row.with(NAME, relabelled.get(row[NAME])) : row,
  );
  const plain = (name) =>
    name.length >= 3 && name.length <= 40 && !/[()[\],;%]|^\W|\d{3}/.test(name) && !NOT_TAKEN.test(name);
  const ingredients = byType("IN").filter(
    (name) =>
      plain(name) &&
      given.has(name.toLowerCase()) &&
      !NOT_NAMES.has(name.toLowerCase()) &&
      !LAB_TESTS.test(name),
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
    // Too long a mix, or a name: its brand stays a name alone.
    if (parts.length > MOST_PARTS || generic.length > 40) continue;
    brandsOf.set(generic, [...(brandsOf.get(generic) ?? []), written(brand)]);
    branded.add(key);
  }
  // RxNorm's own name stands with the brands: a name to know it by.
  for (const [name, label] of relabelled) {
    if (!kept.has(label.toLowerCase())) continue;
    const generic = byFold.get(label.toLowerCase());
    brandsOf.set(generic, [...(brandsOf.get(generic) ?? []), written(name)]);
  }
  const lines = new Map();
  for (const [key, name] of byFold) if (!branded.has(key)) lines.set(key, marked(name));
  for (const [generic, names] of brandsOf) {
    // What a brand of it is sold as, it is: the directory may write the generic another way.
    const own = saleOf(generic, ...names);
    const brands = names.sort().map((name) => marked(name, saleOf(name) === own ? "" : saleOf(name)));
    lines.set(generic.toLowerCase(), `${marked(generic, own)} (${brands.join(", ")})`);
  }
  return [...lines.keys()].sort().map((key) => (kept.has(key) ? lines.get(key) : `${lines.get(key)}*`));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [conso, rel, released, products, downloaded] = process.argv.slice(2);
  const isDay = (day) => /^\d{4}-\d\d-\d\d$/.test(day ?? "");
  if (!conso || !rel || !isDay(released) || !products || !isDay(downloaded)) {
    console.error(
      "usage: buildDrugNames.mjs <RXNCONSO.RRF> <RXNREL.RRF> <YYYY-MM-DD> <product.txt> <YYYY-MM-DD>",
    );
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
  const relations = read(rel).filter((row) => ["tradename_of", "form_of"].includes(row[REL_NAME]));
  const directory = new TextDecoder("windows-1252")
    .decode(readFileSync(products))
    .split(/\r?\n/)
    .map((line) => line.split("\t"));
  const labels = labelNames(rows, relations, directory);
  const names = drugNamesFrom(rows, english, relations, saleMarks(directory), labels);
  writeFileSync(
    OUT,
    [
      `# RxNorm Prescribable Content, ${released}; how each is sold: FDA National Drug Code Directory, ${downloaded}`,
      "# A * at the end: no single substance (a brand alone, or a combination).",
      "# After a name, how its products are sold: R by prescription, O over the counter. A small letter: under",
      `# ${COMMON_SHARE * 100}% of them. A brand with no mark is sold as its generic is; a name with none at all is not in the directory.`,
      ...names,
      "",
    ].join("\n"),
  );
  console.log(`${names.length} names`);
}
