// Phrase searches over titles with hyphenated words, run against both the
// device's full-text search and Postgres. All titles are fictional.

const HYPHENATED = "Dentist follow-up visit";
const SPACED = "Dentist follow up visit";
const LATER = "Dentist visit for a follow-up";
const REORDERED = "Follow-up with the dentist";
const BETWEEN = "Dentist cancelled follow up visit";
const TWO = "Dentist follow-up x-ray booked";
const XRAY = "Left knee x-ray";
const DIZZY = "Morning dizzy-spell log";
const ON_CALL = "Nurse on-call rota";
const IN_LAW = "Lunch with mother-in-law Petra";
const COVID = "Pharmacy covid-19 shot";
const EXTRA = "Left sore knee";
// What a phrase's stop words (or words starting like one) must not let in.
const BREATH = "Short of breath";
const BREATH_BOUTS = "Short bouts of breath";
const BREATH_DEEP = "Short of deep breath";
const CAFFEINE = "Caffeine withdrawal";
const CAFFEINE_HEADACHE = "Caffeine headache withdrawal";
const CAFFEINE_COMPOUND = "Caffeine withdrawal-symptom list";
const NURSE_BETWEEN = "Nurse took on call rota";
const CHART = "Chart up-to-date again";
const CHART_BETWEEN = "Chart kept up to date";
const SHELF = "Bought off-the-shelf-brace today";

export const PHRASE_TITLES = [
  HYPHENATED,
  SPACED,
  LATER,
  REORDERED,
  BETWEEN,
  TWO,
  XRAY,
  DIZZY,
  ON_CALL,
  IN_LAW,
  COVID,
  EXTRA,
  BREATH,
  BREATH_BOUTS,
  BREATH_DEEP,
  CAFFEINE,
  CAFFEINE_HEADACHE,
  CAFFEINE_COMPOUND,
  NURSE_BETWEEN,
  CHART,
  CHART_BETWEEN,
  SHELF,
];

/** A search and the titles it finds. `serverFinds`: a known, accepted difference on Postgres. */
export type PhraseCase = { q: string; finds: string[]; serverFinds?: string[] };

export const PHRASE_CASES: PhraseCase[] = [
  // At the end, in the middle and at the start of a phrase, typed either way.
  { q: '"dentist follow-up"', finds: [HYPHENATED, SPACED, TWO] },
  { q: '"dentist follow up"', finds: [HYPHENATED, SPACED, TWO] },
  { q: '"dentist follow-up visit"', finds: [HYPHENATED, SPACED] },
  { q: '"dentist follow up visit"', finds: [HYPHENATED, SPACED] },
  { q: '"follow-up visit"', finds: [HYPHENATED, SPACED, BETWEEN] },
  // A phrase ending inside a hyphenated word.
  { q: '"dentist follow"', finds: [HYPHENATED, SPACED, TWO] },
  // Two hyphenated words.
  { q: '"follow-up x-ray"', finds: [TWO] },
  { q: '"dentist follow-up x-ray booked"', finds: [TWO] },
  { q: '"dentist follow up x ray booked"', finds: [TWO] },
  // On its own, quoted or not.
  { q: "x-ray", finds: [TWO, XRAY] },
  { q: "x-ra", finds: [TWO, XRAY] },
  { q: '"x-ray"', finds: [TWO, XRAY] },
  { q: '"follow-up"', finds: [HYPHENATED, SPACED, LATER, REORDERED, BETWEEN, TWO] },
  // Typed unquoted, joined to the word before.
  { q: "dentist-foll", finds: [HYPHENATED, SPACED, TWO] },
  // Postgres doesn't index the stop word "up", so a part of it finds nothing there, hyphens or not.
  { q: "dentist-follow-u", finds: [HYPHENATED, SPACED, TWO], serverFinds: [] },
  // Excluded.
  { q: 'dentist -"dentist follow-up"', finds: [LATER, REORDERED, BETWEEN] },
  { q: 'dentist -"dentist follow up"', finds: [LATER, REORDERED, BETWEEN] },
  { q: 'knee -"knee x-ray"', finds: [EXTRA] },
  // A first part that stems, is a stop word, or joins more than two; a number.
  { q: '"morning dizzy spell"', finds: [DIZZY] },
  { q: '"nurse on call"', finds: [ON_CALL] },
  { q: '"nurse on-call rota"', finds: [ON_CALL] },
  { q: '"with mother in law petra"', finds: [IN_LAW] },
  { q: '"lunch with mother-in-law"', finds: [IN_LAW] },
  { q: "covid-19", finds: [COVID] },
  { q: '"pharmacy covid-19 shot"', finds: [COVID] },
  // Stop words, and words starting like one, leave no gap another word fits in.
  { q: '"short of breath"', finds: [BREATH] },
  { q: 'breath -"short of breath"', finds: [BREATH_BOUTS, BREATH_DEEP] },
  { q: '"short of-breath"', finds: [BREATH] },
  { q: '"caffeine withdrawal"', finds: [CAFFEINE, CAFFEINE_COMPOUND] },
  { q: 'caffeine -"caffeine withdrawal"', finds: [CAFFEINE_HEADACHE] },
  { q: 'nurse -"nurse on-call"', finds: [NURSE_BETWEEN] },
  { q: 'nurse -"nurse on call"', finds: [NURSE_BETWEEN] },
  { q: '"chart up to date"', finds: [CHART] },
  { q: '"chart up-to-date again"', finds: [CHART] },
  { q: 'chart -"chart up-to-date"', finds: [CHART_BETWEEN] },
  { q: '"bought off-the-shelf-brace today"', finds: [SHELF] },
  // In order, and with no other word between.
  { q: '"follow-up dentist"', finds: [] },
  { q: '"left knee"', finds: [XRAY] },
  { q: '"left knee x-ray"', finds: [XRAY] },
];
