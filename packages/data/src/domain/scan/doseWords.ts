import { foldSearchText } from "../search/search";
import { DIRECTIONS_WORDS, HANDLING_CAUTION } from "./directionsWords";
import { isReasonWord } from "./forWhom";

// Directions are sure only when every word and number in them belongs to a known way of saying a dose. What is left
// over ("at bedtime 6/1", "Take 1 tablet daily?", "0.075 mg - 1 tablet daily") may be another dose, a day or a doubt
// someone wrote: the person looks. The rule asks what is known, never which slips there are.

const COUNT = "(?:\\d+(?:[.,]\\d+)?(?:[ -]\\d\\/\\d)?|\\d\\/\\d)";
/** One amount, or from one to another: "1", "1 1/2", "4-6", "1 to 2", "one (1)". */
const AMOUNT = `(?<![\\d.,/:#$-])${COUNT}(?:\\s*(?:-|to|or|a|o|y)\\s*${COUNT})?(?![\\d/:])`;
const FORM =
  "tab(?:let)?s?|cap(?:sule|let)?s?|pills?|softgels?|gummy|gummies|gels?|puffs?|inhalations?|sprays?|squirts?|pumps?|drops?|gtts?|" +
  "patch(?:es)?|units?|iu|u|ml|mls|cc|l|oz|ounces?|cups?|mcg|ug|mg|g|gm|grams?|meq|teaspoon(?:ful)?s?|tsp|tablespoon(?:ful)?s?|tbsp|" +
  "lozenges?|syringes?|scoops?|packets?|sachets?|vials?|ampules?|pens?|applications?|applicator(?:ful)?s?|cap(?:ful)s?|" +
  "suppository|suppositories|doses?|pieces?|inch(?:es)?|cm|strips?|sticks?|films?|rings?|injections?|nebs?|nebules?|glass(?:es)?|" +
  "tabletas?|capsulas?|pastillas?|comprimidos?|grageas?|gotas?|inhalacion(?:es)?|disparos?|parches?|unidad(?:es)?|" +
  "cucharad(?:it)?as?|sobres?|supositorios?|ampollas?|dosis|vasos?|aplicacion(?:es)?";
/** What may stand between a count and its form: "2 oral tablets", "1 small amount", "1 full glass". */
const KIND = "oral|small|full|whole|half|big|level|chewable|soft|extra|mas|more|of|a";
const SPAN =
  "h|hrs?|hours?|min|mins|minutes?|d|days?|wks?|weeks?|months?|nights?|horas?|minutos?|dias?|semanas?|mes|meses|noches";
/** A number and what makes it a dose, a time or a limit. Each is taken out whole; no number may be left. */
const NUMBERED = [
  // "(10 mg total)" and "1 tablet (20 mg)": the amount said again.
  `${AMOUNT}[\\s-]*(?:(?:${KIND})\\s+){0,2}(?:${FORM})(?:\\(e?s\\))?(?![\\p{L}\\d])`,
  // "3 times", "2x", "4 veces".
  `${AMOUNT}\\s*(?:times?|x|veces|vez)(?![\\p{L}])`,
  // "every 6 hours", "for 10 days", "30 minutes before", "q6h", "x10 days", "24-hour".
  `(?:(?<![\\p{L}])(?:q|x)\\s*)?(?:(?<=[qx])\\d+(?:-\\d+)?|${AMOUNT})[\\s-]*(?:${SPAN})(?![\\p{L}])`,
  // A time of the clock: "8 am", "8:30", "at 8", "a las 8".
  "(?<![\\d/])\\d{1,2}(?::[0-5]\\d)?\\s*(?:a\\.?m|p\\.?m)(?![\\p{L}])\\.?",
  "(?<![\\d/])\\d{1,2}:[0-5]\\d(?![\\d])",
  "(?<![\\p{L}])a las? \\d{1,2}(?![\\d/.])",
  // Morning, noon, night: "1-0-1".
  "(?<![\\d/-])[0-4]-[0-4]-[0-4](?:-[0-4])?(?![\\d/-])",
  // A limit: "max 4", "up to 3", "if over 160", "scale 4-6", "below 60".
  `(?<![\\p{L}])(?:max(?:imum)?|maximo|up to|hasta|no more than|not exceed|more than|less than|greater than|over|above|below|under|mayor (?:de|a)|menor (?:de|a)|mas de|menos de|scale|escala)(?: of| de)?\\s+${AMOUNT}(?:/\\d{2,3})?`,
  `[<>]=?\\s*${AMOUNT}`,
  // The days of a course or a month: "on days 2, 3 and 4", "days 1-21", "day 1".
  "(?<![\\p{L}])(?:days?|dias?) \\d{1,2}(?:-\\d{1,2})?(?:(?:, ?| and |, and | y )\\d{1,2})*(?![\\d/]|\\.\\d)",
  // The kind or stage of what it is for: "type 2 diabetes", "stage 3 kidney disease".
  "(?<![\\p{L}])(?:type|tipo|stage|etapa) [1-5][ab]?(?![\\p{L}\\d/.])",
  "(?<![\\d/])12 (?:noon|midnight)(?![\\p{L}])",
];
/** A count said again in letters: "4 (four) times", "1 (one) tablet". */
const AGAIN =
  /(\d)\s*\((?:one|two|three|four|five|six|seven|eight|nine|ten|twelve|uno?|una|dos|tres|cuatro|cinco|seis|ocho|diez|doce)\)/gu;
/** A bare count where a dose stands: first, after a verb or a joining word, before how or when it is taken. */
const BARE = `(^|[,;.(]\\s*|(?<![\\p{L}])(?:take|takes|give|dissolve|melt|instill|spray|drink|mix|put|rub|disuelva|inhale|use|chew|inhale|inject|apply|place|insert|swallow|tome|tomar|use|usar|and|then|plus|y|luego)\\s+)${AMOUNT}(?=\\s*(?:\\(|by mouth|po|orally|oral|in|at|on|with|before|after|every|each|q|daily|nightly|weekly|monthly|once|twice|two|three|four|five|six|up|hs|w|per|a|as|prn|bid|tid|qid|qd|qhs|qam|qpm|under|into|to|sl|if|when|por|via|al|a|en|con|cada|antes|despues|diari|vez|una|dos|tres|cuatro|~)(?![\\p{L}\\d]))`;
const HANDLED = new RegExp(HANDLING_CAUTION, "giu");
const NUMBERS = new RegExp(NUMBERED.map((one) => `(?:${one})`).join("|"), "gu");
const BARES = new RegExp(BARE, "gu");
const SHORT = new Set(
  (
    "qd bid tid qid qod qhs qam qpm hs ac pc prn po sl im iv subq sq sc pr od os ou au ad q h x w c am pm wk hr min mon tue tues wed " +
    "thu thur thurs fri sat sun lun mar mie jue vie sab dom lunes martes miercoles jueves viernes sabado sabados domingo domingos " +
    "mondays tuesdays wednesdays thursdays fridays saturdays sundays weekday weekdays weekend weekends total max maximum " +
    "third fourth fifth thirty fifteen sixty twenty eleven tercer mediodia ayunas acostarse levantarse despertar otro otra " +
    // How it is taken, and with what care.
    "quarter quarters cuarto wheeze open onset contents cycle occur occurs dissolved melt allow gargle spit seconds spacer chamber device machine bottle " +
    "well thoroughly site sites rotate clean cover bandage folds pea sized dime applesauce pudding yogurt snacks antacid " +
    "antacids dairy grapefruit exercise activity shower bath wake waking awake upright tolerated taper sliding ratio " +
    "carb carbs drowsiness cause drive driving refrigerate apart separate shakes irritation both alternate nostrils cheek " +
    "gum chewed swallowed whole crushed liquids"
  ).split(" "),
);
const FORMS = new RegExp(`^(?:${FORM}|${KIND}|${SPAN})$`, "u");
const isDoseWord = (word: string) =>
  DIRECTIONS_WORDS.has(word) || SHORT.has(word) || FORMS.test(word) || isReasonWord(word);

/**
 * What of the directions belongs to no known way of saying a dose: numbers that count nothing, words nobody
 * knows there, a question mark. Empty where all of it is known. `formOf`: a form's word by the lists.
 */
export function leftOfDose(directions: string, formOf: (word: string) => unknown): string[] {
  const said = foldSearchText(directions.replace(/(\d)\s*([½¼¾⅓⅔])/gu, "$1 $2"))
    .replace(/⁄/g, "/")
    .replace(AGAIN, "$1");
  const rest = said.replace(HANDLED, " ~ ").replace(NUMBERS, " ~ ").replace(BARES, "$1 ~ ");
  return (
    rest.match(/[\p{L}]+(?:['’]\p{L}+)?|[\d][\d.,/:]*|[^\p{L}\d\s.,;:()[\]/~|'’"“”&+*•·–—-]/gu) ?? []
  ).filter(
    (one) =>
      !/^\p{L}/u.test(one) || !(isDoseWord(one) || isDoseWord(one.replace(/['’]s?$/, "")) || formOf(one)),
  );
}

const PER =
  /\/\s*(?:\d+(?:[.,]\d+)?\s*)?(?:ml|l|cc|hr|hrs|h|hour|day|dose|actuation|act|puff|spray|inh\p{L}*|patch|tab\p{L}*|cap\p{L}*|vial|pen|syringe|dosis|hora|dia|g|gm|gram)(?![\p{L}])/giu;
/**
 * Whether a strength says more amounts than the medicine has parts: "20 mg/40 mg" of a medicine that is one. What
 * it is in is no second amount ("40 mg/0.4 mL", "9.5 mg/24 hr"), nor are the two parts of one insulin ("70/30").
 */
export function isOfMore(strength: string, parts: number): boolean {
  const amounts = strength.replace(PER, " ").match(/\d+(?:[.,]\d+)*/g) ?? [];
  // Two kinds of unit are two things in one tablet: "600 mg/400 units".
  if (/\d\s*m?c?g\s*[-/]\s*[\d.,]+\s*(?:units?|iu)\s*$/i.test(strength)) return false;
  if (amounts.length === 2 && Number(amounts[0]) + Number(amounts[1]) === 100) return false;
  return amounts.length > parts;
}

const MASS = /^\s*\d[\d.,/]*\s*(?:mg|mcg|ug|µg|μg|g|gm|grams?)(?![\p{L}])/iu;
/** Two amounts of the medicine itself, a strength and then directions that open with another: "50 mcg", "0.075 mg - …". */
export const opensOnMass = (strength: string, directions: string) =>
  MASS.test(strength) && MASS.test(directions);
