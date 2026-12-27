import type { MedicationType } from "../../db/schema/medications/medication";

// A scan's or paste's best guess at a medication's type, from what it read and
// where from. Every import asks here; none guesses for itself. A guess is shown
// before it is saved, and "can't tell" (null) is an answer: the type is optional.

/** What was read. Each part is left out where the source has none. */
export type TypeEvidence = {
  /** The printed lines of the label or the row itself. */
  words?: readonly string[];
  /** A prescription's number. */
  rxNumber?: string | null;
  /** A pharmacy's label names itself and, for a prescription, who prescribed it. */
  pharmacyName?: string | null;
  prescriberName?: string | null;
  /** A list's own heading over the row. */
  heading?: string | null;
  /** What the product's barcode says it is. */
  productType?: MedicationType | null;
  /** The medication's name. */
  name?: string | null;
};

/** Lower case, without accents, each run of anything else as one space. */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9℞]+/g, " ")
    .trim();

/** A package's own panel, which no advice names. */
const OTC_PANEL = /\bdrug facts\b/;
// "Sin receta" and "non-prescription" are tried before "receta" and "prescription".
const OTC = /\bover the counter\b|\botc\b|\bnon ?prescription\b|\bventa libre\b|\bsin receta\b/;
/** Advice on other medicines, in the row that names them or one beside it: a label breaks a sentence over rows. */
const ADVICE =
  /\b(?:ask|avoid|consult|check|tell|talk|do not|don t|not|never|may|taking|using|doctor|pharmacist|prescriber|physician|medicines|medications|drugs|products|relievers|remedies|evite|consulte|pregunte|hable|mientras|medico|farmaceutico|medicamentos|medicinas|productos|prohibida)\b/;
/** What makes the row's own words advice too, but says nothing in the row beside it ("No artificial colors"). */
const BESIDE_OTHERS =
  /\b(?:no|before|with|without|while|unless|other|any|some|including|antes|con|otr[oa]s?|cualquier)\b/;
const SUPPLEMENT =
  /\b(?:dietary|herbal|nutritional) supplement\b|\bsupplement facts\b|\bsuplemento (?:dietetico|alimenticio|nutricional)\b|\bdatos del suplemento\b/;
const PRESCRIPTION =
  /(?:\brx|℞) only\b|\bprescription only\b|\bfederal law prohibits\b|\bsolo con receta\b|\bventa bajo receta\b/;
/** What a heading may say more loosely than a label: it is over rows, not among a label's small print. */
const HEADING_SUPPLEMENT = /\bvitamins?\b|\bsupplements?\b|\bvitaminas?\b|\bsuplementos?\b/;
const HEADING_PRESCRIPTION = /\bprescriptions?\b|\bprescribed\b|\brecetad[oa]s?\b|\bcon receta\b/;

/** Whether a label's rows say what is in hand is sold over the counter, not that some other medicine is. */
const saysOtc = (rows: readonly string[]) =>
  rows.some(
    (row, at) =>
      OTC.test(row) &&
      !BESIDE_OTHERS.test(row) &&
      !ADVICE.test(rows.slice(Math.max(0, at - 1), at + 2).join(" ")),
  );

/** The one type the words say; null when they say none, or two. */
function said(words: readonly string[], heading = false): MedicationType | null {
  const rows = words.map(fold);
  const text = rows.join(" \n ");
  const types: MedicationType[] = [];
  if (OTC_PANEL.test(text) || (heading ? OTC.test(text) : saysOtc(rows))) types.push("otc");
  if (SUPPLEMENT.test(text) || (heading && HEADING_SUPPLEMENT.test(text))) types.push("supplement");
  if (PRESCRIPTION.test(text) || (heading && !types.includes("otc") && HEADING_PRESCRIPTION.test(text)))
    types.push("prescription");
  return types.length === 1 ? types[0]! : null;
}

/**
 * Names that are only ever a vitamin or supplement, and names only ever sold by
 * prescription (in the US), each as a folded name starts. Short on purpose: a
 * name sold both ways (aspirin, ibuprofen, omeprazole, calcium, magnesium,
 * insulin) is on neither, so it guesses nothing on its own.
 */
const SUPPLEMENT_NAMES = [
  "vitamin",
  "multivitamin",
  "multi vitamin",
  "fish oil",
  "omega 3",
  "probiotic",
  "melatonin",
  "glucosamine",
  "chondroitin",
  "coq10",
  "coenzyme q10",
  "biotin",
  "turmeric",
  "lutein",
  "flaxseed",
  "collagen",
  "elderberry",
  "echinacea",
  "ginkgo",
];
const PRESCRIPTION_NAMES = [
  "alprazolam",
  "amlodipine",
  "amoxicillin",
  "apixaban",
  "atorvastatin",
  "carbidopa",
  "carvedilol",
  "citalopram",
  "clopidogrel",
  "digoxin",
  "donepezil",
  "escitalopram",
  "furosemide",
  "gabapentin",
  "glipizide",
  "hydrochlorothiazide",
  "levothyroxine",
  "lisinopril",
  "lorazepam",
  "losartan",
  "memantine",
  "metformin",
  "metoprolol",
  "montelukast",
  "pantoprazole",
  "prednisone",
  "quetiapine",
  "rivaroxaban",
  "rosuvastatin",
  "sertraline",
  "simvastatin",
  "spironolactone",
  "tamsulosin",
  "tramadol",
  "trazodone",
  "warfarin",
  "zolpidem",
];
const starts = (name: string, list: readonly string[]) =>
  list.some((entry) => name === entry || name.startsWith(`${entry} `));

/**
 * The type, by the first of these that says one: the words read; a prescription
 * number, or a pharmacy's label with a prescriber (over "over the counter" too, but for a
 * package's own facts: a dispensed label says it of other medicines); the list's heading over the
 * row; the product's barcode; a name that is only ever one type. Else null.
 */
export function guessMedicationType(read: TypeEvidence): MedicationType | null {
  const words = read.words ?? [];
  const fromWords = said(words);
  const dispensed = !!(read.rxNumber?.trim() || (read.pharmacyName?.trim() && read.prescriberName?.trim()));
  const loose = fromWords === "otc" && !words.some((row) => OTC_PANEL.test(fold(row)));
  if (fromWords && !(dispensed && loose)) return fromWords;
  if (dispensed) return "prescription";
  const fromHeading = read.heading ? said([read.heading], true) : null;
  if (fromHeading) return fromHeading;
  if (read.productType) return read.productType;
  const name = fold(read.name ?? "");
  if (!name) return null;
  if (starts(name, SUPPLEMENT_NAMES)) return "supplement";
  return starts(name, PRESCRIPTION_NAMES) ? "prescription" : null;
}
