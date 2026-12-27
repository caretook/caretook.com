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

const NOTHING = "no none known nkda nka drug food environmental other and or";
const ALLERGENS =
  "allergy latex peanut nut tree shellfish shrimp fish egg milk dairy lactose soy wheat gluten sesame strawberry " +
  "banana kiwi pollen ragweed grass dust mite mold cat dog dander bee wasp sting venom insect adhesive tape iodine " +
  "contrast dye nickel fragrance perfume penicillin pcn sulfa codeine";
const REACTIONS =
  "reaction rash hive itching itchy itch swelling anaphylaxis anaphylactic nausea vomiting diarrhea cough wheezing " +
  "angioedema redness blister dizziness headache fainting mild moderate severe unknown intolerance sensitivity";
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

/** Which of these a part's heading opens. */
export const partKind = (heading: string): PartKind =>
  /^\W*(?:drug |food |medication |known )*(?:allerg|intoleranc|adverse)/i.test(heading)
    ? "allergies"
    : /\b(?:conditions?|problems?|diagnos[ei]s|(?:medical|health) history)\b/i.test(heading)
      ? "conditions"
      : /\bappointments?\b/i.test(heading)
        ? "appointments"
        : "other";

/** A kind of medicine that takes more than one word to say. */
const LONG_KIND = /\b(?:ace[- ]?inhibitors?|angiotensin (?:ii |2 )?receptor blockers?)\b/g;
/** "Statins - muscle pain": what someone gets of the medicine named before it. */
const LONG_REACTION = /(?<=\p{L}\W+)muscle (?:pain|aches?)\b/gu;
/** "Type 2 diabetes", "stage 3 kidney disease": the number is the condition's. */
const STAGE = /\b(?:type|stage) [1-5][ab]?\b/g;
/** A doctor, by the title and up to three names written large. */
const DOCTOR = /(?<![\p{L}])Dra?\.?((?:\s+\p{Lu}[\p{L}'’-]*){1,3})/u;
/** A day of a month: "Monday at 9" alone may be when a medicine is taken. */
const DAY = /(?<![\p{L}])(\p{L}{3,9})\.? \d{1,2}(?:st|nd|rd|th)?(?![\d:])/u;

const wordsOf = (text: string) => text.match(/[\p{L}\p{N}]+/gu) ?? [];

/** Whether every word of a line is known to be such a part's own. `isMedicine`: a listed medicine's name. */
export function isPartsOwn(kind: PartKind, line: string, isMedicine: (word: string) => boolean): boolean {
  const said = foldSearchText(line);
  if (!/\p{L}{2}/u.test(said)) return false;
  if (kind === "allergies")
    return wordsOf(said.replace(LONG_KIND, " ").replace(LONG_REACTION, " ")).every(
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

const ALLERGEN_WORDS = set(ALLERGENS, "nkda nka");

/** Whether a line says what someone is allergic to and nothing else: a reaction alone may be a medicine's use. */
export const isAllergy = (line: string, isMedicine: (word: string) => boolean): boolean =>
  isPartsOwn("allergies", line, isMedicine) &&
  (allergyClassMembers(line).size > 0 ||
    wordsOf(foldSearchText(line)).some((word) => holds(ALLERGEN_WORDS, word) || isMedicine(word)));
