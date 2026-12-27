import { SPECIALTY_WORDS } from "../providers/specialtyWords";
import { foldSearchText } from "../search/search";
import { allergyClassMembers } from "./allergyClasses";

// What stands under a page's part that lists no medicines, where that part opens the page after a medicine
// list's. The line may be the part's own, or the end of the medicine the page's end cut off ("Per sliding
// scale" under "Allergies"). No list of what directions say is ever whole, so it is asked the other way round:
// a line is the part's own only where every word of it is known to be. Any other line is the medicine's to lose.

/** The parts whose own lines can be told: any other's never are. */
export type PartKind = "allergies" | "conditions" | "appointments" | "other";

const set = (...lists: string[]) => new Set(lists.join(" ").split(" "));

const NOTHING = "no none known nkda nka nkfa my drug food environmental other and or";
const ALLERGENS =
  "allergy latex peanut nut tree shellfish shrimp fish egg milk dairy lactose soy wheat gluten sesame strawberry " +
  "banana kiwi pollen ragweed grass dust mite mold cat dog dander bee wasp sting venom insect adhesive tape iodine " +
  "contrast dye nickel fragrance perfume penicillin pcn sulfa codeine antibiotic seasonal natural hay avocado melon tomato " +
  "citrus mango pineapple corn chocolate cinnamon mustard garlic pork beef wool feather steri strip bandage silicone " +
  "rubber detergent soap ivy oak crab lobster scallop almond cashew walnut pecan pistachio hazelnut oat barley rye " +
  "red yellow blue";
const REACTIONS =
  "reaction rash hive itching itchy itch swelling anaphylaxis anaphylactic nausea vomiting diarrhea cough wheezing " +
  "angioedema redness blister dizziness headache fainting confusion drowsiness upset stomach mild moderate severe " +
  "severity unknown intolerance sensitivity of the lip face tongue throat difficulty trouble breathing skin irritation " +
  "peeling dermatitis contact shortness breath sneezing runny nose watery eye congestion closing swollen welt burning " +
  "flushing fever noted reported since childhood onset";
const CONDITIONS =
  "hypertension hypotension diabetes mellitus prediabetes hyperlipidemia hypercholesterolemia high low blood " +
  "pressure cholesterol sugar heart failure disease attack congestive coronary artery atrial fibrillation afib chf " +
  "cad copd ckd gerd asthma emphysema bronchitis pneumonia arthritis osteoarthritis rheumatoid osteoporosis " +
  "osteopenia gout anemia thyroid hypothyroidism hyperthyroidism dementia alzheimer alzheimers parkinson parkinsons " +
  "stroke epilepsy seizure migraine depression anxiety insomnia glaucoma cataract cancer obesity neuropathy " +
  "psoriasis eczema chronic kidney liver lung sleep apnea acid reflux benign prostatic hyperplasia macular " +
  "degeneration peripheral vascular";
const MONTHS =
  "january february march april may june july august september october november december jan feb mar apr jun jul aug " +
  "sep sept oct nov dec";
const MEETING =
  "appointment visit follow up followup checkup annual physical exam md do np pa clinic office with at on am pm " +
  "monday tuesday wednesday thursday friday saturday sunday mon tue wed thu fri sat sun";

const ALLERGEN_WORDS = set(ALLERGENS);
const ALLERGY_WORDS = set(NOTHING, ALLERGENS, REACTIONS);
const CONDITION_WORDS = set("no none known and or", CONDITIONS);
const MONTH_WORDS = set(MONTHS);
const MEETING_WORDS = set(
  MONTHS,
  MEETING,
  SPECIALTY_WORDS.filter((word) => /^\p{L}+$/u.test(word)).join(" "),
);

const holds = (known: ReadonlySet<string>, word: string) =>
  [word, word.replace(/s$/, ""), word.replace(/es$/, ""), word.replace(/ies$/, "y")].some((one) =>
    known.has(one),
  );

/** Whether a word is one of a condition's name. */
export const isConditionWord = (word: string) => holds(CONDITION_WORDS, word);

/** Which of these a part's heading opens. */
export const partKind = (heading: string): PartKind =>
  /^\W*(?:my |your |his |her |drug |food |medication |medicine |known )*(?:allerg|intoleranc|adverse)/i.test(
    heading,
  )
    ? "allergies"
    : /\b(?:conditions?|problems?|diagnos[ei]s|(?:medical|health) history)\b/i.test(heading)
      ? "conditions"
      : /\bappointments?\b/i.test(heading)
        ? "appointments"
        : "other";

/** A kind of medicine that takes more than one word to say. */
const LONG_KIND = /\b(?:ace[- ]?inhibitors?|angiotensin (?:ii |2 )?receptor blockers?)\b/g;
/** "Type 2 diabetes", "stage 3 kidney disease": the number is the condition's. */
const STAGE = /\b(?:type|stage) [1-5][ab]?\b/g;
/** A doctor, by the title and up to three names written large. */
const DOCTOR = /(?<![\p{L}])Dra?\.?((?:\s+\p{Lu}[\p{L}'’-]*){1,3})/u;
/** A day of a month: "Monday at 9" alone may be when a medicine is taken. */
const DAY = /(?<![\p{L}])(\p{L}{3,9})\.? \d{1,2}(?:st|nd|rd|th)?(?![\d:])/u;

const wordsOf = (text: string) => text.match(/[\p{L}\p{N}]+/gu) ?? [];

/** Under the allergies' name, a line that says there is none. */
const NONE_KNOWN =
  /^\W*(?:none(?: known| reported)?|no known(?: (?:drug|food))?(?: allergies)?|nkda|nka|nkfa)\W*$/i;
export const isNoneKnown = (line: string) => NONE_KNOWN.test(line);
/** Whether a word is a thing people are allergic to, and no medicine by its name alone. */
export const isAllergenWord = (word: string) => holds(ALLERGEN_WORDS, word);
/** Under an allergy, a line that goes on to say what it does. */
const REACTION_LABEL = /^\W*(?:reactions?|severity)\s*:\s*\p{L}/iu;

/**
 * Whether a line under the allergies' name is one whole: it opens with what someone is allergic to, or says there is
 * none. "or codeine", "no aspirin", "cough" and "Codeine and" may be the end of something else.
 */
export function isWholeAllergy(line: string, isMedicine: (word: string) => boolean): boolean {
  if (NONE_KNOWN.test(line)) return true;
  if (!isPartsOwn("allergies", line, isMedicine)) return false;
  const all = wordsOf(foldSearchText(line).replace(LONG_KIND, " statins "));
  return (
    !/^(?:and|or|no|other|of|the)$/.test(all.at(-1)!) &&
    (REACTION_LABEL.test(line) ||
      holds(ALLERGEN_WORDS, all[0]!) ||
      isMedicine(all[0]!) ||
      allergyClassMembers(all[0]!).size > 0)
  );
}

/** Whether every word of a line is known to be such a part's own. `isMedicine`: a listed medicine's name. */
export function isPartsOwn(kind: PartKind, line: string, isMedicine: (word: string) => boolean): boolean {
  const said = foldSearchText(line);
  if (!/\p{L}{2}/u.test(said)) return false;
  if (kind === "allergies")
    return wordsOf(said.replace(LONG_KIND, " ")).every(
      (word) =>
        /^\p{L}+$/u.test(word) &&
        (holds(ALLERGY_WORDS, word) || isMedicine(word) || allergyClassMembers(word).size > 0),
    );
  if (kind === "conditions")
    return wordsOf(said.replace(STAGE, " ")).every((word) => holds(CONDITION_WORDS, word));
  if (kind === "appointments") {
    const month = DAY.exec(said)?.[1];
    if (!month || !MONTH_WORDS.has(month)) return false;
    const doctor = wordsOf(foldSearchText(DOCTOR.exec(line)?.[1] ?? "")).filter((name) => !isMedicine(name));
    return wordsOf(said).every(
      (word) =>
        /^\d+(?:st|nd|rd|th)?$/.test(word) ||
        /^dra?$/.test(word) ||
        doctor.includes(word) ||
        holds(MEETING_WORDS, word),
    );
  }
  return false;
}
