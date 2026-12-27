import type { MedicationForm } from "../../../db/schema/medications/medication";

import { en } from "./en";
import { es } from "./es";

/** A list of one kind of word: whole words, or pieces of a pattern where a rule needs one ("refills?"). */
type Words = readonly string[];

/**
 * A language's words for the label's rules: one file per language (`en.ts`, `es.ts`), the same named lists in
 * each, and a list the language has no words for is empty. The rules are one set, by shape; the words they know
 * are the ones handed in (`wordsFor`). What is no language's (a unit, "Rx", "NDC") stays with the rules.
 */
export type ScanWords = {
  /** What directions open with: "TAKE". */
  verbs: Words;
  /** A heading before directions: "SIG:". */
  directionsHead: Words;
  /** A dose said in a word: "ONE". */
  doseCounts: Words;
  /** After a verb and before a number, a date or a wait and no dose: "USE BY 12/2027". */
  useBy: Words;
  /** A span of the clock: a number before one is no dose. */
  clockSpans: Words;
  /** How often, in a word: with a count, what says a dose. */
  often: Words;

  /** "Generic", before the brand it stands for. */
  genericWord: Words;
  /** The word after it: "generic FOR". */
  genericFor: Words;
  /** "Compare to", before a brand. */
  compareTo: Words;
  /** "Brand", before a colon and another name. */
  brand: Words;
  /** "Name", after a heading's word: "brand name", "drug name". */
  nameWord: Words;

  /** The quantity's heading. */
  quantity: Words;
  /** A word that may follow it: "qty DISPENSED". */
  quantityDone: Words;
  /** The heading of a part fill's count: "QTY: 60/180". */
  quantityOfMore: Words;
  /** What may stand after a count alone on its row: "30 EA". */
  countedAlone: Words;
  /** A label's short words after a count, on a row that is another field's: "30 CT". */
  shortCount: Words;

  /** The prescription number's heading, spelled out. */
  prescription: Words;
  /** "Number", after it. */
  numberWord: Words;
  /** "No." alone on a row before a prescription's number. */
  numberAlone: Words;

  /** The refills' heading. */
  refill: Words;
  /** That heading spelled out, where a rule reads only that. */
  refillSpelled: Words;
  /** Between the heading and a number that is no count: "refill BY 1/2". */
  refillNot: Words;
  /** No refills, in a word, after the heading. */
  refillNone: Words;
  /** What may stand between the heading and a zero read as the letter O: "refills LEFT: O". */
  refillLeft: Words;
  /** Beside a count, words that say it is what was allowed at first, not what is left. */
  refillAllowed: Words;
  /** Beside "left", words of a sentence about running out, or of a limit in time. */
  refillLeftIf: Words;
  /** What may stand after a zero read as the letter O. */
  refillAfterO: Words;
  /** After a count that is one of several: "1 OF 3". */
  refillOf: Words;
  /** No refills, in a word, before the heading. */
  refillNoneBefore: Words;
  /** Between a count and the heading: "2 MORE refills". */
  refillMore: Words;
  /** Any word of filling, whatever its heading: "FILLS LEFT: 2". */
  fillWord: Words;
  /** The refills' heading in a label's short words, on a row that is another field's: "NO REF". */
  shortRefill: Words;

  /** A month's first letters, in the year's order. */
  months: Words;
  /** What names the day it was filled. */
  filled: Words;
  /** Those only the fill date has. */
  fills: Words;
  /** Beside `notFilled`, words that make a date another's though a fill's word stands with them. */
  otherDate: Words;
  /** Every word a fill date's label may have: with any other, the date is another's. */
  fillHead: Words;
  /** What names another day. */
  notFilled: Words;
  /** A word of a label whose dates may say the day first. */
  dayFirst: Words;

  /** Who prescribed it, whole words: a misreading near one still names them. */
  prescriberWords: Words;
  /** A shop's own word, likewise. */
  shopWords: Words;
  /** The person behind its counter, likewise. */
  pharmacistWords: Words;
  /** What a prescriber's line opens with. */
  prescriberHead: Words;
  /** A doctor's letters as a heading: "MD:". */
  doctorLetters: Words;
  /** A doctor's title before a name. */
  doctorTitle: Words;
  /** The letters after a prescriber's name, in capitals. */
  credentials: Words;
  /** A label's short word for the prescriber, which a camera reads many ways. */
  prescriberShort: Words;
  /** What ends a mail pharmacy's name. */
  mailShop: Words;
  /** "The", opening a shop's own name. */
  shopThe: Words;
  /** A shop's word that says other things too: "DRUG". */
  shopLoose: Words;
  /** Words of a pharmacy's row that name nobody: "OUTPATIENT". */
  noOnes: Words;
  /** A house that keeps a pharmacy of its own: "HOSPITAL". */
  house: Words;
  /** Words of a sentence, so the line is no name. */
  sentence: Words;
  /** Words of a sentence to the reader, which directions don't go on with. */
  toReader: Words;
  /** A street's word. */
  streets: Words;

  /** What else a label says: directions stop at it. */
  otherField: Words;
  /** A dose held, which is the directions' own: "DO NOT TAKE IF…". */
  hold: Words;
  /** After a hold, a discard date and so another field's: "DO NOT USE AFTER". */
  holdDate: Words;
  /** "Do not", as a row's last words. */
  doNot: Words;
  /** A field's word a label's row starts or ends with, whole and folded. */
  rowWords: Words;
  /** The short words a row starts with, whole. */
  shortStarts: Words;
  /** The short words a row ends with, whole. */
  shortEnds: Words;
  /** Another field's word: a person's or a shop's name ends before it. */
  nameStop: Words;

  /** By mouth: a liquid stays one beside the syringe it is measured with. */
  byMouth: Words;
  /** A capsule named by what fills it, read whole: "LIQUID GELS". */
  filledCapsule: Words;
  /** What a label says between a strength and its form: "ORAL". */
  formLeads: Words;
  /** The form a printed word says, where the shared list (`FORM_WORDS`) has no word for it, folded. */
  forms: Readonly<Record<string, MedicationForm>>;

  /** Directions that end here need another word: "… DAILY FOR". */
  needsMore: Words;
  /** When or how long, at a row's start: the directions carry on. */
  carriesOn: Words;
  /** "For", before what it is for. */
  reasonFor: Words;
  /** The times a label prints as a grid to tick. */
  timeGrid: Words;
  /** A word that takes a time after it: "AT" / "BEDTIME". */
  takesTime: Words;
  /** Between a range's two numbers: "5 TO 7". */
  rangeJoin: Words;
  /** Directions that begin in their middle: "THEN". */
  midStart: Words;
  /** Words that count, folded. */
  countWords: Words;
  /** Spans of time, counted: without a count before one, it lost its number. */
  spans: Words;
  /** What may follow "every" with no number: "EVERY MORNING". */
  afterEvery: Words;
  /** What a dose is counted in, short words too. */
  doseOf: Words;
  /** What is counted out: with no count before it, the dose lost its number. */
  counted: Words;
  /** A joining word, which a count follows. */
  joins: Words;
  /** A joining word that is one only right after the verb: elsewhere it is another word. */
  joinOnlyFirst: Words;
  /** Whole words of three letters that stand a letter from a counting word: "SIP". */
  nearCounts: Words;
  /** "Time" or "times", after a count. */
  timesAny: Words;
  /** What follows an hour. */
  amPm: Words;
  /** A word that counts roughly, before a span: "FEW". */
  someSpans: Words;
  /** "Times", which needs a count before it. */
  times: Words;
  /** "Every", which needs a count or a time after it. */
  every: Words;
  /** "Every", before a range that lost an end: "EVERY TO 6". */
  everyBeforeRange: Words;
  /** A range's joining word, where one of its ends may be lost. */
  rangeWord: Words;
  /** Before a range's word that joins nothing: "UP to 14 days". */
  upTo: Words;
  /** How often, or when, in a word. */
  whenWord: Words;
  /** "Time", in "one time a day". */
  timeOnce: Words;
  /** "A" or "per", in "one time a day". */
  perWord: Words;
  /** "Day", in "one time a day". */
  dayWord: Words;
  /** The word a time of day follows: "AT bedtime". */
  whenBefore: Words;
  /** A time of day, or a meal. */
  dayPart: Words;
  /** The word before how long: "FOR 8 hours". */
  howLongBefore: Words;
  /** The article that may stand before a count. */
  article: Words;
  /** The spans how long is said in. */
  howLongSpans: Words;
  /** What directions for the skin open with. */
  skinVerbs: Words;
  /** Short words of where a medicine goes that stand a letter from a plain one: "CHIN". */
  wholeShort: Words;
  /** The letters after a number that make it a place in a row: "1ST". */
  ordinals: Words;
  /** A word that limits directions: "EXCEPT". */
  limits: Words;

  /** "Imprinted with", however its first word was read. */
  describesWith: Words;
  /** What the pill looks like: never the medicine's name. */
  describes: Words;
  /** What a maker's package says it holds. */
  packageHolds: Words;
  /** "Sterile", after how much a package holds. */
  sterile: Words;
  /** "Only", after "Rx". */
  only: Words;
  /** What a label puts before the medicine's name. */
  nameHead: Words;

  /** The plain words directions are made of, folded. */
  directions: Words;
};

/** A language a scan has words for. */
export type ScanLanguage = "en" | "es";

/** Every language's own words, in the order they are joined. */
const LANGUAGES: readonly (readonly [ScanLanguage, ScanWords])[] = [
  ["en", en],
  ["es", es],
];

/** The languages a scan has words for, in the order their words are joined. */
export const SCAN_LANGUAGES: readonly ScanLanguage[] = LANGUAGES.map(([language]) => language);

/**
 * The languages a label is read by under a person's language setting. The user, 2026-12-24: "we should assume an
 * EN user is reading EN. For now, We are U.S focused, so we should assume an ES speaker is multilingual". Never
 * guessed from what is scanned.
 */
export const scanLanguagesFor = (setting: string | undefined): readonly ScanLanguage[] =>
  setting?.toLowerCase().startsWith("es") ? ["en", "es"] : ["en"];

type ListName = Exclude<keyof ScanWords, "forms">;
const LIST_NAMES = Object.keys(en).filter((name) => name !== "forms") as ListName[];

/**
 * These languages' words as one. Each list is joined in the one fixed order of languages, whatever order they
 * are asked for in: a pattern's alternatives then stand in the same order for every reader.
 */
export const wordsFor = (languages: readonly ScanLanguage[]): ScanWords => {
  const chosen = LANGUAGES.filter(([language]) => languages.includes(language)).map(([, words]) => words);
  const lists = {} as Record<ListName, Words>;
  for (const name of LIST_NAMES) lists[name] = chosen.flatMap((words) => words[name]);
  const forms: Record<string, MedicationForm> = {};
  for (const words of chosen) Object.assign(forms, words.forms);
  return { ...lists, forms };
};

/** Every language's words: what a reader that takes no setting reads by. */
export const ALL_WORDS: ScanWords = wordsFor(["en", "es"]);

/** A list as one group of a pattern, "(?:a|b|c)"; an empty list matches nothing. */
export const any = (list: Words) => (list.length ? `(?:${list.join("|")})` : "(?!)");
