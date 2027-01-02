import type { ActionKind, AssistantAction } from "./assistantActions";
import type { DoseStatus } from "../medications/medication";
import type { MedicationIngredients } from "../medications/medicationIngredients";
import type { ProviderType } from "../providers/provider";
import type { NewItemDraft } from "./quickEntryNewItem";
import type { ResolvedTime, TimeDirection, TimeSpec } from "../../../domain/assistant/quickEntryTime";
import type { VocabularyMatch, VocabularyRole } from "../../../domain/assistant/quickEntryVocabulary";
import type { QuickEntryPageContext } from "../../../domain/assistant/quickEntryPage";
import type { UnitChoices, VitalFieldSpec, VitalReading, VitalType } from "../timeline/vitals";
import type { Portion } from "../timeline/nutrition";

import { dateTimeFormat } from "../../../domain/core/dateFormat";
import { DEVICE_FUTURE_SKEW_MS, FUTURE_DATE_MESSAGE, localDate } from "../../../domain/core/entryTiming";
import {
  findTime,
  periodUnderway,
  resolveTime,
  saysFuture,
  wallTime,
} from "../../../domain/assistant/quickEntryTime";
import { findVocabulary, vocabularyWord } from "../../../domain/assistant/quickEntryVocabulary";
import { fieldsFor, isOverCut, truncate } from "../../../domain/assistant/quickEntryFields";
import { readRepeat } from "../../../domain/assistant/quickEntryRepeat";
import {
  keepsNewItemLine,
  type NewMedicineNames,
  readListedMedicine,
  readNewItem,
} from "./quickEntryNewItem";
import {
  AMOUNT_UNITS,
  COMPLETION_SUBJECTS,
  GETTING_WORDS,
  IS_IN,
  doseWording,
} from "../../../domain/assistant/quickEntryDoseWords";
import { IMPLYING_UNITS, UNIT_WORDS, VITAL_WORDS } from "../../../domain/assistant/quickEntryVitalWords";
import {
  ROUGH_AMOUNT_WORDS,
  DRINK_VERBS,
  FOOD_VERBS,
  HAD_VERBS,
  MEAL_LEADS,
  MEAL_PORTION,
  MEAL_WORDS,
  NUTRITION_UNITS,
  PORTION_WORDS,
} from "../../../domain/assistant/quickEntryNutritionWords";
import {
  PART_WORD,
  isAmountAlone,
  isClockPart,
  joinedAmounts,
  mixedAt,
} from "../../../domain/assistant/quickEntryFractions";
import { spelledNumber } from "../../../domain/assistant/quickEntryNumberWords";
import { spokenAsDigits } from "../../../domain/assistant/quickEntrySpokenNumbers";
import {
  settleCorrections,
  THEIR_PEOPLE,
  wholePressure,
} from "../../../domain/assistant/quickEntryCorrection";
import { foldSearchText } from "../../../domain/search/search";
import { readLabLine } from "../../../domain/labs/labLine";
import { TODO_LIMITS } from "../todos/todo";
import { localTime } from "../../../domain/todos/todoRules";
import { type LabResult, labResultsDetailsZSchema } from "../timeline/labValues";
import { TIMELINE_LIMITS } from "../timeline/timelineEntry";
import { isPersonType, sharesContactDetails } from "../providers/provider";
import { similarSymptoms } from "../timeline/symptomCatalog";
import {
  BP_ORDER_MESSAGE,
  fieldRange,
  fieldUnitLabel,
  fromDisplay,
  isUnusual,
  measureFromDisplay,
  measureToDisplay,
  UNIT_LABEL,
  VITALS,
} from "../timeline/vitals";
import { NUTRITION_LIMITS } from "../timeline/nutrition";
import { quickEntryKind } from "../../../i18n/en/labels/assistant";

// Quick entry: one line ("bp 130/85 hr 72, gave metformin, pain 4 left
// knee") read as assistant actions, one part per comma, semicolon or "and",
// each with its readings ranked best first. Pure and client-safe; nothing is
// saved here. English only.
//
// Rules, in order, per part: a kind prefix (`n:` `e:` `s:` `v:` `f:` `d:` `labs:`, or a
// kind word: "note", "add event") forces a kind; otherwise vitals (a keyword and a number, or a bare `n/n`), doses
// (give/gave/skip/refuse and a medication), a food or drink ("ate half lunch",
// "drank 8 oz water"), symptoms (a phrase and 0–10 or
// `n/10`, a symptom word, or an incident: "fell"), events (`appt`, a named
// provider, or a time ahead), then a note. The words that pick a kind live
// in one table (quickEntryVocabulary.ts). Every part gets a note reading, so
// nothing typed is lost, and keeps every plausible kind as a reading. A time
// phrase ("at 8am", "30 min ago", "yesterday 9pm", "the 25th") sets any
// part's time, in the recipient's zone; which way an ambiguous one reads is
// the reading's: ahead for events and todos (back after a visit verb:
// "saw Dr. Lee friday"), back for the rest, notes included. A todo is asked
// for (`t:`, `task:`, `todo`, "add to-do": its "for Sam" or "@Sam" names a member, and
// its time phrase is the due day), or is what a note that says a time ahead
// becomes ("call the pharmacy tomorrow"): notes are past-only.

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type QuickEntryMedication = {
  id: string;
  name: string;
  strength?: string | null;
  /** What is in it, for its title. */
  ingredients?: MedicationIngredients | null;
  /** The usual amount ("1 tablet"), used when none is typed. */
  dose?: string | null;
  directions?: string | null;
  reason?: string | null;
};

export type QuickEntryProvider = {
  id: string;
  name: string;
  type: ProviderType;
  address?: string | null;
  /** The member they are, and their place among the emergency contacts: either keeps their address out of a place. */
  memberId?: string | null;
  emergencyRank?: number | null;
};

/** A medication pass (a named round), as quick entry reads it. */
export type QuickEntryPass = {
  id: string;
  name: string;
  /** "HH:MM" in the recipient's zone. */
  time: string;
  /** Due or overdue now, with medications still to give: "gave meds" means it. */
  due?: boolean;
  /** How many of its medications are still to give today (unknown when left out). */
  open?: number;
  /** Its doses run on an interval: one may be allowed later today though none is now. */
  interval?: boolean;
  /** As needed: given whenever it's named, never refused for the time; `open` is how many medications it has. */
  asNeeded?: boolean;
};

/** Why an interval pass refuses a give: none of its doses is allowed at that time. */
export const nothingAtThatTime = (name: string) => `Nothing in ${name} can be given at that time.`;

/** Why a clock pass refuses a give with no typed time: all of today's round is given. */
export const nothingLeftToday = (name: string) => `Nothing is left to give in ${name} today.`;

/** Why a med time refuses a give: no current medication is in it. */
export const passHasNoMedications = (name: string) => `${name} has no medications.`;

/** Why an as-needed med time refuses a give: its round at that minute is given already. */
export const asNeededGivenThen = (name: string) => `${name} was already given at that time.`;

export type QuickEntryContext = {
  now: Date;
  /** The recipient's IANA zone: time phrases are read in it. */
  timeZone: string;
  /** The user's units: numbers without a unit are read in them. */
  units: UnitChoices;
  /** The group's current medications. */
  medications: readonly QuickEntryMedication[];
  /** The group's live providers. */
  providers: readonly QuickEntryProvider[];
  /** The group's live passes, in the day's order (due ones flagged). */
  passes?: readonly QuickEntryPass[];
  /**
   * How many of a pass's medications its round at a typed moment has to give
   * (the doses Save writes then): a line with a typed time reads it, not the
   * pass's `open` (now's). Unknown when left out or undefined.
   */
  openAt?: (passId: string, at: Date) => number | undefined;
  /** The group's members, whom a todo's "for Sam" or "@Sam" can name. */
  members?: readonly QuickEntryMember[];
  /** The group's symptom catalog: a symptom named like one of them takes its spelling. */
  symptoms?: readonly { name: string }[];
  /** The record whose page the box opened on (`pageContextFor`): what a line that names none is about. */
  page?: QuickEntryPageContext;
  /** Who the care is for, by name: no medicine in a heard line (`heardDoubts`). */
  recipient?: string;
  /** Whether a name is a medicine's that the app's lists have, the group's or not. Left out, no other is known. */
  isMedicine?: (name: string) => boolean;
  /** What those lists say of a medicine to add. */
  newMedicines?: NewMedicineNames;
};

/** A member of the group, as a todo's assignee. */
export type QuickEntryMember = { id: string; name: string };

/** Something to show on a card. A blocking one stops that card from saving. */
export type QuickEntryWarning = { message: string; blocking: boolean };

/** What a card can be: an action's kind, or a medication or provider to add (no action: Save opens its Add sheet). */
export type QuickEntryKind = ActionKind | NewItemDraft["kind"];

export type QuickEntryReading = {
  kind: QuickEntryKind;
  /** The kind as a word, for the card and its alternative chips ("Vital", "Note"). */
  label: string;
  actions: AssistantAction[];
  /** 0–1; readings are sorted by it, best first. */
  confidence: number;
  warnings: QuickEntryWarning[];
  /** A dose whose amount the line can't tell: blocked until one of its `amountChoice` readings is picked. */
  asksAmount?: boolean;
  /** One answer to `asksAmount`, as its chip says it ("2 tablets"). */
  amountChoice?: string;
  /** A medication or provider to add ("new med lisinopril 10 mg"): no actions; Save opens its Add sheet with this. */
  newItem?: NewItemDraft;
  /** A med time's reading dated by the line's own time ("at 10:05"): Save refuses it as its card warns. */
  typedTime?: true;
  /**
   * A dose of a medication with only details beside it ("Metformin with food"): said as surely as with a verb,
   * so a mixed line lifts it as it does a said dose. Copies of the reading (retimed, a note joined) keep it.
   */
  detailed?: true;
};

export type QuickEntryPart = { text: string; readings: QuickEntryReading[] };
export type QuickEntryResult = { parts: QuickEntryPart[] };

export const KIND_LABELS: Record<QuickEntryKind, string> = quickEntryKind;

/** Kind prefixes: `v: …` is always a vital, `f: …` a food or drink, `t: …` a todo, `labs: …` lab results. */
export const PREFIXES: Record<string, ActionKind> = {
  n: "note",
  e: "event",
  s: "symptom",
  v: "vital",
  f: "nutrition",
  d: "dose",
  t: "todo",
  note: "note",
  event: "event",
  task: "todo",
  todo: "todo",
  "to-do": "todo",
  "to do": "todo",
  labs: "labResults",
  lab: "labResults",
};

/**
 * A kind cue at the start of a line: a letter prefix (`n:`, `t:`), `labs:` or `lab:` (with its colon: "labs tomorrow" is none), or a kind
 * word with or without its colon (`todo`, `to-do`, `to do`, `task`, `note`,
 * `event`), after an `add` or not ("add todo call the pharmacy", "add an event
 * dentist friday"). An `add` without a kind word isn't one ("add salt to diet").
 */
const KIND_CUE =
  /^\s*(?:(?:add\s+(?:an?\s+)?)?(task|todo|to-do|to\s+do|note|event)(?=\s|:|$)\s*:?|([nesvfdt]|labs?)\s*:)\s*/i;

/** The kind a line's cue asks for, and the cue's length (its words leave the text). */
const kindCue = (text: string): { kind: ActionKind; length: number } | null => {
  const m = KIND_CUE.exec(text);
  if (!m) return null;
  const word = (m[1] ?? m[2]!).toLowerCase().replace(/\s+/g, " ");
  return { kind: PREFIXES[word]!, length: m[0].length };
};

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

/** `joined`: several words read as one amount ("1 1/2", "one and a half"), its `w` their number. */
type Token = { raw: string; w: string; joined?: true };

/** Titles and credentials around a name, never matched on their own. */
export const HONORIFICS: ReadonlySet<string> = new Set([
  "dr",
  "doctor",
  "mr",
  "mrs",
  "ms",
  "mx",
  "miss",
  "prof",
  "professor",
  "md",
  "do",
  "np",
  "pa",
  "rn",
  "lpn",
  "phd",
  "dds",
  "dmd",
  "dpm",
  "pharmd",
  "jr",
  "sr",
]);

/** Small words that never name anything here. */
const FILLER = new Set([
  "a",
  "an",
  "the",
  "her",
  "his",
  "him",
  "she",
  "he",
  "they",
  "them",
  "their",
  "my",
  "mom",
  "dad",
  "of",
  "to",
  "for",
  "with",
  "and",
  "also",
  "some",
  "is",
  "was",
  "are",
  "were",
  "has",
  "had",
  "it",
  "at",
  "on",
  "in",
  "just",
  "-",
  ":",
  "=",
]);

/** Every word of every vital keyword, longest first: what a number joined to a word splits from. */
const VITAL_KEYWORD_WORDS = [...new Set(VITAL_WORDS.flatMap(([words]) => words))].sort(
  (a, b) => b.length - a.length,
);

export const DOSE_VERBS: Record<string, DoseStatus> = {
  give: "given",
  gave: "given",
  given: "given",
  giving: "given",
  took: "given",
  taken: "given",
  take: "given",
  administered: "given",
  skip: "skipped",
  skipped: "skipped",
  missed: "skipped",
  held: "skipped",
  hold: "skipped",
  withheld: "skipped",
  omitted: "skipped",
  refuse: "refused",
  refused: "refused",
  refuses: "refused",
  declined: "refused",
  rejected: "refused",
};
const REFUSING = new Set(["wouldnt", "wont", "didnt"]);
/** Words that say a refusal with "no" after them: "she said no to the lisinopril", "the lisinopril she said no to". */
const SAYING = new Set(["say", "says", "said", "saying"]);

/** Words that say something didn't happen, compared with the apostrophe removed (phones type a curly one). */
const NEGATING = new Set([
  "not",
  "never",
  "no",
  "cannot",
  "unable",
  "forgot",
  "didnt",
  "dont",
  "doesnt",
  "couldnt",
  "cant",
  "wasnt",
  "werent",
  "isnt",
  "hasnt",
  "havent",
  "hadnt",
  "wouldnt",
  "wont",
  "nobody",
  "nobodys",
  "noone",
]);
const withoutApostrophe = (w: string) => w.replace(/['’]/g, "");
const isNegating = (w: string) => NEGATING.has(withoutApostrophe(w));

/** Words saying a symptom passed, which a negation just before turns round: "not resolved", "hasn't subsided". */
const PASSED = new Set(["gone", "resolved", "subsided", "cleared"]);

/**
 * Whether the negating word at `k` (`word` reads by place) turns round a
 * symptom's passing one or two words on, so it says nothing of what follows:
 * "not resolved", "hasn't subsided", "not yet gone"; not "no" ("no pain
 * resolved"), nor a passing that leads on ("not cleared to take").
 */
const negatesPassing = (word: (k: number) => string, k: number) =>
  word(k) !== "no" &&
  isNegating(word(k)) &&
  [1, 2].some((d) => PASSED.has(word(k + d)) && !["to", "for"].includes(word(k + d + 1)));

/** Helpers around a negating word that belong to it, not to a dose's note: "did not", "forgot to". */
const NEGATION_LEADS = new Set([
  "did",
  "do",
  "does",
  "could",
  "can",
  "would",
  "was",
  "were",
  "is",
  "has",
  "have",
  "had",
]);
const NEGATION_LINKS = new Set(["to", "be", "been", "being", "was", "get", "able", "ever"]);

/**
 * The negating word that decides for the verb at `verb`: the nearest within
 * three words before it, not counting the words in `names` (a medication's
 * name can be long), nor one turning round a passing before the verb ("pain
 * 6 not resolved gave metformin"), nor a "said no" that a "but" or "then" turns from ("she said no but took it"). A
 * negating word after the verb is ordinary text.
 */
const negationBefore = (
  tokens: readonly Token[],
  free: readonly number[],
  verb: number,
  names: ReadonlySet<number>,
) =>
  free
    .filter((i) => i < verb && !names.has(i))
    .slice(-3)
    .filter(
      (i) =>
        isNegating(tokens[i]!.w) &&
        !negatesPassing((k) => (k < verb ? (tokens[k]?.w ?? "") : ""), i) &&
        !saidNoBut(tokens, i, verb),
    )
    .at(-1);

/** Whether the "no" at `no` is said ("she said no") and a "but" after it turns to the giving verb at `verb`. */
const saidNoBut = (tokens: readonly Token[], no: number, verb: number) =>
  DOSE_VERBS[tokens[verb]?.w ?? ""] === "given" &&
  tokens[no]!.w === "no" &&
  SAYING.has(tokens[no - 1]?.w ?? "") &&
  tokens.slice(no + 1, verb).some((t) => t.w === "but" || t.w === "then");

/** The words a negated verb claims: the negating word, its helpers and the verb. */
const negationWords = (tokens: readonly Token[], free: readonly number[], negation: number, verb: number) => {
  const lead = free[free.indexOf(negation) - 1];
  return [
    ...(lead !== undefined && lead === negation - 1 && NEGATION_LEADS.has(tokens[lead]!.w) ? [lead] : []),
    negation,
    ...free.filter((i) => i > negation && i < verb && NEGATION_LINKS.has(tokens[i]!.w)),
    verb,
  ];
};

/** Words that mean "the medications due" rather than naming one: "gave meds", "gave all". */
const GENERIC_MEDS_WORDS = [
  "meds",
  "medications",
  "medicines",
  "tablets",
  "all",
  "everything",
  "round",
  "pass",
  "passes",
];
const GENERIC_MEDS = new Set([
  ...GENERIC_MEDS_WORDS,
  "med",
  "medication",
  "medicine",
  "pill",
  "pills",
  "dose",
  "doses",
]);

/** "Med time(s)", the visible name for a pass: "time" after one of these words. */
const MED_TIME_LEADS = new Set(["med", "meds", "medication", "medications"]);
const MED_TIME_WORDS = new Set(["time", "times"]);

/** Words for trouble that a "no" can open a phrase about, beside the symptom words: "no problems when…". */
const TROUBLE_WORDS = new Set([
  "problem",
  "problems",
  "issue",
  "issues",
  "trouble",
  "complaint",
  "complaints",
]);
/** Words that end the phrase a "no" opens, before what happened: "no pain after…", "no problems when…". */
const PHRASE_ENDS = new Set(["after", "when", "while", "since", "before"]);

/** Who a clause can be about before its verb: "after she took…", "when they gave…". */
const CLAUSE_SUBJECTS = new Set(["she", "he", "they", "i", "we"]);

/**
 * Whether the words from `start` open a clause that runs past `verb`: a clause
 * word ("after", "when", …) first, then, before the verb, a subject or one of
 * the `names` (a medication's words): "after she took tylenol", "after
 * metformin was given". A dose said there isn't said; "after lunch gave
 * metformin" is.
 */
export const opensClause = (
  tokens: readonly { w: string }[],
  verb: number,
  names: readonly number[],
  start = 0,
) => {
  if (!PHRASE_ENDS.has(tokens[start]?.w ?? "")) return false;
  for (let i = start + 1; i < verb; i++)
    if (CLAUSE_SUBJECTS.has(tokens[i]!.w) || names.includes(i)) return true;
  return false;
};

/** Words in a dose line that aren't the medication's name. */
const DOSE_FILLER = new Set([
  ...FILLER,
  // "I administered forty milligrams of furosemide", "my wife said no to …": who gave or refused it is no note.
  "i",
  "wife",
  "husband",
  "dose",
  "doses",
  "med",
  "medication",
  "medicine",
  "pill",
  "pills",
  "her's",
  ...GENERIC_MEDS_WORDS,
]);

/** The start of words for things felt or reported (symptoms). */
export const SYMPTOM_STEMS = [
  "pain",
  "ache",
  "achy",
  "aching",
  "sore",
  "hurt",
  "dizz",
  "lightheaded",
  "faint",
  "nause",
  "vomit",
  "threw up",
  "headache",
  "migraine",
  "cough",
  "tired",
  "fatigu",
  "exhaust",
  "weak",
  "confus",
  "disoriented",
  "anxi",
  "agitat",
  "restless",
  "constipat",
  "diarrh",
  "itch",
  "rash",
  "swell",
  "swollen",
  "chill",
  "cramp",
  "bloat",
  "insomnia",
  "numb",
  "tingl",
  "wheez",
  "breathless",
  "short of breath",
  "sob",
  "fever",
  "feverish",
  "sweat",
  "shak",
  "tremor",
  "heartburn",
  "reflux",
  "depress",
  "low mood",
  "sad",
  "tearful",
  "hallucinat",
  "drows",
  "sleepy",
  "lethargic",
  "groggy",
  "unwell",
  "sick",
  "stiff",
  "burning",
  "bleed",
  "bruis",
] as const;

const LEADING_SYMPTOM_FILLER = new Set([
  ...FILLER,
  "having",
  "feels",
  "feeling",
  "felt",
  "c/o",
  "complains",
  "complaining",
  "reports",
  "reported",
  "says",
  "said",
  "seems",
  "seemed",
  // Who it is about, and their possessive ("mom's", "the wife's"; "she's" is her being).
  ...[
    ...["mom", "dad", "mother", "father", "wife", "husband", "gran", "grandma", "grandpa", "nana"],
    ...["client", "patient", "pt", "resident", "she", "he"],
  ].flatMap((who) => [who, `${who}'s`, `${who}’s`, `${who}s`]),
  "are",
  "were",
  "got",
  "tells",
  "told",
  "me",
  "rates",
  "scores",
]);

/** The words that end a symptom's name before its rating or after it: "fatigue is an 8", "swelling noted". */
const TRAILING_SYMPTOM_FILLER = new Set([
  ...["level", "of", "is", "was", "are", "were", "been", "has", "at", "-", ":", "=", "noted", "observed"],
]);

/**
 * A symptom's own word said as how the person is ("nauseous", "coughing"): the symptom's name. Only a name
 * that is the word alone; "itchy scalp" keeps its words.
 */
const SYMPTOM_FORMS: Record<string, string> = {
  nauseous: "Nausea",
  nauseated: "Nausea",
  dizzy: "Dizziness",
  fatigued: "Fatigue",
  tired: "Fatigue",
  coughing: "Cough",
  confused: "Confusion",
  agitated: "Agitation",
  constipated: "Constipation",
  itchy: "Itching",
  lethargic: "Lethargy",
  swollen: "Swelling",
  "short of breath": "Shortness of breath",
};

/** A word as read: lowercase, the punctuation round it trimmed. */
const readWord = (raw: string) =>
  raw
    .toLowerCase()
    .replace(/^[("'“‘[]+/, "")
    .replace(/(?<![)"'”’\].,!?:;])[)"'”’\].,!?:;]+$/, "");

/** Words that put another number in an amount's place, in a piece of their own: "no, make it 3". */
const PUT_RIGHT = /^(?:make|actually|meant|correction|scratch|oops)$/;
/** The most a number may be and be a count where it could be a clock hour, a score or a strength: "about 1 1/2 tablets". */
const MOST_COUNT_LIKE = 4;

/** Whether the number at `i` is a clock hour, as the date finder reads the words up to it: "at around 8". */
const isClockHour = (tokens: readonly Token[], i: number) => {
  const words = tokens.slice(Math.max(0, i - 4), i + 1).map((token) => token.w);
  const hour = Number(tokens[i]!.w);
  // "around 8 1/2 tablet", "between 8 and 9 1/2 tablet": nobody gives so many, but "about 8 1/2 ml" they may.
  const near = /^(?:around|about|before|after|exactly|by|since|until|till)$/.test(tokens[i - 1]?.w ?? "");
  const between = tokens[i - 3]?.w === "between" && tokens[i - 1]?.w === "and";
  const measured = tokens
    .slice(i + 1, i + 5)
    .some(({ w }) => AMOUNT_UNITS.test(w) && !DOSE_FORM_WORDS.has(w));
  if ((near || between) && hour > MOST_COUNT_LIKE && hour <= 12 && !measured) return true;
  if (!findTime(words)?.used.has(words.length - 1)) return false;
  // "about 1 1/2 tablets", "after 2 1/2 tablets": only an "at" makes so small a number an hour.
  return !(hour <= MOST_COUNT_LIKE) || words.some((w) => /^(?:at|@|past|to|quarter)$/.test(w));
};

/** Words before a symptom that make it what a dose was for: "for pain 1 1/2 tablets". */
const FOR_LEADS = new Set(["for", "with", "because", "since", "due", "despite", "relieve"]);
/** Words that make the number after them a score, said in words or not: "pain is five". */
const SCORE_LEADS = /^(?:of|is|was|at|to|level|score|scored|rated|=)$/;

/**
 * Whether the number at `i` is a symptom's or a vital's: the nearest one said before it, with no dose word, no
 * medication and no other number of its own between ("pain in her knee 5", "pain 6 out of 10").
 */
const isScore = (tokens: readonly Token[], i: number, isName: (k: number) => boolean) => {
  const word = (k: number) => tokens[k]?.w ?? "";
  for (let k = i - 1; k >= 0; k--) {
    if (Object.hasOwn(DOSE_VERBS, word(k)) || AMOUNT_UNITS.test(word(k)) || isName(k)) return false;
    if (/^\d/.test(word(k)) && !/^(?:out|of|over)$/.test(word(k + 1))) return false;
    if (/[,;.!?]$/.test(tokens[k]!.raw)) return false;
    if (!hasSymptomWord(tokens, [k]) && !VITAL_KEYWORD_WORDS.includes(word(k))) continue;
    if (SCORE_LEADS.test(word(i - 1))) return true;
    // "headache one and a half tablets": a count in words is no score, nor a small one of "tablets".
    if (!/^\d/.test(word(i))) return false;
    if (Number(word(i)) > MOST_COUNT_LIKE) return true;
    const many = tokens.slice(i + 1, i + 5).find((token) => AMOUNT_UNITS.test(token.w));
    return !/s$/.test(many?.w ?? "") && ![1, 2, 3, 4, 5].some((d) => FOR_LEADS.has(word(k - d)));
  }
  return false;
};

/** `joinedAmounts` of a line's words, by the medications it may name. */
const amountsIn = (tokens: readonly Token[], medications: readonly QuickEntryMedication[]) => {
  const isName = (i: number) => medications.some((med) => matchMedication(med, tokens, [i]));
  const keeps = (i: number) => {
    const { w } = tokens[i]!;
    const part = tokens.slice(i + 1, i + 5).findIndex((token) => PART_WORD.test(token.w));
    if (part < 0 && !tokens.slice(i + 1, i + 3).some((token) => /^\d\/\d\p{L}/u.test(token.w))) return false;
    if (isClockHour(tokens, i) || isScore(tokens, i, isName)) return true;
    // "metformin 5 and a half tablet of lisinopril": one thing's number, then half of another's tablet.
    const unit = i + part + 2;
    const other = unit + (tokens[unit + 1]?.w === "of" ? 2 : 1);
    if (
      part >= 0 &&
      tokens.slice(i + 1, unit).some((token) => token.w === "and") &&
      /^(?:tablet|tab|pill|capsule|cap|caplet)$/.test(tokens[unit]?.w ?? "") &&
      other < tokens.length &&
      isName(other) &&
      i > 0 &&
      isName(i - 1)
    )
      return true;
    // The number after a name that is the name's own ("omega 3") or its strength ("lisinopril 10").
    const counted = tokens
      .slice(i + 1, i + 6)
      .some((token) => AMOUNT_UNITS.test(token.w.replace(/^[\d/]+/, "")));
    return medications.some(
      (med) =>
        i > 0 &&
        matchMedication(med, tokens, [i - 1]) &&
        (wordsOf(med.name).includes(w) ||
          (!(counted && Number(w) <= MOST_COUNT_LIKE) &&
            [...(med.strength?.match(/\d+(?:\.\d+)?/g) ?? [])].includes(w))),
    );
  };
  return joinedAmounts(tokens, isName, keeps);
};

/**
 * The words with each amount that has a fraction in it read as one word (`joinedAmounts`): beside its unit, or
 * beside one of the `medications`' names.
 */
const joinAmounts = (tokens: Token[], medications: readonly QuickEntryMedication[]): Token[] => {
  const read: Token[] = [];
  let at = 0;
  for (const { from, to, w } of amountsIn(tokens, medications)) {
    const raw = tokens.slice(from, to).map((token) => token.raw);
    read.push(...tokens.slice(at, from), { raw: raw.join(" "), w, joined: true });
    at = to;
  }
  return joinBetween([...read, ...tokens.slice(at)], medications);
};

/**
 * "between 10 and 12 units" beside a medication, read as the one range it is ("10-12"), so it asks for its amount
 * wherever it stands. Only with its unit: "between 8 and 10" may be when.
 */
const joinBetween = (tokens: Token[], medications: readonly QuickEntryMedication[]): Token[] => {
  const words = tokens.map((token) => token.w);
  const numberAt = (i: number) => {
    const w = words[i] ?? "";
    if (w === "half") return { said: "1/2", length: 1 };
    if (/^\d+(?:\.\d+)?$/.test(w) || /^(?:\d\/\d|\d*[½¼¾⅓⅔⅛])$/.test(w)) return { said: w, length: 1 };
    const spelled = spelledNumber(words, i);
    return spelled && { said: String(spelled.value), length: spelled.length };
  };
  const at = words.indexOf("between");
  const from = at < 0 ? null : numberAt(at + 1);
  const and = at + 1 + (from?.length ?? 0);
  const to = from && words[and] === "and" ? numberAt(and + 1) : null;
  if (!from || !to || !AMOUNT_UNITS.test(words[and + 1 + to.length] ?? "")) return tokens;
  if (!tokens.some((_, i) => medications.some((med) => matchMedication(med, tokens, [i])))) return tokens;
  const end = and + 1 + to.length;
  const raw = tokens.slice(at, end).map((token) => token.raw);
  const range: Token = { raw: raw.join(" "), w: `${from.said}-${to.said}`, joined: true };
  return [...tokens.slice(0, at), range, ...tokens.slice(end)];
};

const tokenize = (text: string, medications: readonly QuickEntryMedication[] = []): Token[] => {
  const normalized = text
    // "130 / 85" → "130/85"; "99.1 °F" → "99.1°F"
    .replace(/(\d)\s*\/\s*(\d)/g, "$1/$2")
    .replace(/(\d)\s+°/g, "$1°");
  const tokens: Token[] = [];
  for (const raw of normalized.split(/\s+/).filter(Boolean)) {
    const w = readWord(raw);
    if (!w) continue;
    // "bp130/85", "hr72", "o297": a keyword joined to its number, read as if spaced.
    const keyword = VITAL_KEYWORD_WORDS.find((k) => w.startsWith(k) && /^\d/.test(w.slice(k.length)));
    if (keyword) {
      tokens.push({ raw: raw.slice(0, keyword.length), w: keyword });
      tokens.push({ raw: raw.slice(keyword.length), w: w.slice(keyword.length) });
      continue;
    }
    // "97o2", "97hr", "140/78bp": a number joined to its keyword after it, read as if spaced
    // ("7hr sleep" is hours, as "7 hr sleep" is). Units stay joined: `numberToken` reads them.
    const trailing = /^(\d+(?:\.\d+)?(?:\/\d+)?)([a-z][a-z0-9/]*)$/.exec(w);
    if (trailing && VITAL_KEYWORD_WORDS.includes(trailing[2]!)) {
      tokens.push({ raw: raw.slice(0, trailing[1]!.length), w: trailing[1]! });
      tokens.push({ raw: raw.slice(trailing[1]!.length), w: trailing[2]! });
      continue;
    }
    // "but swallowed the lactulose" is a dose taken; "she might have swallowed metformin" may not be.
    const plainly = /^(?:but|and|then)$/.test(tokens.at(-1)?.w ?? "");
    tokens.push({ raw, w: w === "swallowed" && plainly ? "took" : w });
  }
  return joinAmounts(tokens, medications);
};

const capitalize = (text: string) => (text ? text[0]!.toUpperCase() + text.slice(1) : text);
const rawOf = (tokens: readonly Token[], idx: readonly number[]) =>
  idx
    .map((i) => tokens[i]!.raw)
    .join(" ")
    .replace(/^[\s,;:\-–]+|[\s,;:\-–]+$/g, "");
/** A note without the full stop that ended its line ("due to frequent urination."); "5 p.m." keeps its own. */
const withoutFullStop = (text: string) => text.replace(/(?<=(?:^|\s)[^\s.]+)\.$/u, "");
const meaningful = (tokens: readonly Token[], idx: readonly number[], filler: ReadonlySet<string> = FILLER) =>
  idx.some((i) => !filler.has(tokens[i]!.w));

/** Optimal string alignment distance (Levenshtein with swaps), for misspelled names. */
export const editDistance = (a: string, b: string) => {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [
    i,
    ...Array<number>(b.length).fill(0),
  ]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  return d[a.length]![b.length]!;
};

const wordsOf = (text: string): string[] => foldSearchText(text).match(/[\p{L}\p{N}]+/gu) ?? [];

// ---------------------------------------------------------------------------
// Vitals
// ---------------------------------------------------------------------------

type FoundVital = {
  reading: Record<string, number | null>;
  type: VitalType;
  units: UnitChoices;
  used: number[];
};

const MEASURE_OF: Partial<Record<VitalType, keyof UnitChoices>> = {
  temperature: "temperature",
  weight: "weight",
  bloodGlucose: "glucose",
  urineOutput: "volume",
};

/** A unit word for `type`: the units to read its number in, or null when the word isn't its unit. */
const unitFor = (type: VitalType, word: string | undefined, units: UnitChoices): UnitChoices | null => {
  if (!word) return null;
  const spec = UNIT_WORDS[word];
  if (!spec) return null;
  if ("fixed" in spec) return spec.fixed.includes(type) ? units : null;
  return MEASURE_OF[type] === spec.measure ? { ...units, [spec.measure]: spec.unit } : null;
};

/**
 * A number, optionally with a unit stuck to it after ("99.1", "99.1f", "65kg",
 * "98%", "7h", "99°") or before ("kg65", "bpm97", "°f99"). `bare` when it has none.
 */
const numberToken = (w: string | undefined) => {
  // Thousands commas are part of the number ("1,000 ml"); "1,2" isn't one.
  const m = w ? /^([a-z°%/]+)?((?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?)(°?[a-z%/]+|°)?$/.exec(w) : null;
  if (!m || (m[1] && (m[3] || !(m[1] in UNIT_WORDS)))) return null;
  const unit = m[1] ?? m[3];
  return { value: Number(m[2]!.replace(/,/g, "")), unit, bare: !unit };
};

/** A unit word then a plain number ("kg 65", "bpm 97"): the number, or null. */
const numberAfterUnit = (unit: string | undefined, next: string | undefined) => {
  const n = unit && unit in UNIT_WORDS ? numberToken(next) : null;
  return n?.bare ? n : null;
};

const CONNECTORS = new Set([":", "=", "-", "is", "was", "are", "were", "of", "at", "about", "around", "~"]);

const readVitalValue = (
  type: VitalType,
  tokens: readonly Token[],
  start: number,
  free: (i: number) => boolean,
  units: UnitChoices,
): Omit<FoundVital, "type"> | null => {
  let i = start;
  while (i < tokens.length && free(i) && CONNECTORS.has(tokens[i]!.w) && tokens[i]!.w !== "at") i++;
  const w = (k: number) => (free(k) ? tokens[k]?.w : undefined);

  if (type === "bloodPressure") {
    // "mmhg 130/85", "mmhg130/85": the unit before its number.
    const before = w(i) === "mmhg" ? [i++] : [];
    const m = /^(mmhg)?(\d{2,4})\/(\d{2,4})(mmhg)?$/.exec(w(i) ?? "");
    if (m && [before.length, m[1], m[4]].filter(Boolean).length <= 1) {
      const used = [...before, i];
      if (!before.length && !m[1] && w(i + 1) === "mmhg") used.push(i + 1);
      return { reading: { systolic: Number(m[2]), diastolic: Number(m[3]) }, units, used };
    }
    if (/^\d{2,4}$/.test(w(i) ?? "") && w(i + 1) === "over" && /^\d{2,4}$/.test(w(i + 2) ?? ""))
      return {
        reading: { systolic: Number(w(i)), diastolic: Number(w(i + 2)) },
        units,
        used: [...before, i, i + 1, i + 2],
      };
    return null;
  }
  if (type === "bowelMovement") {
    if ((w(i) === "type" || w(i) === "bristol") && /^[1-7]$/.test(w(i + 1) ?? ""))
      return { reading: { bristol: Number(w(i + 1)) }, units, used: [i, i + 1] };
    const t = /^t?([1-7])$/.exec(w(i) ?? "");
    if (t && !(w(i + 1) && /^(am|pm|min|mins|hours?|hrs?)$/.test(w(i + 1)!)))
      return { reading: { bristol: Number(t[1]) }, units, used: [i] };
    return { reading: { bristol: null }, units, used: [] };
  }
  // "c 37.2", "kg 65": a unit word before its number.
  const afterUnit = numberAfterUnit(w(i), w(i + 1));
  const unitBefore = afterUnit && unitFor(type, w(i), units);
  if (afterUnit && unitBefore)
    return { reading: { value: afterUnit.value }, units: unitBefore, used: [i, i + 1] };
  const n = numberToken(w(i));
  // "Total sugars 15 g": a food's, never a blood sugar.
  if (type === "bloodGlucose" && /^(?:g|grams?)$/.test(w(i + 1) ?? "")) return null;
  if (!n) return type === "urineOutput" ? { reading: { value: null }, units, used: [] } : null;
  // "37.2c", "c37.2", "37.2 c", or "65 kg"; "7 hours", "fl oz" (two words).
  let readUnits = units;
  const used = [i];
  if (n.unit) {
    const u = unitFor(type, n.unit, units);
    if (!u) return null;
    readUnits = u;
  } else {
    const next = w(i + 1);
    if (next === "fl" && w(i + 2) === "oz" && type === "urineOutput") {
      readUnits = { ...units, volume: "fl oz" };
      used.push(i + 1, i + 2);
    } else {
      const u = unitFor(type, next, units);
      if (u) {
        readUnits = u;
        used.push(i + 1);
      }
    }
  }
  return { reading: { value: n.value }, units: readUnits, used };
};

/**
 * The reading typed just before a label ("97 o2", "74 bpm hr", "140/78 bp"),
 * ending right at it. Less sure than a label-first one, so only a value the
 * field accepts counts ("7 hr sleep" isn't a heart rate of 7).
 */
const readValueBefore = (
  type: VitalType,
  tokens: readonly Token[],
  label: number,
  free: (i: number) => boolean,
  units: UnitChoices,
): Omit<FoundVital, "type"> | null => {
  for (const start of [label - 1, label - 2]) {
    if (start < 0) continue;
    const value = readVitalValue(type, tokens, start, (i) => i >= start && i < label && free(i), units);
    if (!value || value.used[0] !== start || Math.max(...value.used) !== label - 1) continue;
    if (toReading({ type, ...value }).warnings.some((w) => w.blocking)) continue;
    return value;
  }
  return null;
};

/**
 * "fever 3": a bare number after "fever" that no body temperature has in
 * either unit is how bad the fever is, a rated symptom rather than a reading.
 */
const isFeverRating = (words: readonly string[], tokens: readonly Token[], value: Omit<FoundVital, "type">) =>
  words.join(" ") === "fever" &&
  value.used.length === 1 &&
  !!numberToken(tokens[value.used[0]!]?.w)?.bare &&
  (["c", "f"] as const).every((temperature) =>
    toReading({ type: "temperature", ...value, units: { ...value.units, temperature } }).warnings.some(
      (w) => w.blocking,
    ),
  );

type LabelledVital = FoundVital & { label: number[]; value: number[] };

/**
 * Vitals by their keywords. A keyword reads the number after it ("o2 97"), or,
 * with none after it, the number before it ("97 o2", "74 hr"). A number between
 * two keywords stays the first's ("hr 74 o2"), unless the first has its own
 * number before it and the second has no other ("74 hr 97 o2").
 */
const findVitals = (tokens: readonly Token[], taken: ReadonlySet<number>, units: UnitChoices) => {
  const used = new Set<number>();
  // "tylenol one and a half weight 142": an amount read as one is the dose's, never a reading's.
  const free = (i: number) => !taken.has(i) && !used.has(i) && !tokens[i]?.joined;
  const found: LabelledVital[] = [];
  const seen = new Set<VitalType>();
  const add = (v: LabelledVital) => {
    if (seen.has(v.type)) return;
    seen.add(v.type);
    found.push(v);
    for (const i of v.used) used.add(i);
  };
  const labelled = (type: VitalType, label: number[], value: Omit<FoundVital, "type">): LabelledVital => ({
    type,
    ...value,
    label,
    value: value.used,
    used: [...label, ...value.used],
  });

  // Keywords with no number after them, to read the number before them. One
  // that reads without a number ("bm", "urine") keeps that `blank` reading
  // when there's none before it either ("4 bm" is type 4, as "bm 4" is).
  type Orphan = { type: VitalType; label: number[]; blank?: Omit<FoundVital, "type"> };
  const orphans: Orphan[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (!free(i)) continue;
    let orphan: Orphan | undefined;
    for (const [words, type] of VITAL_WORDS) {
      if (seen.has(type)) continue;
      if (!words.every((word, k) => free(i + k) && tokens[i + k]?.w === word)) continue;
      const label = words.map((_, k) => i + k);
      const value = readVitalValue(type, tokens, i + words.length, free, units);
      if (value && isFeverRating(words, tokens, value)) continue;
      if (!value || !value.used.length) {
        orphan ??= { type, label, ...(value && { blank: value }) };
        continue;
      }
      add(labelled(type, label, value));
      orphan = undefined;
      break;
    }
    if (orphan) orphans.push(orphan);
  }

  for (const o of orphans) {
    if (seen.has(o.type) || !o.label.every(free)) continue;
    const start = o.label[0]!;
    // "metformin 2 weight one forty two": its number comes after it, in words, and the one before is the dose's.
    const after = o.label.at(-1)! + 1;
    const next = /^(?:is|was)$/.test(tokens[after]?.w ?? "") ? after + 1 : after;
    const spoken = spelledNumber(
      tokens.map((token) => token.w),
      next,
    );
    const least =
      o.type === "respiratoryRate"
        ? MIN_BREATHS
        : o.type === "bloodGlucose" && units.glucose !== "mg/dL"
          ? MIN_MMOL
          : MIN_READING;
    // "5 glucose forty five grams carbs": the number after it is counted in grams, and no reading.
    const counted = spoken && AMOUNT_UNITS.test(tokens[next + spoken.length]?.w ?? "");
    const likely = spoken && spoken.value >= least && !counted;
    const before = readValueBefore(o.type, tokens, start, free, units);
    // "98.6 temp seventy two pulse", "16 respirations nine pm": a number that is a likely reading is this label's.
    const own =
      before &&
      "value" in before.reading &&
      (before.reading.value ?? 0) >= least &&
      !toReading({ type: o.type, ...before }).warnings.some((w) => w.blocking);
    if (likely && before && !own && !o.blank && !SPAN_OF_TIME.test(tokens[next + spoken.length]?.w ?? ""))
      continue;
    if (before) {
      add(labelled(o.type, o.label, before));
      continue;
    }
    if (o.blank) {
      add(labelled(o.type, o.label, o.blank));
      continue;
    }
    // "74 hr 97 o2": the keyword before took this number, but has its own before it.
    const prev = found.findIndex((f) => f.value.length && Math.max(...f.value) === start - 1);
    if (prev < 0) continue;
    const p = found[prev]!;
    p.value.forEach((i) => used.delete(i));
    const mine = readValueBefore(o.type, tokens, start, free, units);
    const theirs =
      mine && readValueBefore(p.type, tokens, p.label[0]!, (i) => free(i) && !mine.used.includes(i), units);
    if (!mine || !theirs) {
      p.value.forEach((i) => used.add(i));
      continue;
    }
    found[prev] = labelled(p.type, p.label, theirs);
    theirs.used.forEach((i) => used.add(i));
    add(labelled(o.type, o.label, mine));
  }

  found.sort((a, b) => a.label[0]! - b.label[0]!);
  return {
    found: found.map(({ type, reading, units, used }): FoundVital => ({ type, reading, units, used })),
    used,
  };
};

/**
 * The least a number in words after a label may be to be its reading ("weight one forty two"), and not something
 * else's ("101 fever, one tylenol", "142 weight three days ago").
 */
const MIN_READING = 30;
const MIN_BREATHS = 8;
/** The least a sugar reading in mmol/L is. */
const MIN_MMOL = 2;

/** Whether two numbers with no label can be a blood pressure's. */
const isBarePressure = ({ systolic, diastolic }: { systolic: number; diastolic: number }) =>
  systolic >= 60 && systolic <= 260 && diastolic >= 30 && diastolic < systolic;

/** Numbers whose unit says which vital they are, and bare blood pressures, with no keyword. */
const findImplied = (tokens: readonly Token[], taken: ReadonlySet<number>, units: UnitChoices) => {
  const found: FoundVital[] = [];
  const used = new Set<number>();
  // "138 over 80" is a blood pressure where it is all that's said: in a sentence it may be anything.
  const words = tokens.map(({ w }) => w);
  const spoken = words.includes("over") && !taken.size ? wholePressure(words, 0) : null;
  if (spoken && ["", "mmhg"].includes(words.slice(spoken.length).join(" "))) {
    const { systolic, diastolic } = spoken;
    const all = tokens.map((_, i) => i);
    return {
      found: [{ type: "bloodPressure" as const, reading: { systolic, diastolic }, units, used: all }],
      used: new Set(all),
    };
  }
  for (let i = 0; i < tokens.length; i++) {
    if (taken.has(i) || used.has(i)) continue;
    const w = tokens[i]!.w;
    const bp = /^(\d{2,3})\/(\d{2,3})$/.exec(w);
    if (bp) {
      const systolic = Number(bp[1]);
      const diastolic = Number(bp[2]);
      if (isBarePressure({ systolic, diastolic })) {
        const u = [i];
        if (tokens[i + 1]?.w === "mmhg") u.push(i + 1);
        found.push({ type: "bloodPressure", reading: { systolic, diastolic }, units, used: u });
        u.forEach((k) => used.add(k));
      }
      continue;
    }
    // "kg 65", "bpm 97": the unit before its number.
    const afterUnit = IMPLYING_UNITS[w] && !taken.has(i + 1) ? numberAfterUnit(w, tokens[i + 1]?.w) : null;
    if (afterUnit) {
      const type = IMPLYING_UNITS[w]!;
      if (found.some((f) => f.type === type)) continue;
      found.push({
        type,
        reading: { value: afterUnit.value },
        units: unitFor(type, w, units) ?? units,
        used: [i, i + 1],
      });
      used.add(i).add(i + 1);
      continue;
    }
    const n = numberToken(w);
    if (!n) continue;
    const unitWord = n.unit ?? tokens[i + 1]?.w;
    const type = unitWord ? IMPLYING_UNITS[unitWord] : undefined;
    if (!type || found.some((f) => f.type === type)) continue;
    const readUnits = unitFor(type, unitWord, units) ?? units;
    const u = n.unit ? [i] : [i, i + 1];
    found.push({ type, reading: { value: n.value }, units: readUnits, used: u });
    u.forEach((k) => used.add(k));
  }
  return { found, used };
};

const rangeMessage = (field: VitalFieldSpec, units: UnitChoices, label: string) => {
  const { min, max } = fieldRange(field, units);
  const unit = fieldUnitLabel(field, units);
  const what = field.integer ? "a whole number" : "a number";
  return `${label}: enter ${what} from ${min.toLocaleString("en-US")} to ${max.toLocaleString("en-US")}${unit ? ` ${unit}` : ""}.`;
};

const EPSILON = 1e-6;

/** A found vital as a stored reading (canonical units), with its warnings. */
const toReading = (v: FoundVital): { reading: VitalReading; warnings: QuickEntryWarning[] } => {
  const spec = VITALS[v.type];
  const warnings: QuickEntryWarning[] = [];
  const values: Record<string, number | null> = {};
  for (const field of spec.fields) {
    const typed = v.reading[field.key];
    if (typed == null) {
      values[field.key] = null;
      continue;
    }
    const label = spec.fields.length > 1 ? field.label : spec.label;
    const canonical = fromDisplay(field, typed, v.units);
    values[field.key] = canonical;
    if (field.integer && !Number.isInteger(typed)) {
      warnings.push({ message: rangeMessage(field, v.units, label), blocking: true });
    } else if (canonical < field.min - EPSILON || canonical > field.max + EPSILON) {
      warnings.push({ message: rangeMessage(field, v.units, label), blocking: true });
    } else if (isUnusual(field, canonical)) {
      warnings.push({ message: `${label}: that's unusual. Double-check it before saving.`, blocking: false });
    }
  }
  if (v.type === "bloodPressure" && values.systolic != null && values.diastolic != null) {
    if (values.diastolic >= values.systolic) warnings.push({ message: BP_ORDER_MESSAGE, blocking: true });
  }
  const reading = { type: v.type, ...values } as unknown as VitalReading;
  if (v.type === "bowelMovement" && values.bristol == null)
    (reading as { bristol: number | null }).bristol = null;
  return { reading, warnings };
};

// ---------------------------------------------------------------------------
// Names: medications and providers
// ---------------------------------------------------------------------------

type NameMatch<T> = { item: T; score: number; used: number[] };

/**
 * The words in a medication's directions that can be a brand name ("Tylenol"
 * in "Tylenol, for pain"): not what it is for ("for pain"), where it goes
 * ("to left knee"), how to take it, or a symptom ("if nausea"). Its reason
 * never names it.
 */
const brandWords = (med: QuickEntryMedication) =>
  new Set(
    wordsOf((med.directions ?? "").replace(/\bfor\b[^,;.]*/gi, " ").replace(APPLICATION_SITE, " ")).filter(
      (w) =>
        !DIRECTION_WORDS.has(w) && !SYMPTOM_STEMS.some((stem) => !stem.includes(" ") && w.startsWith(stem)),
    ),
  );

/** Forms a medication comes in: a directions clause of one of these ("Syrup, after dinner") isn't a brand. */
const FORM_WORDS = new Set(
  (
    "syrup liquid solution suspension elixir cream ointment gel lotion " +
    "drop drops patch spray inhaler powder"
  ).split(" "),
);

/**
 * Words of an instruction in directions, beyond how to take it ("crush",
 * "refrigerate", "brand: …"): a clause with one is never a brand.
 */
const INSTRUCTION_WORDS = new Set(
  (
    "crush crushed mix mixed stir shake well sprinkle open split cut break chew slowly whole store keep " +
    "refrigerate refrigerated cold avoid rinse drink place insert rub do not dont don hold skip stop check " +
    "ask call as directed prescribed only brand generic same"
  ).split(" "),
);

/**
 * The brand names in a medication's directions: a clause that is a brand word
 * alone, less numbers and units ("Tylenol, for pain", "(Lipitor)", "Brand:
 * Lasix"). A clause that is an instruction ("Take with applesauce", "Crush
 * tablet") or a form ("Syrup") names none.
 */
const brandNames = (med: QuickEntryMedication) => {
  const words = brandWords(med);
  const stripped = (med.directions ?? "").replace(/\bfor\b[^,;.]*/gi, " ").replace(APPLICATION_SITE, " ");
  return new Set(
    stripped.split(/[,;.:()\n]/).flatMap((clause) => {
      const left = wordsOf(clause).filter((w) => !/\d/.test(w) && !/^(?:mg|mcg|g|ml|units?|iu)$/.test(w));
      const [w] = left;
      if (left.length !== 1 || w!.length < 4 || !words.has(w!)) return [];
      return INSTRUCTION_WORDS.has(w!) || FORM_WORDS.has(w!) ? [] : [w!];
    }),
  );
};

/**
 * Everyday words that begin or nearly spell a medication's name ("done" and
 * donepezil, "can" and candesartan): they name one only when they are its
 * whole name word, never as a prefix or a near miss. A short form people type
 * for a name ("met" for metformin) isn't one.
 */
const EVERYDAY_WORDS = new Set([
  "and",
  "ate",
  "bus",
  "can",
  "car",
  "card",
  "cart",
  "dig",
  "don",
  "done",
  "fin",
  "flu",
  "fun",
  "fur",
  "lack",
  "last",
  "late",
  "later",
  "lip",
  "list",
  "lit",
  "lose",
  "pan",
  "plan",
  "pot",
  "pro",
  "ram",
  "ran",
  "sit",
  "ten",
  "time",
  "war",
]);

/**
 * How well `tokens` (by index) name a medication: 1 exact, 0.9 a prefix … 0.8 a brand word, 0.7 a near miss,
 * 0 none. The words at `isSaid` end in an "'s" that is a dose wording's "is" (`saidIs`), not the name's.
 */
const matchMedication = (
  med: QuickEntryMedication,
  tokens: readonly Token[],
  idx: readonly number[],
  isSaid: ReadonlySet<number> = new Set(),
): NameMatch<QuickEntryMedication> | null => {
  const nameWords = wordsOf(med.name);
  if (!nameWords.length) return null;
  const otherWords = brandWords(med);
  let best = 0;
  const used = new Set<number>();
  for (const i of idx) {
    const words = wordsOf(isSaid.has(i) ? tokens[i]!.w.slice(0, -2) : tokens[i]!.w);
    if (words.length !== 1) continue;
    const t = words[0]!;
    if (t.length < 3 || /^\d/.test(t)) continue;
    let score = 0;
    if (nameWords.includes(t)) score = nameWords[0] === t ? 1 : 0.95;
    else if (EVERYDAY_WORDS.has(t) && !otherWords.has(t)) score = 0;
    else if (nameWords[0]!.startsWith(t)) score = 0.9;
    else if (nameWords.some((n) => n.startsWith(t))) score = 0.85;
    else if (t.length >= 4 && otherWords.has(t)) score = 0.8;
    else if (
      t.length >= 4 &&
      nameWords.some((n) => n.length >= 4 && editDistance(t, n) <= (n.length >= 8 ? 2 : 1))
    )
      score = 0.7;
    if (score > 0) {
      used.add(i);
      best = Math.max(best, score);
    }
  }
  return best > 0 ? { item: med, score: best, used: [...used] } : null;
};

const matchMedications = (
  context: QuickEntryContext,
  tokens: readonly Token[],
  idx: readonly number[],
  isSaid: ReadonlySet<number> = new Set(),
) =>
  context.medications
    .map((m) => matchMedication(m, tokens, idx, isSaid))
    .filter((m): m is NameMatch<QuickEntryMedication> => !!m)
    .sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name))
    .filter((m, _, all) => m.score >= all[0]!.score - 0.15)
    .slice(0, 3);

/** How well the words name a provider: a whole practice name, or a clinician's name word of 3+ letters. */
const matchProvider = (
  provider: QuickEntryProvider,
  tokens: readonly Token[],
  idx: readonly number[],
): NameMatch<QuickEntryProvider> | null => {
  const nameWords = wordsOf(provider.name).filter((w) => !HONORIFICS.has(w));
  if (!nameWords.length) return null;
  const typed = idx.map((i) => ({ i, w: wordsOf(tokens[i]!.w).join("") }));
  const person = isPersonType(provider.type);
  const used: number[] = [];
  let score = 0;
  if (person) {
    for (const { i, w } of typed) {
      if (w.length < 3 || HONORIFICS.has(w)) continue;
      const exact = nameWords.indexOf(w);
      const s = exact >= 0 ? (exact === nameWords.length - 1 ? 0.95 : 0.85) : 0;
      if (s > 0) {
        used.push(i);
        score = Math.max(score, s);
      }
    }
    // "dr lee": the honorific goes with the name.
    for (const i of [...used]) if (HONORIFICS.has(wordsOf(tokens[i - 1]?.w ?? "").join(""))) used.push(i - 1);
  } else {
    // Every word of the name, in order, among the typed words.
    const words = typed.map((t) => t.w);
    for (let s = 0; s + nameWords.length <= words.length; s++) {
      if (nameWords.every((n, k) => words[s + k] === n)) {
        score = 1;
        used.push(...typed.slice(s, s + nameWords.length).map((t) => t.i));
        break;
      }
    }
    if (!score && nameWords.length > 1) {
      // The name's first word alone, when it's distinctive ("Riverside" for "Riverside Dialysis").
      const first = typed.find((t) => t.w === nameWords[0] && t.w.length >= 4);
      if (first) {
        score = 0.8;
        used.push(first.i);
      }
    }
  }
  return score > 0 ? { item: provider, score, used } : null;
};

const matchProviders = (context: QuickEntryContext, tokens: readonly Token[], idx: readonly number[]) => {
  const matches = context.providers
    .map((p) => matchProvider(p, tokens, idx))
    .filter((m): m is NameMatch<QuickEntryProvider> => !!m)
    .sort((a, b) => b.score - a.score);
  // One provider per typed word: the best one.
  const claimed = new Set<number>();
  return matches.filter((m) => {
    if (m.used.some((i) => claimed.has(i) && !HONORIFICS.has(tokens[i]!.w))) return false;
    m.used.forEach((i) => claimed.add(i));
    return true;
  });
};

// ---------------------------------------------------------------------------
// One part
// ---------------------------------------------------------------------------

type PartTime = {
  spec: TimeSpec | null;
  /** Read back, for what happened: now when the period said has begun but its usual hour hasn't come. */
  past: ResolvedTime;
  /** Read back at the period's usual hour, even ahead: how `noteAhead` tells a plan from a log. */
  usual: ResolvedTime;
  future: ResolvedTime;
};

const timeOf = (spec: TimeSpec | null, context: QuickEntryContext): PartTime => {
  const resolve = (direction: TimeDirection) =>
    spec
      ? resolveTime(spec, { now: context.now, timeZone: context.timeZone, direction })
      : { at: context.now, allDay: false };
  const usual = resolve("past");
  const underway = !!spec && periodUnderway(spec, context);
  return {
    spec,
    past: underway ? { at: context.now, allDay: false } : usual,
    usual,
    future: resolve("future"),
  };
};

const futureWarning = (at: Date, context: QuickEntryContext): QuickEntryWarning[] =>
  at.getTime() > context.now.getTime() + DEVICE_FUTURE_SKEW_MS
    ? [{ message: FUTURE_DATE_MESSAGE, blocking: true }]
    : [];

const reading = (
  kind: ActionKind,
  action: AssistantAction,
  confidence: number,
  warnings: QuickEntryWarning[] = [],
): QuickEntryReading => ({ kind, label: KIND_LABELS[kind], actions: [action], confidence, warnings });

type PartState = {
  text: string;
  tokens: Token[];
  time: PartTime;
  /** Word indexes not taken by the time phrase. */
  free: number[];
  context: QuickEntryContext;
  /** The status of a dose in the part before, for "gave metformin and lisinopril". */
  previousDose: DoseStatus | null;
  /** Words a vital or dose reading took, which a symptom can't use ("slept 7", "gave 2 tablets"). */
  claimed: Set<number>;
  /** The vocabulary's phrases among the free words. */
  vocab: VocabularyMatch[];
  /** The providers the words name, best first. */
  providers: NameMatch<QuickEntryProvider>[];
  /** Those named clearly enough to make the part about them (an event, or a note with a contact verb). */
  naming: NameMatch<QuickEntryProvider>[];
  /** The provider whose page the box is on, when the words name none: a note or event links it. */
  pageProvider?: NameMatch<QuickEntryProvider>;
  /** The repeat the line says ("every monday"), as RRULE text: its todo repeats. Its words aren't free. */
  repeatRule?: string;
  /** What a `labs:` part says, when it reads whole. */
  labs?: LabResult[] | null;
};

const roleIdx = (s: PartState, ...roles: VocabularyRole[]) =>
  s.vocab.filter((m) => roles.includes(m.entry.role)).flatMap((m) => m.used);
const hasRole = (s: Pick<PartState, "vocab">, ...roles: VocabularyRole[]) =>
  s.vocab.some((m) => roles.includes(m.entry.role));
/** The providers a note links: those named clearly, else the page's. */
const linkedProviders = (s: PartState) =>
  s.naming.length ? s.naming : s.pageProvider ? [s.pageProvider] : [];
/** Whether the part is about a provider: one named clearly, or the page's. */
const aboutProvider = (s: PartState) => s.naming.length > 0 || !!s.pageProvider;

/**
 * Whether a match names its provider clearly: a clinician's last name or a
 * title with a name ("Dr. Elena"), a practice's whole name, or its first word
 * as a place or after a verb ("at Riverside", "called Riverside"). A first
 * name alone ("Sandra said") only links when something else makes an event.
 */
const namesClearly = (m: NameMatch<QuickEntryProvider>, tokens: readonly Token[], verb: boolean) =>
  m.score >= 0.95 ||
  m.used.some((i) => HONORIFICS.has(tokens[i]!.w)) ||
  (m.score === 0.8 && (verb || m.used.some((i) => ["at", "to", "from"].includes(tokens[i - 1]?.w ?? ""))));

/** Words between a "no" and the bowel movement it denies: "hasn't really had a good bowel movement". */
const OF_MOVEMENT = /^(?:had|have|an?|any|really|good|normal)$/;

/**
 * Whether all that was found is a bowel movement told as why a dose was given, not one that happened: "gave
 * lactulose because she's had no bowel movement since Monday".
 */
const isDoseReason = (s: PartState, found: readonly FoundVital[]) => {
  if (!found.every((f) => f.type === "bowelMovement" && "bristol" in f.reading && f.reading.bristol === null))
    return false;
  const first = Math.min(...found.flatMap((f) => f.used));
  const name = knownMedicationWords(s.context, s.tokens, s.free, new Set()).find((k) => k < first);
  if (name === undefined || !s.free.some((k) => k < name && DOSE_VERBS[s.tokens[k]!.w] === "given"))
    return false;
  const last = Math.max(...found.flatMap((f) => f.used));
  const lead = s.tokens.findIndex(
    (t, k) => k > name && k <= first && (REASON_LEADS.has(t.w) || t.w === "for"),
  );
  if (lead < 0) return false;
  // "for constipation had a bowel movement at 9": one that happened, whatever the dose was for.
  // Only a "no" of the bowel movement itself: not "no fever had bm at 9", "no trouble with bowel movement".
  const missing = s.tokens.some(
    (t, k) =>
      k > lead &&
      k <= last &&
      (isNegating(t.w) || t.w === "without") &&
      s.tokens.slice(k + 1, first).every((o) => OF_MOVEMENT.test(o.w)),
  );
  const between = s.tokens.slice(lead + 1, first);
  // "for no bm had a large bm at 9", "no bm yesterday": more told of it than since when keeps it a vital.
  if (last + 1 < s.tokens.length && s.tokens.findIndex((t) => t.w === "since") !== last + 1) return false;
  if (s.tokens.slice(last + 1).some((t) => /^(?:had|has|bms?|bowel|went)$/.test(t.w))) return false;
  return missing || (s.tokens[lead]!.w === "for" && between.every((t) => DETERMINERS.has(t.w)));
};

const vitalReadings = (s: PartState, forced: boolean): QuickEntryReading[] => {
  const taken = new Set(s.tokens.map((_, i) => i).filter((i) => !s.free.includes(i)));
  const keyword = findVitals(s.tokens, taken, s.context.units);
  for (const i of keyword.used) taken.add(i);
  const implied = findImplied(s.tokens, taken, s.context.units);
  const found = [
    ...keyword.found,
    ...implied.found.filter((f) => !keyword.found.some((k) => k.type === f.type)),
  ];
  if (!found.length || (!forced && isDoseReason(s, found))) return [];
  const used = new Set([...keyword.used, ...implied.used]);
  for (const i of used) s.claimed.add(i);
  const rest = s.free.filter((i) => !used.has(i));
  const converted = found.map(toReading);
  const at = s.time.past.at;
  const note = meaningful(s.tokens, rest) ? truncate(rawOf(s.tokens, rest), TIMELINE_LIMITS.body) : null;
  const warnings = [...converted.flatMap((c) => c.warnings), ...futureWarning(at, s.context)];
  const onlyBareBp = !keyword.found.length;
  const confidence = forced ? 1 : onlyBareBp ? (note ? 0.5 : 0.8) : 0.95;
  return [
    reading(
      "vital",
      { type: "logVital", readings: converted.map((c) => c.reading), note, occurredAt: at.toISOString() },
      confidence,
      warnings,
    ),
  ];
};

// ---------------------------------------------------------------------------
// Nutrition
// ---------------------------------------------------------------------------

type NutritionAmount = {
  value: number;
  measure: "volume" | "energy";
  units: UnitChoices;
  used: number[];
};

/** An amount with a drink's or a food's unit at `i`: "8 oz", "8oz", "8 fl oz", "200 ml", "600 kcal". */
const nutritionAmount = (
  tokens: readonly Token[],
  i: number,
  free: (i: number) => boolean,
  units: UnitChoices,
): NutritionAmount | null => {
  const n = free(i) ? numberToken(tokens[i]!.w) : null;
  if (!n) return null;
  const next = (k: number) => (free(k) ? tokens[k]?.w : undefined);
  const [unit, used] = n.unit
    ? [NUTRITION_UNITS[n.unit], [i]]
    : next(i + 1) === "fl" && next(i + 2) === "oz"
      ? [NUTRITION_UNITS["fl oz"], [i, i + 1, i + 2]]
      : [NUTRITION_UNITS[next(i + 1) ?? ""], [i, i + 1]];
  if (!unit) return null;
  return { value: n.value, measure: unit.measure, units: { ...units, [unit.measure]: unit.unit }, used };
};

/** The portion said at `i` ("half", "a quarter", "all of"), with its words. */
const portionAt = (tokens: readonly Token[], i: number, free: (i: number) => boolean) => {
  for (const [words, portion] of PORTION_WORDS) {
    if (!words.every((word, k) => free(i + k) && tokens[i + k]!.w === word)) continue;
    const used = words.map((_, k) => i + k);
    if (free(i + words.length) && tokens[i + words.length]!.w === "of") used.push(i + words.length);
    return { portion, used };
  }
  return null;
};

/** A food word after a verb, past an article or a possessive: "lunch" of "had her lunch". */
const mealAt = (tokens: readonly Token[], i: number, free: (i: number) => boolean) => {
  while (free(i) && MEAL_LEADS.has(tokens[i]!.w)) i++;
  return free(i) && MEAL_WORDS.has(tokens[i]!.w) ? i : null;
};

/** Words that end what was eaten or drunk: the rest is the note ("lunch with her tea"). */
const TITLE_ENDS = new Set([
  ...FOOD_VERBS,
  ...DRINK_VERBS,
  ...HAD_VERBS,
  ...["with", "for", "but", "because", "and", "then", "so", "while", "after", "before", "at", "in", "on"],
  ...["she", "he", "they", "it", "i", "we", "was", "is", "very", "not", "no"],
]);
const TITLE_WORDS = 4;

/** What was eaten or drunk: the words from `from` on, past "of" or "the", until one that ends it or names a symptom. */
const nutritionTitleAt = (tokens: readonly Token[], from: number, free: (i: number) => boolean) => {
  let i = from;
  while (free(i) && FILLER.has(tokens[i]!.w) && !TITLE_ENDS.has(tokens[i]!.w)) i++;
  const used: number[] = [];
  while (
    free(i) &&
    !TITLE_ENDS.has(tokens[i]!.w) &&
    !numberToken(tokens[i]!.w) &&
    !hasSymptomWord(tokens, [i]) &&
    used.length < TITLE_WORDS
  )
    used.push(i++);
  return used.length ? { lead: from, used } : null;
};

/** A nutrition amount above its limit, in the user's unit. */
const nutritionLimitWarning = (amount: NutritionAmount, value: number): QuickEntryWarning[] => {
  const { max } = NUTRITION_LIMITS[amount.measure];
  if (value <= max + EPSILON) return [];
  const most = `${measureToDisplay(amount.measure, max, amount.units).toLocaleString("en-US")} ${UNIT_LABEL[amount.units[amount.measure]]}`;
  return [
    {
      message:
        amount.measure === "volume" ? `A drink can be at most ${most}.` : `Calories can be at most ${most}.`,
      blocking: true,
    },
  ];
};

/** Words for what left the body, whose amount nobody drank: "output 300 ml", "urine 200 ml". */
const PASSED_OUT = /^(?:output|urine|emesis|vomit|drain)/;

/**
 * One food or one drink. A food is a food verb ("ate", or "had") and the portion
 * after it ("ate half lunch", "had most of supper", "ate all of dinner 600 kcal"),
 * or a food word after it, all eaten ("ate lunch", "had her snack"); a drink, a
 * drink verb and an amount with a volume unit ("drank 8 oz water"; "had" only
 * right before it), or that amount alone on a line that names no symptom ("200 ml
 * juice", "juice 200 ml"). Either takes the calories said with it. The first verb that reads one is its verb. "had" on a line naming a
 * known medication is the dose's. Words a vital or dose took aren't read. What
 * was eaten or drunk is the words after the portion or amount (else after the
 * verb); the rest, the note. Forced (`f:`), a portion needs no verb ("f: half lunch").
 */
const nutritionReadings = (s: PartState, forced: boolean): QuickEntryReading[] => {
  const free = (i: number) => i < s.tokens.length && s.free.includes(i) && !s.claimed.has(i);
  const { tokens, context } = s;
  const amounts: NutritionAmount[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const amount = nutritionAmount(tokens, i, free, context.units);
    if (!amount) continue;
    amounts.push(amount);
    i = Math.max(...amount.used);
  }
  const energy = amounts.find((a) => a.measure === "energy");
  const volume = amounts.find((a) => a.measure === "volume");
  // Read over every word of the part, a dose's too: "had lunch had tylenol" is no food.
  const namesMedication = knownMedicationWords(context, tokens, s.free, new Set()).length > 0;
  const word = (i: number) => tokens[i]!.w;
  /** Whether what was had, from `k` past small words, is a medication by the dose reader's words: "her drops". */
  const hadMedication = (k: number) => {
    while (k < tokens.length && FILLER.has(word(k))) k++;
    return k < tokens.length && (DOSE_FORM_WORDS.has(word(k)) || GENERIC_MEDS.has(word(k)));
  };
  const had = (i: number) => HAD_VERBS.has(word(i)) && !namesMedication;
  const eats = (i: number) => FOOD_VERBS.has(word(i)) || had(i);
  const drinks = (i: number) =>
    DRINK_VERBS.has(word(i)) ||
    (had(i) && volume?.used[0] === i + 1 && !hadMedication(Math.max(...volume.used) + 1));
  // A bare amount is a drink with no symptom said, after only small words ("200 ml juice", "about 200 ml
  // juice") or what was drunk ("juice 200 ml", its title); not "vomited 200 ml", "gave 15 ml lactulose",
  // "drained 50 ml" or "200 ml vomit".
  const drunkAlone = (amount: NutritionAmount) => {
    // Only before the amount: "water 8 oz before blood test" was drunk.
    if (hasSymptomWord(tokens, s.free) || s.free.some((i) => i < amount.used[0]! && PASSED_OUT.test(word(i))))
      return null;
    const named = s.free.filter(
      (i) => i < amount.used[0]! && !FILLER.has(word(i)) && !ROUGH_AMOUNT_WORDS.has(word(i)),
    );
    if (!named.length) return { title: null };
    const ends = named.at(-1)!;
    const between = s.free.filter((i) => i > ends && i < amount.used[0]!);
    const names = (i: number) =>
      free(i) &&
      !TITLE_ENDS.has(word(i)) &&
      !(word(i) in DOSE_VERBS) &&
      !numberToken(word(i)) &&
      !/(?:ed|ing)$/.test(word(i));
    const run = named.every((i, k) => k === 0 || i === named[k - 1]! + 1);
    if (
      !run ||
      named.length > TITLE_WORDS ||
      !named.every(names) ||
      !between.every((i) => ROUGH_AMOUNT_WORDS.has(word(i)))
    )
      return null;
    return { title: { lead: named[0]!, used: named } };
  };
  /** The food said after the verb at `i`: its portion's words, or none for a food word alone. */
  const foodAfter = (i: number) => {
    const portion = portionAt(tokens, i + 1, free);
    // "had half of her pills", "had a quarter tab": a dose's part, no food.
    if (portion && HAD_VERBS.has(word(i)) && hadMedication(Math.max(...portion.used) + 1)) return null;
    if (portion) return portion;
    return mealAt(tokens, i + 1, free) !== null ? { portion: MEAL_PORTION, used: [] as number[] } : null;
  };

  type Read = {
    verb?: number;
    food: { portion: Portion; used: number[] } | null;
    title?: { lead: number; used: number[] } | null;
  };
  let found: Read | null = null;
  for (const i of s.free) {
    if (!free(i)) continue;
    const food = eats(i) ? foodAfter(i) : null;
    if (food || (volume && drinks(i))) {
      found = { verb: i, food };
      break;
    }
  }
  if (!found) {
    const lead = s.free.find(free);
    const food = forced && lead !== undefined && !eats(lead) ? portionAt(tokens, lead, free) : null;
    if (food) found = { food };
    else {
      const alone = volume ? drunkAlone(volume) : null;
      if (!alone) return [];
      found = { food: null, title: alone.title };
    }
  }
  const { verb } = found;
  const verbUsed = verb === undefined ? [] : [verb];

  let details:
    | { item: "food"; portion: Portion; energy: number | null }
    | { item: "drink"; volume: number; energy?: number };
  let core: number[];
  let used: number[];
  let warnings: QuickEntryWarning[];
  const kcal = energy ? measureFromDisplay("energy", energy.value, energy.units) : null;
  const energyWarnings = energy && kcal !== null ? nutritionLimitWarning(energy, kcal) : [];
  if (found.food) {
    details = { item: "food", portion: found.food.portion, energy: kcal };
    warnings = energyWarnings;
    core = found.food.used.length ? found.food.used : verbUsed;
    used = [...verbUsed, ...found.food.used, ...(energy?.used ?? [])];
  } else {
    const mL = measureFromDisplay("volume", volume!.value, volume!.units);
    details = { item: "drink", volume: mL, ...(kcal !== null && { energy: kcal }) };
    warnings = [...nutritionLimitWarning(volume!, mL), ...energyWarnings];
    core = volume!.used;
    // Words just before the amount that only say it's rough are its own: "about 200 ml".
    const rough: number[] = [];
    for (let i = core[0]! - 1; free(i) && ROUGH_AMOUNT_WORDS.has(word(i)); i--) rough.push(i);
    used = [...verbUsed, ...rough, ...volume!.used, ...(energy?.used ?? [])];
  }

  const taken = (i: number) => free(i) && !used.includes(i);
  const title =
    found.title ??
    nutritionTitleAt(tokens, Math.max(...core) + 1, taken) ??
    (verb !== undefined && verb < core[0]! ? nutritionTitleAt(tokens, verb + 1, taken) : null);
  const titleUsed = title ? [...title.used] : [];
  for (const i of [...used, ...titleUsed]) s.claimed.add(i);
  const rest = s.free.filter(
    (i) => !used.includes(i) && !titleUsed.includes(i) && !(title && i >= title.lead && i < title.used[0]!),
  );
  const note = meaningful(tokens, rest) ? truncate(rawOf(tokens, rest), TIMELINE_LIMITS.body) : null;
  const at = s.time.past.at;
  const action: AssistantAction = {
    type: "logNutrition",
    ...details,
    title: title ? truncate(rawOf(tokens, title.used), TIMELINE_LIMITS.title) : null,
    note,
    occurredAt: at.toISOString(),
  };
  const confidence = forced ? 1 : verb !== undefined ? 0.9 : 0.85;
  return [reading("nutrition", action, confidence, [...warnings, ...futureWarning(at, context)])];
};

const TABLET_WORDS = /^(tablets?|tabs?|capsules?|caps?|pills?)$/;
/** A measure's name spoken in full, which the record writes short. */
const SPOKEN_MEASURE = /^(milligrams?|micrograms?|grams?|millilit(?:er|re)s?)$/;
/** Measures an amount is written in, by the word typed or spoken for them. */
const MEASURES = new Map([
  ...["mg", "milligram", "milligrams"].map((w): [string, string] => [w, "mg"]),
  ...["mcg", "microgram", "micrograms"].map((w): [string, string] => [w, "mcg"]),
  ...["g", "gram", "grams"].map((w): [string, string] => [w, "g"]),
  ...["ml", "mls", "cc", "milliliter", "milliliters", "millilitre", "millilitres"].map(
    (w): [string, string] => [w, "ml"],
  ),
]);
/** How many words the count at `i` takes: "2", "two", "a", "twenty one"; 0 when it isn't one. */
const countLength = (words: readonly string[], i: number) =>
  /^(\d+(?:\.\d+)?|one|two|three|four|an?)$/.test(words[i] ?? "")
    ? 1
    : (spelledNumber(words, i)?.length ?? 0);

/**
 * How many words a tablet's strength at `i` takes when a tablet word follows it ("10 mg tablets",
 * "10mg tabs", "ten milligram tablet"), or 0: a measure before a tablet is its strength, not the amount.
 */
const strengthLength = (words: readonly (string | undefined)[], i: number) => {
  const w = words[i] ?? "";
  // Thousands commas are part of the number: "two 1,000 mg tablets".
  const joined = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?([a-z]+)$/.exec(w);
  const number = joined
    ? 0
    : /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(w)
      ? 1
      : (spelledNumber(words as string[], i)?.length ?? 0);
  const length = joined
    ? MEASURES.has(joined[1]!)
      ? 1
      : 0
    : number && MEASURES.has(words[i + number] ?? "")
      ? number + 1
      : 0;
  return length && TABLET_WORDS.test(words[i + length] ?? "") ? length : 0;
};

/** A strength as the record writes it ("10mg", "ten milligram" are "10 mg"), or null when it isn't one. */
const strengthMeasure = (words: readonly string[]) => {
  const joined =
    words.length === 1 ? /^((?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?)\s*([a-z]+)$/i.exec(words[0]!) : null;
  const [number, unit] = joined ? [[joined[1]!], joined[2]!] : [words.slice(0, -1), words.at(-1) ?? ""];
  const short = MEASURES.get(unit.toLowerCase());
  const spoken = spelledNumber(number, 0);
  const value =
    number.length === 1 && /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(number[0]!)
      ? Number(number[0]!.replace(/,/g, ""))
      : spoken?.length === number.length
        ? spoken.value
        : null;
  return short && value !== null ? `${value} ${short}` : null;
};

/**
 * The strength said before a tablet (`words`), unless it is the medication's saved one, which the record
 * already shows: a different strength, or one with none saved, stays in the amount.
 */
const strengthSaid = (words: readonly string[], med: QuickEntryMedication) => {
  const said = strengthMeasure(words);
  const saved = med.strength ? strengthMeasure(med.strength.trim().split(/\s+/)) : null;
  return said && said === saved ? null : (said ?? words.join(" "));
};

const findAmount = (tokens: readonly Token[], idx: readonly number[]) => {
  const at = (k: number) => (idx.includes(k) ? tokens[k]!.w : undefined);
  // The part's words where they lie, a word outside it unread: an amount's words run together.
  const words = tokens.map((t, k) => (idx.includes(k) ? t.w : undefined));
  for (const i of idx) {
    const w = tokens[i]!.w;
    // "two 10 mg tablets": the count and its tablets, the strength between them.
    const count = countLength(words as string[], i);
    const strength = count && strengthLength(words, i + count);
    if (strength) return Array.from({ length: count + strength + 1 }, (_, k) => i + k);
    // "10 mg tablet" is one tablet; "10 mg tablets" doesn't say how many, so the strength stands, as typed.
    const alone = strengthLength(words, i);
    if (alone && !/s$/.test(words[i + alone]!)) return Array.from({ length: alone + 1 }, (_, k) => i + k);
    const joined = /^(\d+(?:\.\d+)?|½)([a-z]+)$/.exec(w);
    if (joined && AMOUNT_UNITS.test(joined[2]!)) return [i];
    const isCount = /^(\d+(?:\.\d+)?|\d\/\d|½|half|quarter|one|two|three|four)$/.test(w);
    if (isCount && AMOUNT_UNITS.test(at(i + 1) ?? "")) return [i, i + 1];
    // A number with thousands commas, only with its unit: "1,000 mg", "2,000units" ("1,2" is a list).
    const grouped = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?([a-z]+)?$/.exec(w);
    if (grouped && AMOUNT_UNITS.test(grouped[1] ?? at(i + 1) ?? "")) return grouped[1] ? [i] : [i, i + 1];
    if ((w === "half" || w === "a" || w === "an") && at(i + 1) === "a" && AMOUNT_UNITS.test(at(i + 2) ?? ""))
      return [i, i + 1, i + 2];
    if ((w === "a" || w === "an") && AMOUNT_UNITS.test(at(i + 1) ?? "") && !/^doses?$/.test(at(i + 1) ?? ""))
      return [i, i + 1];
    // A number spoken in words: "forty milligrams", "twenty five mg", "a hundred and fifty mcg".
    const spoken = spelledNumber(words as string[], i);
    if (spoken && spoken.value > 0 && AMOUNT_UNITS.test(at(i + spoken.length) ?? ""))
      return Array.from({ length: spoken.length + 1 }, (_, k) => i + k);
  }
  return [];
};

/** Count words a dose can be typed in; digits, decimals and fractions are read by `countValue`. */
const COUNT_WORDS = new Map([
  ["½", 0.5],
  ["half", 0.5],
  ["quarter", 0.25],
  ["one", 1],
  ["two", 2],
  ["three", 3],
  ["four", 4],
]);
const MAX_COUNT = 20;
const COUNT_LINKS = new Set(["of", "a", "an"]);
const COUNT_OWNERS = new Set(["the", "her", "his", "my", "their"]);

const countValue = (w: string) => {
  const named = COUNT_WORDS.get(w);
  if (named !== undefined) return named;
  const fraction = /^(\d)\/(\d)$/.exec(w);
  if (fraction) return Number(fraction[2]) ? Number(fraction[1]) / Number(fraction[2]) : null;
  return /^\d+(?:\.\d+)?$/.test(w) ? Number(w) : null;
};
const isCount = (value: number | null): value is number => value !== null && value > 0 && value <= MAX_COUNT;

/** A count as the record writes it: `word`, but one of several words as they were typed ("1 1/2"). */
const countSaid = (token: Token, word: string) =>
  token.joined && /^\d/.test(word) ? rawOf([token], [0]).replace(/[.!?]+$/, "") : word;

/** Units a dose is counted in. A measure ("500 mg", "5 ml") can't take a bare count. */
const COUNTED_UNITS = new Map(
  [
    "tablet",
    "tab",
    "capsule",
    "cap",
    "pill",
    "unit",
    "puff",
    "drop",
    "spray",
    "teaspoon",
    "tablespoon",
    "sachet",
    "dose",
    "inhalation",
  ].flatMap((unit) => [
    [unit, { one: unit, many: `${unit}s` }],
    [`${unit}s`, { one: unit, many: `${unit}s` }],
  ]),
);
for (const w of ["patch", "patches"]) COUNTED_UNITS.set(w, { one: "patch", many: "patches" });
for (const w of ["tsp", "tbsp"]) COUNTED_UNITS.set(w, { one: w, many: w });

/** The usual dose's unit, when it is a count and a unit ("2 tablets", "half a tablet"). */
const usualUnit = (dose: string | null | undefined) => {
  const m = /^(?:\d+(?:\.\d+)?|\d\/\d|½|half|quarter|one|two|three|four|an?)\s*(?:an?\s+)?([a-z]+)$/i.exec(
    dose?.trim() ?? "",
  );
  return m ? COUNTED_UNITS.get(m[1]!.toLowerCase()) : undefined;
};

/** The amount a typed count records, in the usual dose's unit when it has one. */
const countedAmount = (word: string, value: number, dose: string | null | undefined) => {
  const unit = usualUnit(dose);
  if (!unit) return word;
  const article = /^[aeio]/.test(unit.one) ? "an" : "a";
  if (word === "half") return `half ${article} ${unit.one}`;
  if (word === "quarter") return `quarter of ${article} ${unit.one}`;
  return `${word} ${value <= 1 ? unit.one : unit.many}`;
};

/** Whether the usual dose is more than one counted unit ("2 tablets", not "1 tablet" or "500 mg"). */
const isSeveralUnits = (dose: string | null | undefined) =>
  !!usualUnit(dose) && (countValue(dose!.trim().split(/\s+/)[0]!.toLowerCase()) ?? 0) > 1;

const MEASURE = /^(\d+(?:\.\d+)?)\s*([a-z]+)$/i;

/**
 * What a fraction or decimal that is exactly the strength records. It names one unit of
 * the medication, so the usual dose when that is one unit or the same measure.
 * A usual "2 tablets" would double what was typed, so there the typed amount stands.
 */
const amountAtStrength = (typed: string, med: QuickEntryMedication) => {
  const strength = MEASURE.exec(med.strength?.trim() ?? "");
  const dose = med.dose?.trim() ?? "";
  const measure = MEASURE.exec(dose);
  const sameMeasure =
    !!strength &&
    !!measure &&
    Number(measure[1]) === Number(strength[1]) &&
    measure[2]!.toLowerCase() === strength[2]!.toLowerCase();
  return sameMeasure || (/^(?:1|one|an?)\s/i.test(dose) && usualUnit(dose)) ? dose : typed;
};

/**
 * A measured amount with its number or unit spoken in words, as the record writes it:
 * "forty milligrams" is "40 mg", "5 milliliters" "5 ml". Null for anything else, a count
 * ("two tablets") or an amount typed short ("500 mg"), which are kept as typed.
 */
const spokenMeasure = (tokens: readonly Token[], used: readonly number[]) => {
  const words = used.map((i) => tokens[i]!.w);
  const joined =
    words.length === 1 ? /^(\d+(?:\.\d+)?|\d{1,3}(?:,\d{3})+(?:\.\d+)?)([a-z]+)$/.exec(words[0]!) : null;
  const [number, unit] = joined ? [[joined[1]!], joined[2]!] : [words.slice(0, -1), words.at(-1)!];
  const short = MEASURES.get(unit);
  if (!short) return null;
  const spoken = spelledNumber(number, 0);
  if (spoken && spoken.length === number.length) return `${spoken.value} ${short}`;
  const digits =
    number.length === 1 && /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(number[0]!) ? number[0]! : null;
  return digits !== null && SPOKEN_MEASURE.test(unit) ? `${digits} ${short}` : null;
};

/** The amount typed with a unit; a fraction at the strength ("1/2 mg" at 0.5 mg) reads as `amountAtStrength`. */
const typedAmount = (tokens: readonly Token[], used: readonly number[], med: QuickEntryMedication) => {
  // A full stop that goes on into the sentence ("5 ml. lactulose") is no part of the amount.
  const raw = rawOf(tokens, used).replace(/\.$/, "");
  const measured = spokenMeasure(tokens, used);
  if (measured) return measured;
  // "two 10 mg tablets" records the count and its tablets.
  const words = used.map((i) => tokens[i]!.w);
  // A strength other than the saved one stays: "one 20 mg tablet" of a 10 mg medication.
  const count = countLength(words, 0);
  const between = count && strengthLength(words, count);
  if (between) {
    const counted = rawOf(tokens, used.slice(0, count));
    const other = strengthSaid(words.slice(count, count + between), med);
    return `${counted}${other ? ` ${other}` : ""} ${rawOf(tokens, [used.at(-1)!]).replace(/\.$/, "")}`;
  }
  // "10 mg tablet", with no count, is one; "20 mg tablet" of a 10 mg medication is one 20 mg tablet.
  const alone = strengthLength(words, 0);
  if (alone && alone === used.length - 1) {
    const other = strengthSaid(words.slice(0, alone), med);
    return other ? `${other} ${words.at(-1)}` : `1 ${words.at(-1)}`;
  }
  const [word, unit] = used.map((i) => tokens[i]!.w);
  if (used.length !== 2 || !/^(?:\d\/\d|½)$/.test(word!)) return raw;
  const strength = MEASURE.exec(med.strength?.trim() ?? "");
  if (!strength || Number(strength[1]) !== countValue(word!) || strength[2]!.toLowerCase() !== unit)
    return raw;
  return amountAtStrength(raw, med);
};

/** Words in directions that describe how to take a medication; only another word there can be a brand. */
const DIRECTION_WORDS = new Set(
  (
    "take takes taking give use apply inhale swallow chew dissolve by mouth orally with without before after " +
    "during food foods meal meals water milk juice breakfast lunch dinner supper snack bedtime morning " +
    "afternoon evening night nightly daily weekly monthly once twice times every each hour hours needed " +
    "tablet tablets capsule capsules pill pills dose doses empty stomach full glass day days week weeks " +
    "when while then until left right side"
  ).split(" "),
);

/**
 * The place a medication goes in its directions ("to left knee", "under the
 * tongue"), up to punctuation or a word that starts how or when to take it.
 */
const APPLICATION_SITE =
  /\b(?:to|on|onto|into|in|under|over|around|behind)\b[^,;.\n]*?(?=[,;.\n]|\b(?:once|twice|thrice|daily|nightly|weekly|monthly|hourly|every|times|as|at|before|after|with|without|when|while|until|for|by|then|per)\b|$)/gi;

/**
 * Whether the word at `i` really names this medication, so a number beside it
 * is about the medication: its name, or a brand word in its directions. A
 * symptom, what it is for ("for arthritis"), where it goes ("to knee"), a word
 * of how to take it, or (without a verb) a short partial name ("arm" for Armour) doesn't.
 */
const namesMedication = (
  med: QuickEntryMedication,
  tokens: readonly Token[],
  i: number,
  { verb = false } = {},
) => {
  if (hasSymptomWord(tokens, [i])) return false;
  const score = matchMedication(med, tokens, [i])?.score ?? 0;
  const word = wordsOf(tokens[i]!.w)[0] ?? "";
  if (score >= 0.85 && word.length < 4 && !wordsOf(med.name).includes(word)) return verb;
  return score > 0;
};

/**
 * The numbers typed next to the word at `u` that continue the medication's
 * name in that direction: the 3 of "omega 3", the 5 of "5 htp". "omega 3
 * times" is a number of times, so that 3 stays out.
 */
const nameNumbers = (
  med: QuickEntryMedication,
  tokens: readonly Token[],
  u: number,
  step: 1 | -1,
  open: (k: number) => boolean,
) => {
  const nameWords = wordsOf(med.name);
  const word = wordsOf(tokens[u]!.w)[0] ?? "";
  const exact = nameWords.indexOf(word);
  const at =
    exact >= 0
      ? exact
      : nameWords.findIndex((n) => n.startsWith(word) || (n.length >= 4 && editDistance(word, n) <= 2));
  const found: number[] = [];
  if (at < 0) return found;
  for (let j = at + step, k = u + step; /^\d/.test(nameWords[j] ?? ""); j += step, k += step) {
    if (!open(k) || tokens[k]!.w !== nameWords[j]) break;
    if (step === 1 && NOT_SEVERITY_AFTER.test(tokens[k + 1]?.w ?? "")) break;
    found.push(k);
  }
  return found;
};

/**
 * Whether the number at `k` is a rating's, never a count: a scale's top ("eight
 * out of 10 metformin") or a whole number after "a" ("a four furosemide").
 */
const isRating = (tokens: readonly Token[], k: number) => {
  const word = (i: number) => tokens[i]?.w ?? "";
  if (word(k - 1) === "out" || (word(k - 1) === "of" && word(k - 2) === "out")) return true;
  return /^an?$/.test(word(k - 1)) && (countValue(word(k)) ?? 0) >= 1;
};

/** Whether a usual dose is two or more tablets, capsules or pills, which "a Tylenol" is one of. */
const isSeveralTablets = (dose: string | null | undefined) =>
  isSeveralUnits(dose) && /\b(?:tab|cap|pill|gel ?cap|softgel)/i.test(dose ?? "");

/**
 * What was typed beside a medication's words: a count directly before them
 * ("3 tylenol", "half a tylenol") or after ("tylenol 2", "tylenol x2"), and
 * numbers that are no count: its strength after them ("lisinopril 10") or a
 * number in its name ("omega 3"), returned together as `strength`. Only
 * words `free` keeps are read.
 */
const typedBeside = (
  tokens: readonly Token[],
  free: (k: number) => boolean,
  m: NameMatch<QuickEntryMedication>,
  { wantCount, verb }: { wantCount: boolean; verb: boolean },
) => {
  const open = (k: number) => free(k) && !m.used.includes(k);
  const naming = m.used.filter((i) => namesMedication(m.item, tokens, i, { verb }));
  const strengths = (m.item.strength?.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  let count: { used: number[]; amount: string } | null = null;
  const strength: number[] = [];
  let partAmount: string | null = null;
  let wholeAtStrength = false;
  const counted = (k: number, word: string, links: number[]) => {
    const value = countValue(word);
    if (!count && isCount(value) && !isSpanOfTime(tokens, k))
      count = { used: [k, ...links], amount: countedAmount(countSaid(tokens[k]!, word), value, m.item.dose) };
  };
  if (wantCount)
    for (const u of naming) {
      const links: number[] = [];
      let k = u - 1 - nameNumbers(m.item, tokens, u, -1, open).length;
      // "2 of the lasix", "2 of her lasix": whose it is links a count only after "of".
      while (
        links.length < 2 &&
        open(k) &&
        (COUNT_LINKS.has(tokens[k]!.w) || (COUNT_OWNERS.has(tokens[k]!.w) && tokens[k - 1]?.w === "of"))
      )
        links.push(k--);
      if (open(k) && !isRating(tokens, k)) counted(k, tokens[k]!.w, links);
    }
  for (const u of naming) strength.push(...nameNumbers(m.item, tokens, u, -1, open));
  for (const u of naming) {
    const inName = nameNumbers(m.item, tokens, u, 1, open);
    strength.push(...inName);
    const k = u + 1 + inName.length;
    if (!open(k) || (NOT_SEVERITY_AFTER.test(tokens[k + 1]?.w ?? "") && !isHeartRate(tokens, k + 1)))
      continue;
    const w = tokens[k]!.w;
    const times = /^[x×](\d+(?:\.\d+)?)$/.exec(w);
    if (times) {
      if (wantCount) counted(k, times[1]!, []);
    } else if (/^\d/.test(w) && strengths.includes(countValue(w) ?? NaN)) {
      strength.push(k);
      if (wantCount && /[./]/.test(w)) partAmount ??= amountAtStrength(w, m.item);
      else if (wantCount) wholeAtStrength = true;
    } else if (wantCount) counted(k, w, []);
  }
  return {
    count,
    strength,
    partAmount,
    wholeAtStrength,
  };
};

/**
 * The words of a "no" that opens the part and is about a symptom or trouble,
 * not the dose: "no pain" in "no pain gave tylenol", "no chest pain after
 * metformin given". The phrase's last word decides, so "no pain meds" and "no
 * pain relief" still negate, as does any word that names a medication.
 */
const symptomPhrase = (
  tokens: readonly Token[],
  free: readonly number[],
  medications: readonly QuickEntryMedication[],
  negation: number,
  verb: number,
) => {
  if (negation !== free[0] || tokens[negation]!.w !== "no") return null;
  const namesOne = (i: number) =>
    medications.some(
      (m) => namesMedication(m, tokens, i) || (matchMedication(m, tokens, [i])?.score ?? 0) >= 0.85,
    );
  let between = free.filter((i) => i > negation && i < verb);
  if (SAID_AFTER.has(tokens[verb]!.w)) {
    // A verb said after its medication: the phrase ends before the dose's own name, its helpers
    // and its amount ("no pain 2 tylenol was given").
    let k = between.length;
    while (k > 0 && PASSIVE_HELPERS.has(tokens[between[k - 1]!]!.w)) k--;
    const helpers = k;
    while (k > 0 && namesOne(between[k - 1]!)) k--;
    if (k < helpers) {
      const leads = (i: number) =>
        OWNER_LEADS.has(tokens[i]!.w) ||
        AMOUNT_LEADS.has(tokens[i]!.w) ||
        AMOUNT_UNITS.test(tokens[i]!.w) ||
        /^\d/.test(tokens[i]!.w) ||
        countValue(tokens[i]!.w) !== null;
      while (k > 0 && leads(between[k - 1]!)) k--;
      between = between.slice(0, k);
    }
  }
  const end = between.findIndex((i) => PHRASE_ENDS.has(tokens[i]!.w));
  const head = end < 0 ? between : between.slice(0, end);
  const last = head.at(-1);
  if (last === undefined) return null;
  const lastWord = tokens[last]!.w;
  if (/killer|reliever/.test(lastWord)) return null;
  if (!TROUBLE_WORDS.has(lastWord) && !hasSymptomWord(tokens, [last])) return null;
  return head.some(namesOne) ? null : [negation, ...head];
};

const PRONOUNS = new Set(["her", "his", "him", "them", "their", "the", "a", "an", "my", "she", "he"]);

/** Words a dose line on a medication's page can have besides its verb and a count: "gave it", "gave her 1". */
const PAGE_DOSE_WORDS = new Set([...PRONOUNS, "it", "its", "this", "that", "one's"]);

/**
 * On a medication's page, a dose line that names no medication ("gave 1",
 * "gave it", "skipped", "refused") is a dose of that medication: its verb
 * said (or the line forced to a dose), and nothing else left but a count and
 * pronouns. Null anywhere else, or when other words are left ("gave a bath").
 */
const pageDose = (
  s: PartState,
  nameIdx: readonly number[],
  { said, amountUsed }: { said: boolean; amountUsed: readonly number[] },
) => {
  const med = s.context.medications.find((m) => m.id === s.context.page?.medicationId);
  if (!med || !said) return null;
  let count: { used: number[]; amount: string } | null = null;
  const used: number[] = [];
  for (const i of nameIdx) {
    const w = s.tokens[i]!.w;
    const value = countValue(w);
    if (!count && !amountUsed.length && isCount(value))
      count = { used: [i], amount: countedAmount(countSaid(s.tokens[i]!, w), value, med.dose) };
    else if (PAGE_DOSE_WORDS.has(w)) used.push(i);
    else return null;
  }
  return { match: { item: med, score: 1, used } as NameMatch<QuickEntryMedication>, count };
};

/**
 * A dose's readings when its amount can't be told from what was `said`: one Save waits on, then each amount to
 * pick: those the line said (`amounts`) first, and the usual dose.
 */
const askedAmount = (
  dose: QuickEntryReading,
  said: string,
  usualDose: string | null | undefined,
  why = `“${said}” can be read more than one way.`,
  amounts: readonly (string | null | undefined)[] = [],
) => {
  const choices: string[] = [];
  for (const amount of [...amounts, usualDose]) {
    const choice = amount?.trim();
    if (choice && !choices.some((other) => sameAmount(other, choice))) choices.push(choice);
  }
  const message = `Choose the amount: ${why}`;
  const withAmount = (amount: string | null) =>
    dose.actions.map((action) => (action.type === "logDose" ? { ...action, amount } : action));
  const asks: QuickEntryReading = {
    ...dose,
    actions: withAmount(null),
    warnings: [...dose.warnings, { message, blocking: true }],
    asksAmount: true,
  };
  return [
    asks,
    ...choices.map((choice, i) => ({
      ...dose,
      actions: withAmount(choice),
      confidence: dose.confidence - (i + 1) * 0.001,
      amountChoice: choice,
    })),
  ];
};

/** The amount of a count and the part said after it, though what follows left it in doubt: "one and a half". */
const countWithPart = (
  tokens: readonly Token[],
  count: readonly number[],
  dose: string | null | undefined,
) => {
  const from = Math.min(...count);
  const mixed = count.length
    ? mixedAt(
        tokens.map((token) => token.w),
        from,
      )
    : null;
  if (!mixed || mixed.length < 2) return null;
  const words = tokens.slice(from, from + mixed.length);
  return countedAmount(rawOf(words, [...words.keys()]), mixed.value, dose);
};

/** Whether two amounts say the same: "one tablet" and "1 tablet". */
const sameAmount = (a: string, b: string) => {
  const plain = (amount: string) => {
    // "15ml" is "15 ml", and "1 tab" is "1 tablet": one chip.
    const spaced = amount.toLowerCase().replace(/^(\d+(?:[.,]\d+)?)(?=\p{L})/u, "$1 ");
    const [count = "", ...units] = spaced.split(/\s+/);
    const unit = units.map((u) => u.replace(/^tabs?$/, "tablet").replace(/^caps?$/, "capsule"));
    return [countValue(count) ?? (/^an?$/.test(count) ? 1 : count), ...unit].join(" ").replace(/s$/, "");
  };
  return plain(a) === plain(b);
};

/** The two amounts of a range among the words, each with its unit: "1 or 2 tablets" is "1 tablet" and "2 tablets". */
const rangeAmounts = (
  tokens: readonly Token[],
  free: readonly number[],
  dose: string | null | undefined,
): string[] => {
  const amountOf = (typed: string, unit: string | undefined) => {
    // "ten units" is "10 units", as the usual dose writes it; a small count stays as said.
    const spelled = countValue(typed) === null ? spelledNumber([typed], 0) : null;
    const count = spelled ? String(spelled.value) : typed;
    const value = countValue(count);
    if (!unit) return isCount(value) ? countedAmount(count, value, dose) : null;
    const counted = COUNTED_UNITS.get(unit);
    return value !== null && counted ? countedAmount(count, value, `1 ${counted.one}`) : `${count} ${unit}`;
  };
  for (const i of free) {
    const { w } = tokens[i]!;
    const stuck = RANGE.test(w) ? /^([^-–—]+)[-–—](.*?)(\p{L}*)$/u.exec(w) : null;
    const joined =
      /^(?:to|or|maybe|perhaps|possibly|o|-|–|—)$/.test(tokens[i + 1]?.w ?? "") ||
      (tokens[i - 1]?.w === "between" && tokens[i + 1]?.w === "and");
    if (!stuck && !(isNumberish(tokens, i) && joined && isNumberish(tokens, i + 2))) continue;
    if (isOtherNumber(tokens, i, [])) continue;
    const [from, to] = stuck ? [stuck[1]!, stuck[2]!] : [w, tokens[i + 2]!.w];
    const next = tokens[i + (stuck ? 1 : 3)]?.w ?? "";
    const unit = stuck?.[3] || (AMOUNT_UNITS.test(next) ? next : undefined);
    return [amountOf(from, unit), amountOf(to, unit)].filter((amount) => amount !== null);
  }
  return [];
};

/** A number or a part of one, as an amount may be said: "2", "1,5", "2/5", "half", "three". */
const NUMBERISH = /^(?:\d+,\d{1,2}|\d+(?:\.\d+)?|\d\/\d|\d*[½¼¾⅓⅔⅛]|half|quarters?|thirds?|medi[ao])$/;
/** Whether the word at `i` is a number, in digits or words, or a part of one. */
const isNumberish = (tokens: readonly Token[], i: number) =>
  !!tokens[i] && (NUMBERISH.test(tokens[i].w) || (spelledNumber([tokens[i].w], 0)?.value ?? 0) > 0);
/** Two amounts in one word, with a unit stuck to them or not: "1-2", "1/2–1", "5-10ml". */
const RANGE =
  /^(?:\d+\/\d+|\d+(?:\.\d+)?[½¼¾⅓⅔⅛]?|[½¼¾⅓⅔⅛])[-–—](?:\d+\/\d+|\d+(?:\.\d+)?[½¼¾⅓⅔⅛]?|[½¼¾⅓⅔⅛])\p{L}*$/u;
/** Words between two numbers of one amount: "1 to 2 tablets", "1 or 2", "1 maybe 2". */
const AMOUNT_JOINS = new Set([
  ...["to", "or", "and", "a", "y", "o", "plus", "maybe", "perhaps", "possibly", "-", "–", "—"],
]);
/** Whether "between" at `i` opens a range of amounts: two numbers, and no clock time's words after them. */
const isBetweenAmounts = (tokens: readonly Token[], i: number) =>
  isNumberish(tokens, i + 1) &&
  tokens[i + 2]?.w === "and" &&
  isNumberish(tokens, i + 3) &&
  !/^(?:[ap]\.?m|o['’]?clock|noon|midnight|this|in|tonight|last|yesterday|today|tomorrow|at|on|when|while|before|after)$/.test(
    tokens[i + 4]?.w ?? "",
  );

/*
 * The grammar of what else a number beside a dose may be. An amount is sure only when every number, part of one
 * and range round it is the amount itself or is read here, whole; any other leaves the amount to be asked for.
 * So a wording nobody thought of asks, and never fills in a part of what was said.
 */
/** Small words between a number and what it is of: "half a glass", "half of her lunch". */
const OF_LINKS = new Set([
  "a",
  "an",
  "of",
  "the",
  "her",
  "his",
  "my",
  "their",
  "another",
  "full",
  "de",
  "un",
  "una",
]);
/** What a number may be of that is no dose: time, times, food, drink, distance, or a state ("half asleep"). */
const OTHER_THINGS = new Set(
  (
    "second seconds minute minutes min mins hour hours hr hrs h day days night nights week weeks month months year " +
    "years time times x o'clock oclock am pm a.m p.m a.m. p.m. hora horas minuto minutos dia dias día días vez veces " +
    "oz ounce ounces glass glasses cup cups mug bottle bottles can cans bowl bowls plate slice slices piece pieces " +
    "bite bites sip sips spoon spoons spoonful spoonfuls scoop scoops straw sandwich banana apple cookie cookies " +
    "cracker crackers toast egg eggs lunch dinner breakfast supper meal meals snack snacks milk water juice tea coffee " +
    "applesauce pudding yogurt soup vaso taza comida cena desayuno almuerzo mile miles block blocks steps gallon pint " +
    "quart pound pounds lb lbs shift shifts asleep awake empty gone done percent people visitors"
  ).split(" "),
);
/** A measure that is a drink's or a food's too, once one is named after it: "with 100 ml of water". */
const SERVED = /^(?:ml|mls|cc|tsp|tbsp|teaspoons?|tablespoons?|cucharadas?|cucharaditas?|g|grams?)$/;
/** What such a measure is of that is drunk or eaten: "with 100 ml cold water", "and 45 g carbs". */
const SERVED_THINGS = new Set(
  (
    "water milk juice tea coffee soup applesauce pudding yogurt soda broth ensure honey ale cola smoothie shake " +
    "gatorade pedialyte lemonade formula flush fluid fluids carb carbs agua leche jugo flushed"
  ).split(" "),
);
/** Words for the dose itself: "with a 30 ml dose". */
const DOSE_WORDS = /^(?:doses?|dosage|tablets?|tabs?|pills?|capsules?|caps?)$/;
/** Words that lead what a dose was taken with: "with 2 crackers", "in 2 spoonfuls of pudding". */
const TAKEN_WITH = /^(?:with|w\/|in|into|con|en)$/;
/** Words before a clock hour: "at 8", "by 9". */
const HOUR_LEADS = /^(?:at|@|by|until|till|since|before|after|from|around|about|a|las|past|to)$/;
const SMALL_HOUR_LEADS = /^(?:at|@|by|until|till|since|before|after|las|past)$/;
/** Words that number something, not a dose: "room 4", "dose 2", "day 3". */
const NUMBERED = new Set(
  "shift room bed bay door floor ward unit apt house number no no. # nr dose day week stage step grade age aged page line box chart channel".split(
    " ",
  ),
);
/** Words that take a number back or put another in its place: "no make it 3", "actually 2". */
const CORRECTION =
  /^(?:no|nope|make|actually|sorry|wait|meant|mean|rather|instead|correction|scratch|or|oops|maybe|perhaps|possibly|think|guess)$/;
/** Words after a number that don't say what it is of: "3 now", "3 at 8". */
const NO_THING = new Set(
  (
    "at for later about around after before this that when while in on because since with to by once as again now then " +
    "tonight today yesterday and but so if or total too also already just please she he they i we it her him them more " +
    "extra another other each per a an the of"
  ).split(" "),
);

/** What only a medication is counted in, never a drink: "2 tablets", "10 units" ("500 mg" may be the drink's sodium). */
const DOSE_COUNTS = /^(?:tablets?|tabs?|pills?|capsules?|caps?|units?|puffs?|drops?|patch(?:es)?)$/;

/**
 * Whether the number at `i` measures what a dose was taken with, a drink or food named after it: "with 100 ml of
 * orange juice", "in 2 tbsp applesauce", or with no such word where the dose's own amount is said besides
 * (`counted`): "2 tablets and 240 ml water". Else it may be the dose ("10 ml, water after").
 */
const isServed = (tokens: readonly Token[], i: number, name: readonly number[], counted: boolean) => {
  const word = (k: number) => tokens[k]?.w ?? "";
  if (!SERVED.test(word(i + 1))) return false;
  const of = /^(?:of|de)$/.test(word(i + 2)) ? i + 3 : i + 2;
  // "1 ml hr 84": a heart rate, not an hour.
  if (isHeartRate(tokens, of)) return false;
  // "30 ml milk of magnesia": the medication's own name, not milk.
  if (name.includes(of) && (!OTHER_THINGS.has(word(of)) || [1, 2].some((d) => name.includes(of + d))))
    return false;
  // "lactulose 15 ml water about 240 ml": right after the medication's name it is the dose, whatever comes later.
  // "2 tylenol 240 ml water", "2 tablets of tylenol 240 ml water": its count came before the name.
  let first = i - 1;
  while (name.includes(first)) first--;
  const unit = /^(?:of|de)$/.test(word(first)) ? first - 1 : first;
  const countBefore =
    (first < i - 1 && isNumberish(tokens, first)) ||
    (AMOUNT_UNITS.test(word(unit)) && isNumberish(tokens, unit - 1));
  // "tylenol 240 ml water 2 tablets": a count of the medication itself comes later, and ends the line; not
  // "water with 2 drops of lemon juice", "containing 500 mg sodium".
  const countAfter = tokens.some(
    (_, k) =>
      k > i + 2 &&
      isNumberish(tokens, k) &&
      DOSE_COUNTS.test(word(k + 1)) &&
      !name.includes(k) &&
      (k + 2 === tokens.length || (word(k + 2) === "of" && name.includes(k + 3))) &&
      !/^(?:with|containing|has|had|plus|and|in)$/.test(word(k - 1)),
  );
  const sure = countBefore || countAfter;
  if (counted && first < i - 1 && of === i + 2 && !sure) return false;
  // "10 ml flush 30 ml": a drink said before its measure has the later one, and the first is the dose's.
  const isDrink = (k: number) =>
    SERVED_THINGS.has(word(k)) && !(name.includes(k) && [1, 2].some((d) => name.includes(k + d)));
  const measured = (k: number) => {
    const at = /^(?:with|of|w\/)$/.test(word(k)) ? k + 1 : k;
    return isNumberish(tokens, at) && SERVED.test(word(at + 1)) && !name.includes(at + 2);
  };
  // "with 240 ml water 20 ml": that drink has its measure already.
  const drinkAt = /^(?:with|of|w\/)$/.test(word(i - 1)) ? i - 2 : i - 1;
  const hasOwn = SERVED.test(word(drinkAt - 1)) && TAKEN_WITH.test(word(drinkAt - 3));
  if (counted && isDrink(drinkAt) && !hasOwn) return true;
  // "lactulose at 8 15 ml water about 240 ml": a later measure of nothing named may be the drink's, so neither is.
  const loose = tokens.some(
    (_, k) =>
      k > i + 2 &&
      isNumberish(tokens, k) &&
      SERVED.test(word(k + 1)) &&
      !name.includes(k + 2) &&
      ![k + 2, k + 3, k + 4].some(isDrink),
  );
  if (counted && of === i + 2 && isDrink(of) && loose && !sure) return false;
  const plain = (k: number) =>
    /^\p{L}/u.test(word(k)) && !NO_THING.has(word(k)) && !AMOUNT_UNITS.test(word(k));
  // "cold water", "ginger ale": the drink one word on.
  const at = [of, of + 1].find((k) => isDrink(k) && (k === of || plain(of)));
  let lead = i - 1;
  while (lead > i - 3 && /^(?:about|around|only|just|some|roughly|a)$/.test(word(lead))) lead--;
  const taken = TAKEN_WITH.test(word(lead));
  const said = taken || of > i + 2;
  if (at !== undefined && (said || !(measured(at + 1) || (isDrink(at + 1) && measured(at + 2)))))
    return counted || said;
  // "and 45 g lunch"; "20 ml lunch" may be a dose at lunch.
  if (counted && /^g|^gram/.test(word(i + 1)) && MEAL_WORDS.has(word(of))) return true;
  // "with 100 ml Fanta", never "with 20 ml po", "in 10 ml suspension", "with 20 ml mixed in juice".
  const form = [DOSE_FORM_WORDS, ROUTE_WORDS, EVERYDAY_NAMES, OTHER_THINGS].some((list) =>
    list.has(word(of)),
  );
  return counted && taken && plain(of) && !form && !DOSE_WORDS.test(word(of));
};

/** A span of time's unit: "5 or 10 minutes ago". */
const SPAN_OF_TIME = /^(?:seconds?|secs?|minutes?|mins?|hours?|hrs?)$/;
/** Whether the number at `i` is a time of day, as its lead and its shape say: "at 8", "at 830", "by 8.30". */
const isHourAt = (tokens: readonly Token[], i: number): boolean => {
  const word = (k: number) => tokens[k]?.w ?? "";
  const before = word(i - 1);
  const isNumber = (k: number) => isNumberish(tokens, k) || RANGE.test(word(k));
  // An amount's unit, or a part of it, after it: "at 8 1/2 tablet" says two things or one.
  // "at 8 10 minutes ago" says when twice.
  const spanNext = isNumber(i + 1) && SPAN_OF_TIME.test(word(i + 2));
  // "at 830 2 tablets", "at seven, ten units": the hour's own shape or a comma ends it, and a whole amount follows.
  const ended =
    (/^\d{3,4}$/.test(word(i)) || /,$/.test(tokens[i]?.raw ?? "")) && AMOUNT_UNITS.test(word(i + 2));
  if (AMOUNT_UNITS.test(word(i + 1)) || (isNumber(i + 1) && !spanNext && !ended)) return false;
  // "at 7 not 8", "at 8 or 9".
  if (/^(?:not|or|to|and|-|–)$/.test(before) && isNumber(i - 2) && isHourAt(tokens, i - 2)) return true;
  if (!HOUR_LEADS.test(before) && before !== "from") return false;
  const clock = /^(\d{1,2})[.:h]?(\d\d)$/.exec(word(i));
  if (clock && !/^\d\d$/.test(word(i))) return Number(clock[1]) < 24 && Number(clock[2]) < 60;
  const hour = Number(
    /^(\d{1,2})(?:[-–—]\d{1,2}|ish)?$/.exec(word(i))?.[1] ?? spelledNumber([word(i)], 0)?.value,
  );
  if (!(hour >= 1 && hour < 24)) return false;
  // "from 1 to 2 tablets": a range with its unit; "from 1 to 2" may be one.
  if (AMOUNT_JOINS.has(word(i + 1)) && isNumber(i + 2) && AMOUNT_UNITS.test(word(i + 3))) return false;
  return SMALL_HOUR_LEADS.test(before) || hour > MOST_COUNT_LIKE;
};

/** Whether the "hr" at `i` is a heart rate, by the number after it, not an hour: "1 hr 84", never "1 hr 30 min ago". */
const isHeartRate = (tokens: readonly Token[], i: number) => {
  if (tokens[i]?.w !== "hr" || !isNumberish(tokens, i + 1)) return false;
  const read = spelledNumber(
    tokens.map((token) => token.w),
    i + 1,
  );
  return !SPAN_OF_TIME.test(tokens[i + 1 + (read?.length ?? 1)]?.w ?? "");
};
/** Whether the number at `i` is either end of a span of time: "5 or 10 minutes ago", "1 to 2 hours after lunch". */
const isSpanOfTime = (tokens: readonly Token[], i: number, beside: readonly number[] = []) => {
  const spans = (from: number) =>
    from >= 0 &&
    !beside.includes(from) &&
    isNumberish(tokens, from) &&
    /^(?:or|to|-|–)$/.test(tokens[from + 1]?.w ?? "") &&
    isNumberish(tokens, from + 2) &&
    SPAN_OF_TIME.test(tokens[from + 3]?.w ?? "");
  return spans(i) || spans(i - 2);
};

/**
 * Whether the number at `i` is a time of day with nothing before it to say so: "730", "0800". Beside an amount
 * (`counted`) any such time is; with none said it may be a strength ("tylenol 650", "synthroid 112"), so only a
 * shape no strength has is a time: a leading 0, a quarter hour from 2:15, or a whole hour from 1300 on that the
 * medication's saved `strength` doesn't go into, or goes into too often to be given.
 */
const isBareClock = (
  tokens: readonly Token[],
  i: number,
  counted: boolean,
  strength: string | null | undefined,
) => {
  const { w, joined } = tokens[i]!;
  const clock = /^(\d{1,2}):?(\d\d)$/.exec(w);
  if (joined || !clock || w.length < 3 || Number(clock[1]) > 23 || Number(clock[2]) > 59) return false;
  if (AMOUNT_UNITS.test(tokens[i + 1]?.w ?? "") || isNumberish(tokens, i + 1)) return false;
  if (AMOUNT_JOINS.has(tokens[i - 1]?.w ?? "") && isNumberish(tokens, i - 2)) return false;
  if (tokens.slice(Math.max(0, i - 3), i).some((token) => CORRECTION.test(token.w))) return false;
  if (counted || w.startsWith("0")) return true;
  if (/^(?:15|30|45)$/.test(clock[2]!)) return Number(w) > 200;
  const one = parseFloat(strength ?? "");
  // Nobody gives so many of them: 1900 mg of a 5 mg tablet.
  const units = Number(w) / one;
  // "100 mg/ml": 1500 mg is 15 ml.
  const most = /\//.test(strength ?? "") && !/\bunits?\b/i.test(strength ?? "") ? 100 : 8;
  return Number(w) >= 1300 && clock[2] === "00" && one > 0 && (!Number.isInteger(units) || units > most);
};

/** Whether the word at `i` leads an hour or a reading, so its number may be said in halves: "at one thirty". */
const leadsHalves = (tokens: readonly Token[], i: number) =>
  HOUR_LEADS.test(tokens[i]!.w) || tokens[i]!.w === "over" || VITAL_KEYWORD_WORDS.includes(tokens[i]!.w);

/**
 * Whether the number, part or range at `i` is read whole as something other than a dose's amount. `beside`: the
 * dose's own words, away from which a whole number of some other thing is no doubt ("with her 2 daughters").
 * A number in words is read as its digits.
 */
const isOtherNumber = (
  tokens: readonly Token[],
  i: number,
  name: readonly number[],
  beside: readonly number[] = [],
  strength?: string | null,
): boolean => {
  const spoken = spokenAsDigits(tokens, {
    apart: (a, b) => beside.includes(a) !== beside.includes(b),
    leads: (k) => leadsHalves(tokens, k),
  });
  const moved = (at: readonly number[]) => [...new Set(at.map((k) => spoken!.at[k]!))];
  return spoken
    ? isOtherInDigits(spoken.tokens, spoken.at[i]!, moved(name), moved(beside), strength)
    : isOtherInDigits(tokens, i, name, beside, strength);
};

/**
 * Whether the number at `i` is either end of a share of something else: "3 out of 10" (a score), "2 of 5
 * questions", "1 of 4 rolls"; not "1 of 2 tablets", nor "1 of 2" with nothing after it.
 */
const isShareOfOther = (tokens: readonly Token[], i: number, name: readonly number[]) => {
  const word = (k: number) => tokens[k]?.w ?? "";
  const from = word(i - 1) === "of" ? (word(i - 2) === "out" ? i - 3 : i - 2) : i;
  if (!isNumberish(tokens, from)) return false;
  let to = from + 1;
  if (word(to) === "out") to++;
  if (word(to) !== "of") return false;
  to++;
  while (COUNT_OWNERS.has(word(to))) to++;
  if (!isNumberish(tokens, to) || (i !== from && i !== to)) return false;
  const next = word(to + 1);
  if (AMOUNT_UNITS.test(next) || name.includes(to + 1)) return false;
  return word(to) === "10" || (/^\p{L}/u.test(next) && !NO_THING.has(next) && !DOSE_WORDS.test(next));
};

const isOtherInDigits = (
  tokens: readonly Token[],
  i: number,
  name: readonly number[],
  beside: readonly number[],
  strength: string | null | undefined,
): boolean => {
  const word = (k: number) => tokens[k]?.w ?? "";
  if (isSpanOfTime(tokens, i, beside)) return true;
  if (!name.includes(i) && isBareClock(tokens, i, beside.length > name.length, strength)) return true;
  // "3 instead of 2", "3 rather than 2": the one that wasn't given.
  if (/^(?:instead of|rather than)$/.test(`${word(i - 2)} ${word(i - 1)}`)) return true;
  // "ate half", "drank about half".
  if ([1, 2].some((d) => FOOD_VERBS.has(word(i - d)) || DRINK_VERBS.has(word(i - d)))) return true;
  const isNumber = (k: number) => k >= 0 && (isNumberish(tokens, k) || RANGE.test(word(k)));
  const part = PART_WORD.test(word(i));
  const plain = !part && !RANGE.test(word(i));
  // The number this one goes on from: "1 1/2", "1 and a half", "1 to 2".
  let from = i - 1;
  if (/^(?:a|an|one)$/.test(word(from)) && part) from--;
  if (AMOUNT_JOINS.has(word(from)) && !/^an?$/.test(word(from))) from--;
  const apart =
    from === i || !isNumber(from) || isHourAt(tokens, from) || SMALL_HOUR_LEADS.test(word(from - 1));
  let k = i + 1;
  while (OF_LINKS.has(word(k)) || (MORE_WORDS.has(word(k)) && !part)) k++;
  // "another half an hour ago" is a half, an hour ago.
  const more = part && /^(?:another|extra|other|more)$/.test(word(i - 1)) && word(k + 1) === "ago";
  // Only a part is "half an hour": "1-2 an hour ago" is a count, an hour ago.
  const whole = !part && /^an?$/.test(word(i + 1));
  // "3 times" is itself right after any number; "2 times the usual dose" is an amount.
  const many = plain && from === i - 1;
  const multiple =
    /^(?:times|x)$/.test(word(k)) && /^(?:the|her|his|my|their|as|what|usual|normal|more)$/.test(word(k + 1));
  // "1 hr 84" is a heart rate's, "1 hr 30 min ago" a time.
  const rate = isHeartRate(tokens, k);
  if ((apart || many) && !more && !whole && !multiple && !rate && OTHER_THINGS.has(word(k))) {
    // "half a day", "1 a day": how often, never what a part is of.
    const often = k > i + 1 && /^(?:day|night|week|time)$/.test(word(k));
    if (!often) return true;
  }
  if (apart && isServed(tokens, i, name, beside.length > name.length)) return true;
  // "bottle has 100 ml left", not "2 drops left eye".
  if (apart && beside.length > name.length && AMOUNT_UNITS.test(word(i + 1)) && !beside.includes(i + 1)) {
    if (/^(?:left|remaining)$/.test(word(i + 2)) && (!word(i + 3) || NO_THING.has(word(i + 3)))) return true;
  }
  if (
    isClockPart(
      tokens.map((token) => token.w),
      i + 1,
    ) &&
    apart &&
    !more
  )
    return true;
  if (part && !/^\d\/\d$/.test(word(i))) return false;
  // "pain 4/5", "pain 6 out of 10", "for pain 4/5".
  if (/^\d+\/\d+$/.test(word(i))) {
    const lead = [1, 2, 3].find((d) => !SCORE_LINKS.test(word(i - d)));
    return lead !== undefined && i - lead >= 0 && hasSymptomWord(tokens, [i - lead]);
  }
  if (isRating(tokens, i) || isShareOfOther(tokens, i, name)) return true;
  // "dose 2 of 3", "shift 7 to 3": the end of a number read as something's own; "the 3 of us".
  if (NUMBERED.has(word(i - 1)) && !AMOUNT_UNITS.test(word(i + 1))) return true;
  if (/^(?:of|to|-)$/.test(word(i - 1)) && NUMBERED.has(word(i - 3))) return true;
  if (word(i + 1) === "of" && /^(?:us|them|you)$/.test(word(i + 2))) return true;
  const alone = !AMOUNT_UNITS.test(word(i + 1)) && !isNumber(i + 1);
  // "for pain 4": with no unit after it, a number right after a symptom rates it.
  if (plain && alone && apart && !name.includes(i + 1)) {
    let symptom = i - 1;
    while (SCORE_LINKS.test(word(symptom))) symptom--;
    if (symptom >= 0 && hasSymptomWord(tokens, [symptom])) return true;
  }
  if (isScore(tokens, i, (at) => name.includes(at))) return true;
  // "between 8 and 9": when, once the hours can't be a count.
  const before = word(i - 1);
  if (before === "between" || (before === "and" && word(i - 3) === "between")) {
    const opens = before === "between" ? i : i - 2;
    // "between 10 and 12 units": with its unit it is an amount, however many.
    if (AMOUNT_UNITS.test(word(opens + 3))) return false;
    return !isBetweenAmounts(tokens, opens - 1) || Number(word(opens)) > MOST_COUNT_LIKE;
  }
  if (isHourAt(tokens, i)) return true;
  // A whole number of some other thing, away from the dose's words: "with her 2 daughters", "room 4".
  if (!plain || !alone || !apart || beside.includes(i + 1)) return false;
  // "2 tablets 3 refills left": past a whole amount another number starts something new.
  const counted = name.includes(i - 1) && beside.length > name.length;
  if (beside.includes(i - 1) && !AMOUNT_UNITS.test(before) && !counted) return false;
  if (tokens.slice(Math.max(0, i - 4), i).some((token) => CORRECTION.test(token.w))) return false;

  // "1 maybe even 2 tablets": a number just before the dose's own words may be one of its.
  if (beside.some((b) => b > i && b <= i + 4)) return false;
  const next = word(i + 1);
  return (
    /^\p{L}/u.test(next) &&
    !NO_THING.has(next) &&
    !MORE_WORDS.has(next) &&
    !CORRECTION.test(next) &&
    !DOSE_FORM_WORDS.has(next) &&
    !Object.hasOwn(DOSE_VERBS, next)
  );
};
/**
 * How many were given of how many there were: "1 of 2 tablets", "one out of the three", "1 of her 2 tylenol". The
 * dose is the first number; `of` are the words that tell the rest, for its note. Not a dose's place among several
 * ("dose 1 of 2", "1 of 2 doses"), a rating ("pain 1 of 10") or a part ("half of 2 tablets").
 */
const givenOf = (tokens: readonly Token[], free: readonly number[], names: ReadonlySet<number>) => {
  const word = (k: number) => (free.includes(k) ? tokens[k]!.w : "");
  for (const i of free) {
    const value = countValue(word(i));
    if (!isCount(value) || !Number.isInteger(value) || tokens[i]!.joined) continue;
    if (NUMBERED.has(tokens[i - 1]?.w ?? "") || AMOUNT_JOINS.has(tokens[i - 1]?.w ?? "")) continue;
    if (isScore(tokens, i, () => false) || hasSymptomWord(tokens, [Math.max(0, i - 1)])) continue;
    let k = i + 1;
    if (word(k) === "out") k++;
    if (word(k) !== "of") continue;
    k++;
    if (COUNT_OWNERS.has(word(k)) || /^(?:these|those)$/.test(word(k))) k++;
    const all = countValue(word(k));
    if (!isCount(all) || all <= value || !Number.isInteger(all)) continue;
    const next = tokens[k + 1]?.w ?? "";
    const counted = COUNTED_UNITS.get(next);
    if (/^doses?$/.test(next) || AMOUNT_JOINS.has(next) || isNumberish(tokens, k + 1)) continue;
    if (AMOUNT_UNITS.test(next) && !counted) continue;
    const of = Array.from({ length: k - i }, (_, d) => i + 1 + d);
    // Without a unit it is the dose's only right beside its verb or name, and of nothing else: not "for her knee
    // 3 out of 10", "she ate 2 of 3 meals", "metformin 2 of 3 meals".
    if (!counted) {
      let lead = i - 1;
      while (COUNT_OWNERS.has(tokens[lead]?.w ?? "") || tokens[lead]?.w === "him") lead--;
      const beside = names.has(lead) || names.has(k + 1) || DOSE_VERBS[tokens[lead]?.w ?? ""] === "given";
      const ends = !next || NO_THING.has(next) || names.has(k + 1) || /[,.;:]$/.test(tokens[k]!.raw);
      if (all === 10 || !beside || !ends) continue;
    }
    const unit = counted && free.includes(k + 1) ? [k + 1] : [];
    return {
      at: i,
      of,
      unit,
      amountFor: (dose: string | null | undefined) =>
        countedAmount(tokens[i]!.w, value, counted ? `1 ${counted.one}` : dose),
    };
  }
  return null;
};
/** Words between a symptom and its rating. */
const SCORE_LINKS = /^(?:is|was|a|an|of|at|level|score|about|now|=)$/;

/**
 * The words that leave a dose's amount in doubt, else null: a number, a part of one or a range beside the
 * amount `used` that `isOtherNumber` doesn't read. `left` are the dose's words nothing took, `name` the
 * medication's. A strength beside a count is no part of it ("500 mg 2 tablets").
 */
const unreadAmount = (
  tokens: readonly Token[],
  left: readonly number[],
  used: readonly number[],
  name: readonly number[],
  { dose: usual, strength }: Pick<QuickEntryMedication, "dose" | "strength">,
) => {
  const word = (i: number) => tokens[i]?.w ?? "";
  const said = (from: number, to: number) =>
    rawOf(tokens.slice(from, to + 1), [...tokens.slice(from, to + 1).keys()]);
  const [first, last] = [Math.min(...used), Math.max(...used)];
  const counts = (at: readonly number[]) =>
    at.some((i) => DOSE_FORM_WORDS.has(word(i)) || STUCK_FORM.test(word(i)));
  for (const i of left) {
    // "plus another half an hour ago": the time took the half.
    if (word(i) === "another" && PART_WORD.test(word(i + 1)) && !left.includes(i + 1))
      return said(Math.min(first, i), Math.max(last, i + 1));
    const number =
      isNumberish(tokens, i) ||
      PART_WORD.test(word(i)) ||
      RANGE.test(word(i)) ||
      !!tokens[i]!.joined ||
      STUCK.test(word(i));
    // "insulin between 8 and 10": hours or units, with no amount said to tell by.
    // Of tablets or puffs, nobody gives eight.
    const few =
      /\b(?:tab|cap|pill|puff|patch|spray|drop)/i.test(usual ?? "") && Number(word(i)) > MOST_COUNT_LIKE;
    const between = !used.length && !few && word(i - 1) === "between" && isBetweenAmounts(tokens, i - 1);
    if (!number || (!between && isOtherNumber(tokens, i, name, [...used, ...name], strength))) continue;
    // Words of a longer number, or a small word that is no number here: "one of the nurses", "the second one".
    if (
      /^(?:one|una?|uno)$/.test(word(i)) &&
      (used.length || /^(?:next|last|this|that|the|am|pm|first|for|good)$/.test(word(i - 1))) &&
      !AMOUNT_JOINS.has(word(i + 1)) &&
      !AMOUNT_JOINS.has(word(i - 1))
    )
      continue;
    // "2 tablets metformin 500 mg", "500 mg 2 tablets": a count and its strength.
    const own = [i, i + 1].filter((k) => k === i || AMOUNT_UNITS.test(word(k)));
    const measure = (at: readonly number[]) => at.some((k) => /^(?:\d[\d,.]*)?(?:mg|mcg|g)$/.test(word(k)));
    if (used.length && ((measure(own) && counts(used)) || (counts(own) && measure(used)))) continue;
    return said(Math.min(first, i), Math.max(last, own.at(-1)!));
  }
  return null;
};
/**
 * Another medication named in a dose's part beside the one read (`m`), as said, else null: not in a clause of its
 * own ("gave metformin after her tylenol").
 */
const otherMedication = (s: PartState, m: NameMatch<QuickEntryMedication>, name: number) => {
  for (const [i, token] of s.tokens.entries()) {
    if (
      m.used.includes(i) ||
      hasSymptomWord(s.tokens, [i]) ||
      (matchMedication(m.item, s.tokens, [i])?.score ?? 0) > 0
    )
      continue;
    // "with milk" isn't Milk of Magnesia, nor "syrup" the Cough syrup: an everyday word names one only beside
    // another word of its name.
    const everyday = OTHER_THINGS.has(token.w) || EVERYDAY_NAMES.has(token.w) || DIRECTION_WORDS.has(token.w);
    const named = s.context.medications.some((med) => {
      if ((matchMedication(med, s.tokens, [i])?.score ?? 0) < 0.85) return false;
      const words = wordsOf(med.name);
      const near = [i - 2, i - 1, i + 1, i + 2].some((k) => {
        const [word] = wordsOf(s.tokens[k]?.w ?? "");
        return !!word && (word.length > 2 || k === i + 1) && words.includes(word);
      });
      return !everyday || words.length === 1 || near;
    });
    if (!named) continue;
    let k = i - 1;
    while (
      k >= 0 &&
      k !== name &&
      !OTHER_CLAUSE.has(s.tokens[k]!.w) &&
      !Object.hasOwn(DOSE_VERBS, s.tokens[k]!.w)
    )
      k--;
    if (!OTHER_CLAUSE.has(s.tokens[k]?.w ?? "")) return token.raw.replace(/[,.;:!?]+$/, "");
  }
  return null;
};
/** Forms, foods and other everyday words that are also a part of some medications' names. */
const EVERYDAY_NAMES = new Set(
  (
    "vitamin vitamins syrup liquid cream gel oil powder solution suspension lotion ointment spray inhaler drop drops patch chew gummy " +
    "gummies tea lozenge fish honey ginger garlic lemon orange cherry grape mint cranberry prune bread rice salt sugar " +
    "baby adult extra strength day night time cold hot relief daily multi complex eye ear nose skin"
  ).split(" "),
);
/** Words that open a clause another medication may be told of in, with no dose of it now. */
const OTHER_CLAUSE = new Set([
  ...[
    "after",
    "before",
    "because",
    "since",
    "when",
    "while",
    "until",
    "till",
    "if",
    "instead",
    "not",
    "no",
    "without",
  ],
  ...["than", "for", "from", "but", "as", "like", "due", "replaces", "replacing", "between"],
]);
/** An amount and its unit in one word: "5ml", "0,5ml". */
const STUCK = /^\d[\d.,/]*(?:mg|mcg|g|ml|tablets?|tabs?|units?|puffs?|drops?|capsules?|caps?|pills?)$/;
const STUCK_FORM = /^\d[\d.,/]*(?:tablets?|tabs?|capsules?|caps?|pills?)$/;

/** A dose in an opening clause: below the note reading, one tap away. */
const CLAUSE_DOSE = 0.3;

/** Words before "to give" that make it something meant, not done: "was going to give", "meant to give". */
const INTENT_LEADS = new Set([
  "going",
  "meant",
  "supposed",
  "planned",
  "planning",
  "intended",
  "tried",
  "trying",
  "wanted",
]);
/** Words that say the same without "to": "gonna give". */
const INTENT_WORDS = new Set(["gonna", "wanna"]);
/** Words that say a dose went down only after its name alone: "metformin done", not "metformin refill done". */
const DONE_WORDS = new Set(["done"]);
/** Words that say, without a giving verb, that a dose went down: "had her metformin", "got lisinopril". */
const GIVEN_WORDS = new Set(["had", "got"]);
/** Words after an opening negation that say the dose never went down: "never got lisinopril". */
const NEGATED_GETTING = new Set(["got", "get", "gotten"]);
/** Words before "in" that say a dose went down: "lisinopril is in", "metformin went in". */
const GIVEN_BEFORE_IN = new Set(["is", "was", "went", "are", "were"]);
/**
 * Whether a part's free words say a dose went down without a giving verb
 * ("mom had her metformin", "lisinopril is in"), and nothing negates them.
 */
const saysGiven = (tokens: readonly Token[], free: readonly number[]) =>
  !free.some((i) => isNegating(tokens[i]!.w)) &&
  free.some(
    (i) =>
      GIVEN_WORDS.has(tokens[i]!.w) ||
      (tokens[i]!.w === "in" && free.includes(i - 1) && GIVEN_BEFORE_IN.has(tokens[i - 1]!.w)),
  );
/** Words that open a question ("is metformin done?"), which never says a dose went down. */
const QUESTION_OPENERS = new Set("is was are were has have had did does do".split(" "));
/** Whether the words ask rather than tell: a trailing "?" or a question's opening word. */
const asksQuestion = (tokens: readonly Token[]) =>
  /\?$/.test(tokens.at(-1)?.raw ?? "") || QUESTION_OPENERS.has(tokens[0]?.w ?? "");
/** Giving verbs in the past tense: "will" before one is a name ("Will gave metformin"), not a plan. */
const PAST_GIVING = new Set(["gave", "took", "administered"]);
/** Who a dose was given to that isn't the person cared for: "she gave me…", "gave us…". */
const GIVEN_TO_WRITER = new Set(["me", "us"]);

/**
 * Whether a giving verb at `verb` doesn't say the dose went down: meant but
 * not done ("was going to give", "gonna give", "will give", "I'll give"), given to the writer ("she
 * gave me grief over…"), or a "no" between it and the medication ("gave a
 * firm no on…", "gave no…").
 */
const notGiving = (
  tokens: readonly Token[],
  free: readonly number[],
  verb: number,
  names: ReadonlySet<number>,
) => {
  const before = tokens[verb - 1]?.w ?? "";
  if (INTENT_WORDS.has(before) || (before === "to" && INTENT_LEADS.has(tokens[verb - 2]?.w ?? "")))
    return true;
  if (
    !PAST_GIVING.has(tokens[verb]?.w ?? "") &&
    [before, tokens[verb - 2]?.w ?? ""].some((w) => FUTURE_WORDS.has(w) || /['’]ll$/.test(w))
  )
    return true;
  if (GIVEN_TO_WRITER.has(tokens[verb + 1]?.w ?? "")) return true;
  const name = free.find((i) => i > verb && names.has(i));
  return name !== undefined && free.some((i) => i > verb && i < name && isNegating(tokens[i]!.w));
};

/** Whether the words from `from` name a medication (`names`), filler words aside: "the lisinopril". */
const namesNext = (s: PartState, from: number, names: ReadonlySet<number>) => {
  let k = from;
  while (k < s.tokens.length && !names.has(k) && FILLER.has(s.tokens[k]!.w)) k++;
  return names.has(k);
};

/**
 * Everyday things besides a medication that a refusal, hold or "no" may be about: meals and drinks, care and
 * activities. Only these keep a take-back from the dose beside it; any other word lets it through.
 */
const OTHER_OBJECTS = new Set([
  ...["breakfast", "brunch", "lunch", "dinner", "supper", "food", "meal", "meals", "snack", "snacks"],
  ...["dessert", "soup", "drink", "drinks", "water", "juice", "tea", "coffee", "milk", "fluids"],
  ...["bath", "shower", "wash", "shave", "haircut", "walk", "nap", "exercise", "exercises", "therapy"],
  ...["visit", "visitors", "outing", "massage", "help"],
]);

/** Words that turn a "no" before a medication onto eating: "she wouldn't eat, metformin". */
const EATING = new Set(["eat", "eats", "ate", "eating", "drink", "drank", "drinking"]);

/** Words before a thing said first that make it a when, not what was refused: "at lunch she said no to …". */
const WHEN_LEADS = new Set([
  "at",
  "after",
  "before",
  "during",
  "with",
  "by",
  "since",
  "until",
  "from",
  "for",
]);
/** Words before a thing that say whose or which: "the walk", "her lunch". */
const DETERMINERS = new Set(["a", "an", "the", "her", "his", "their", "my"]);

/**
 * Whether an everyday thing opens the refusal at `at`, its subject aside: "the walk she said no to", what the
 * refusal is about, said first. "at lunch she said no to metformin" says when.
 */
const objectFirst = (s: PartState, at: number) => {
  let k = at - 1;
  while (k >= 0 && REFUSERS.has(s.tokens[k]!.w)) k--;
  if (k === at - 1 || !OTHER_OBJECTS.has(s.tokens[k]?.w ?? "")) return false;
  k--;
  while (k >= 0 && DETERMINERS.has(s.tokens[k]!.w)) k--;
  return !WHEN_LEADS.has(s.tokens[k]?.w ?? "");
};

/**
 * Whether "said no" at `say` says no to a medication (`names`): "said no to the lisinopril", or a name before
 * it that the part ends with ("lisinopril she said no", "the lisinopril she said no to"), or a name ending the
 * part after it ("she said no at 9, metformin"); a time or reason may follow the "no" ("metformin, she said
 * no at 9"). "said no to lunch, took her metformin", "said no to more lisinopril" and "the walk she said no
 * to metformin" say no to something else.
 */
const saysNoToName = (s: PartState, say: number, names: ReadonlySet<number>) => {
  if (objectFirst(s, say)) return false;
  const after = s.tokens[say + 2]?.w;
  if (after === "to" && namesNext(s, say + 3, names)) return true;
  const end = after === "to" ? say + 3 : say + 2;
  // "she said no due to nausea, metformin": the name ends the part, after what was said with the "no".
  let stop = s.tokens.length;
  while (stop > end && names.has(stop - 1)) stop--;
  const named = stop < s.tokens.length;
  const from = end + (STANDS_FOR.has(s.tokens[end]?.w ?? "") ? 1 : 0);
  if (!qualifiedFrom(s, from, stop, names)) return false;
  if (!named) return endsOnName(s, end, say, names, from);
  return (
    (after !== "to" || from > end) &&
    s.free.every(
      (k) => k >= say || ((FILLER.has(s.tokens[k]!.w) || REFUSERS.has(s.tokens[k]!.w)) && !names.has(k)),
    )
  );
};

/** Words opening a reason said after a refusal, which runs on to the part's end: "said no due to nausea". */
const SAID_NO_REASONS = new Set(["because", "cause", "cuz", "due", "since"]);
/**
 * Whether "said no" at `say` gives its reason, maybe after when ("she said no due to nausea", "said no to it
 * at 9 because …"): a refusal, as "refused" is, not the symptom it names.
 */
const saidNoBecause = (s: PartState, say: number) => {
  const w = (k: number) => s.tokens[k]?.w ?? "";
  if (!SAYING.has(w(say)) || w(say + 1) !== "no") return false;
  const from = w(say + 2) === "to" && STANDS_FOR.has(w(say + 3)) ? say + 4 : say + 2;
  const reason = s.tokens.findIndex((t, k) => k >= from && SAID_NO_REASONS.has(t.w));
  return reason >= 0 && qualifiedFrom(s, from, reason, new Set());
};
/**
 * Words saying when or despite what, after a refusal, that a time phrase leaves: "she said no again", "said no
 * earlier", "she said no though".
 */
const SAID_NO_WHEN = new Set(["again", "earlier", "today", "tonight", "yesterday", "anyway", "though"]);

/**
 * Whether the words from `from` to `stop` are only a time or reason said after a refusal, naming no
 * medication (`names`): "at 9", "again this morning", "after lunch", "due to nausea". "at first" (taken back
 * later) and "to lunch" are not.
 */
const qualifiedFrom = (s: PartState, from: number, stop: number, names: ReadonlySet<number>) => {
  const w = (k: number) => s.tokens[k]?.w ?? "";
  for (let k = from; k < stop; k++) {
    if (names.has(k)) return false;
    if (SAID_NO_REASONS.has(w(k))) return ![...names].some((n) => n > k && n < stop);
    if (!s.free.includes(k) || SAID_NO_WHEN.has(w(k))) continue;
    // "after lunch", "at her lunch": a when, not what was said no to.
    let j = k;
    if (!WHEN_LEADS.has(w(j))) return false;
    j++;
    while (j < stop && DETERMINERS.has(w(j))) j++;
    if (!OTHER_OBJECTS.has(w(j))) return false;
    k = j;
  }
  return true;
};

/**
 * Words turning against what was said with a medication, before its refusal: "gave lisinopril, metformin but
 * she said no", "metformin though she refused".
 */
const CONTRASTS = new Set(["but", "then", "though", "although", "however", "yet"]);

/** Words that stand for a medication named before them: "metformin, she said no to it". */
const STANDS_FOR = new Set(["it", "them", "that", "those", "this"]);

/**
 * Whether a refusal's words end the part at `end`, or one word standing for the medication does, with a
 * medication (`names`) before `from` and only filler or who refused between: "lisinopril she didn't want",
 * "metformin, didn't want it"; not "metformin - the walk she said no to". The part's end is `stop` when a
 * time or reason follows from there.
 */
const endsOnName = (
  s: PartState,
  end: number,
  from: number,
  names: ReadonlySet<number>,
  stop = s.tokens.length,
) => {
  if (!(end === stop || (end === stop - 1 && STANDS_FOR.has(s.tokens[end]!.w)))) return false;
  const last = Math.max(-1, ...[...names].filter((k) => k < from));
  const w = (k: number) => s.tokens[k]?.w ?? "";
  // "metformin too, after lunch she said no", "metformin but she said no": what was said with the name, a
  // turn against it, and when, aside.
  const aside = (k: number) =>
    FILLER.has(w(k)) ||
    CONTRASTS.has(w(k)) ||
    REFUSERS.has(w(k)) ||
    w(k) === "too" ||
    WHEN_LEADS.has(w(k)) ||
    (OTHER_OBJECTS.has(w(k)) && WHEN_LEADS.has(w(DETERMINERS.has(w(k - 1)) ? k - 2 : k - 1)));
  return last >= 0 && s.free.every((k) => k <= last || k >= from || aside(k));
};

/**
 * Whether the refusing verb at `verb` has an everyday thing for its object, and no medication (`names`) after
 * it: "metformin she refused the walk"; not "refused her breakfast metformin".
 */
const refusesOther = (s: PartState, verb: number, names: ReadonlySet<number>) => {
  let k = verb + 1;
  while (DETERMINERS.has(s.tokens[k]?.w ?? "")) k++;
  return OTHER_OBJECTS.has(s.tokens[k]?.w ?? "") && ![...names].some((n) => n > verb);
};

/** Whether a negating word is up to three words before `at`: "didn't say no", "not that she didn't want". */
const negatedAt = (s: PartState, at: number) =>
  s.tokens.slice(Math.max(0, at - 3), at).some((t) => isNegating(t.w));

/** Giving verbs that say a dose went down after all: "took it later", "it was given". */
const GIVEN_PAST = new Set(["gave", "given", "took", "taken", "administered"]);
/** Words opening a reason or condition: "held metformin because it was given late" gives nothing. */
const REASON_LEADS = new Set(["because", "since", "as", "if", "unless", "until", "cause", "cuz"]);
/** Words turning to a new clause, past a reason for the refusal: "said no because of nausea but took it later". */
const CLAUSE_TURNS = new Set(["but", "then", "so"]);
/**
 * Words that may stand between a word standing for the dose and its giving verb, besides the two before it:
 * helpers and when ("it has been given", "it was eventually given"). A negation or a modal is not one ("it has
 * never been given", "it should have been given").
 */
const GIVEN_BETWEEN = new Set([
  ...["was", "were", "is", "has", "have", "had", "been", "got", "gets"],
  ...["eventually", "finally", "later", "then", "actually", "ultimately", "now", "already", "still"],
]);
/** Whether a word standing for the dose comes before the giving verb at `j`, past only `GIVEN_BETWEEN`. */
const standsBefore = (tokens: readonly Token[], j: number) => {
  let k = j - 1;
  while (k >= 0 && GIVEN_BETWEEN.has(tokens[k]!.w)) k--;
  return STANDS_FOR.has(tokens[k]?.w ?? "");
};
/** Words after "took it" that take it somewhere else: "took it back to the pharmacy". */
const TAKEN_AWAY = /^(?:back|away|off|out|apart|along|home)$/;
/** Words that go on after a carrier, where a thing of theirs would be taken with it ("with her lunch"). */
const AFTER_CARRIER = /^(?:to|on|when|for|in|home|at|and)?$/;
/**
 * Whether the words from `k`, after "took it", take the medication somewhere rather than down: "back to the
 * pharmacy", "to the appointment", "with her to church"; not "with her lunch", "to help her sleep".
 */
const takenAway = (tokens: readonly Token[], k: number): boolean => {
  const w = (d: number) => tokens[k + d]?.w ?? "";
  // "took it along with her lunch" is "with her lunch".
  if (w(0) === "along" && w(1) === "with") return takenAway(tokens, k + 1);
  if (TAKEN_AWAY.test(w(0))) return true;
  if (w(0) === "to") return DETERMINERS.has(w(1));
  return w(0) === "with" && /^(?:her|him|them|me|us)$/.test(w(1)) && AFTER_CARRIER.test(w(2));
};
/** Words that make a dose another one than the one just told of: "took her second dose of metformin". */
const ANOTHER_DOSE = /^(?:second|2nd|third|next|another|other|morning|noon|evening|night|bedtime)$/;

/** Words opening a clause about when: "held metformin after it was given at 6am" gives nothing. */
const TIME_LEADS = new Set([
  "after",
  "once",
  "when",
  "whenever",
  "while",
  "before",
  "following",
  "upon",
  "till",
]);
/** Words before "while" that make it a stretch of time, not a clause: "after a while she took it". */
const WHILE_NOUN = new Set(["a", "little", "short"]);
/** Who a clause may be about: "once she calmed down she took it". */
const CLAUSE_PEOPLE = new Set([...CLAUSE_SUBJECTS, "mom", "dad", "patient", "pt", "client"]);
/** Who or what a clause may be about: "after lunch she took it", "after lunch it was given". */
const CLAUSE_STARTS = new Set([...CLAUSE_PEOPLE, ...STANDS_FOR]);
/** Words for a meal or a stretch of time a time word may open: "but after lunch took it". */
const TIME_PHRASE = new Set([
  ...FILLER,
  ...OTHER_OBJECTS,
  ...["while", "bit", "hour", "hours", "minute", "minutes", "few", "some", "time", "noon", "bed", "bedtime"],
  ...["morning", "afternoon", "evening", "night", "coaxing", "encouragement"],
]);
/** Words that report a giving rather than tell it: "held metformin after she said she took it". */
const REPORTING = new Set([...SAYING, "told", "tells", "thought", "think", "heard", "claimed", "claims"]);

/**
 * Whether a time word at `t` opens a clause holding the giving verb at `j`, said before the refusal's turn
 * back: "after it was given", "once given", "after the dose was given", "when mom gave it". Not when only a
 * meal or a stretch of time comes between ("after lunch took it"), who or what the giving is about follows
 * past one ("after lunch she took it", "after dinner it was given"), or one person's own clause ends before
 * them again ("once she calmed down she took it"; not "after she said she took it").
 */
const timeClauseHolds = (tokens: readonly Token[], t: number, j: number) => {
  if (tokens[t]!.w === "while" && WHILE_NOUN.has(tokens[t - 1]?.w ?? "")) return false;
  const k = t + 1;
  if (k >= j) return true;
  const between = tokens.slice(k, j).map((u) => u.w);
  if (!CLAUSE_STARTS.has(tokens[k]!.w))
    return !between.every((w) => TIME_PHRASE.has(w)) && !between.slice(1).some((w) => CLAUSE_STARTS.has(w));
  const who = tokens[k]!.w;
  return !(
    CLAUSE_PEOPLE.has(who) &&
    between.lastIndexOf(who) > 1 &&
    !between.some((w) => REPORTING.has(w) || GIVEN_PAST.has(w) || w in DOSE_VERBS)
  );
};

/**
 * Whether a reason, condition or time opens before the giving verb at `j` in its own clause, after the last
 * turn past the refusal's word `from`: "held metformin because it was given late", "held metformin after it
 * was given at 6am"; not "said no to metformin because of nausea but took it later", "… but after lunch she
 * took it".
 */
const givenInReason = (tokens: readonly Token[], from: number, j: number) => {
  const turns = tokens.map((t, k) => (k > from && k < j && CLAUSE_TURNS.has(t.w) ? k : from));
  const start = Math.max(from, ...turns) + 1;
  return tokens
    .slice(start, j)
    .some((t, i) => REASON_LEADS.has(t.w) || (TIME_LEADS.has(t.w) && timeClauseHolds(tokens, start + i, j)));
};

/** Base giving verbs that say the dose went down after "did": "she did take it". */
const DID_GIVING = new Set(["take", "give", "administer"]);
/** Words that may stand between "did" and its giving verb: "she did eventually take it". */
const DID_BETWEEN = new Set(["actually", "eventually", "finally", "still", "then", "later"]);
/**
 * Whether the word at `j` says, in the past, that the dose went down: "took", "was given", "did take",
 * "did eventually give". Not "will take", "should take", "did not take", "did she take it". "ended up taking"
 * isn't one: no giving verb begins its part, so a refusal said after it would be lost.
 */
const givenPastAt = (tokens: readonly Token[], j: number) => {
  const w = (k: number) => tokens[k]?.w ?? "";
  if (GIVEN_PAST.has(w(j))) return true;
  return DID_GIVING.has(w(j)) && (w(j - 1) === "did" || (DID_BETWEEN.has(w(j - 1)) && w(j - 2) === "did"));
};

/** Words that say a giving only may have happened, ought to have or is hoped for: "she might have taken it". */
const UNSURE_GIVING = new Set([
  ...["might", "may", "could", "should", "would", "must", "ought", "supposed", "meant", "going"],
  ...["hope", "hoped", "hoping", "hopefully", "maybe", "perhaps", "probably", "possibly", "if"],
  ...["mightve", "couldve", "shouldve", "wouldve", "mustve"],
]);
/** Words that deny or doubt what they report: "she denied that it was given". */
const DENYING = /^(?:den(?:y|ie[sd])|doubt|unsure)/;
/** Helpers that open a question before what it is about: "was it given later?", "has it been given". */
const ASKING = /^(?:is|was|has|had|did|does)$/;
/**
 * Whether the "?" at `end` asks about the giving at `j`: nothing but the giving's time and a question's small words
 * come between. Any other word may ask something else of a dose that was given: "took it at 9 should I give
 * another?", "took it later is that ok?", "took it at 9 any side effects?".
 */
const asksOfGiving = (tokens: readonly Token[], j: number, end: number) => {
  const after = tokens.slice(j + 1, end + 1).map((t) => t.w);
  const time = findTime(after)?.used;
  return after.every(
    (w, k) =>
      !!time?.has(k) ||
      STANDS_FOR.has(w) ||
      /^(?:is|did|does|do|she|he|they|you|think|right|correct|later)$/.test(w),
  );
};
/** Whether the giving at `j` is asked, not told: a "?" ends its clause, or a helper opens it before "it". */
const askedGiving = (tokens: readonly Token[], from: number, j: number) => {
  const end = tokens.findIndex((t, k) => k >= j && /[.!?]$/.test(t.raw));
  if (tokens[end]?.raw.endsWith("?") && asksOfGiving(tokens, j, end)) return true;
  return tokens.some(
    (t, k) =>
      k > from &&
      k < j &&
      ASKING.test(t.w) &&
      STANDS_FOR.has(tokens[k + 1]?.w ?? "") &&
      (k === from + 1 || /[,.;:]$/.test(tokens[k - 1]!.raw) || CLAUSE_TURNS.has(tokens[k - 1]!.w)),
  );
};
/**
 * Whether the giving at `j` is said as unsure, denied or asked, in its own clause after the refusal's word
 * `from`: "refused metformin but she might have taken it", "… but hopefully she took it", "… but she denied
 * that it was given", "…, was it given later?".
 */
const unsureGiving = (tokens: readonly Token[], from: number, j: number) => {
  if (askedGiving(tokens, from, j)) return true;
  const turns = tokens.map((t, k) => (k > from && k < j && CLAUSE_TURNS.has(t.w) ? k : from));
  return tokens.slice(Math.max(from, ...turns) + 1, j).some(
    (t, k, all) =>
      UNSURE_GIVING.has(withoutApostrophe(t.w)) ||
      // "denied that it was given", not "denied nausea and took it".
      (DENYING.test(t.w) &&
        all.slice(k + 1).every((o) => STANDS_FOR.has(o.w) || GIVEN_BETWEEN.has(o.w) || REFUSERS.has(o.w))),
  );
};

/**
 * A giving verb after `from` that takes back a refusal ("said no to metformin but took it later"): one that
 * says the dose went down, in the past, isn't negated after the refusal's last word `from` ("but didn't take
 * it", "it was not given", "never took it"), gives no reason in its own clause ("because it was given late";
 * one for the refusal before a "but", "then" or "so" doesn't count), isn't said as unsure ("might have
 * taken it", "hopefully she took it") and names no other medication after it.
 * The names before it, past any giving said before the refusal, are all one medication's: "lisinopril refused
 * she said no to metformin but took it later" takes back neither refusal ("lactulose given, she said no to
 * metformin but took it later" may). It gives the same dose: a word standing for it beside the verb ("took
 * it", "it was given", "it has eventually been given"), or its name again; not "gave his tiredness a seven", "took one of the Lasix tablets",
 * "took it back".
 * Its index, else undefined.
 */
const takenAfter = (s: PartState, from: number, names: ReadonlySet<number>) => {
  const nameOf = (j: number) => new Set([...names].filter((k) => k < j).map((k) => s.tokens[k]!.w));
  const w = (k: number) => s.tokens[k]?.w ?? "";
  // The medications each name word may be. The names from the last giving said before the refusal up to a
  // later giving must share one, else that giving gives none of them (a name matching none counts as another).
  const named = matchMedications(s.context, s.tokens, [...names]);
  const medsAt = (k: number) => named.filter((m) => m.used.includes(k)).map((m) => m.item.id);
  const start = Math.max(-1, ...s.free.filter((k) => k < from && DOSE_VERBS[w(k)] === "given"));
  const oneMedicationBefore = (j: number) => {
    const before = [...names].filter((k) => k > start && k < j).map(medsAt);
    return !before.length || before[0]!.some((id) => before.every((ids) => ids.includes(id)));
  };
  return s.free.find(
    (j) =>
      j > from &&
      oneMedicationBefore(j) &&
      givenPastAt(s.tokens, j) &&
      !notGiving(s.tokens, s.free, j, names) &&
      !s.tokens.slice(Math.max(from + 1, j - 3), j).some((t) => isNegating(t.w)) &&
      !givenInReason(s.tokens, from, j) &&
      !unsureGiving(s.tokens, from, j) &&
      [...names].every((k) => k < j || nameOf(j).has(w(k))) &&
      (s.tokens.slice(Math.max(0, j - 2), j + 3).some((t) => STANDS_FOR.has(t.w)) ||
        standsBefore(s.tokens, j) ||
        [...names].some((k) => k > j)) &&
      !takenAway(s.tokens, STANDS_FOR.has(w(j + 1)) ? j + 2 : j + 1) &&
      // "refused metformin but took her second dose of metformin": a dose of its own.
      ![...names].some((k) => k > j && s.tokens.slice(j + 1, k).some((t) => ANOTHER_DOSE.test(t.w))),
  );
};

/**
 * Whether a "said no" after a medication (`names`), and before the giving verb at `verb` with no name after
 * it, leaves that verb unclear: "metformin she said no, the walk was given" gives no metformin. A giving that
 * takes the refusal back ("lisinopril, she said no but took it") or names its own ("… gave lisinopril") is
 * clear.
 */
const saidNoBefore = (s: PartState, verb: number, names: ReadonlySet<number>) =>
  s.free.some(
    (k) =>
      k < verb &&
      SAYING.has(s.tokens[k]!.w) &&
      s.tokens[k + 1]?.w === "no" &&
      !negatedAt(s, k) &&
      [...names].some((n) => n < k) &&
      ![...names].some((n) => n > k) &&
      takenAfter(s, k + 1, names) !== verb,
  );

/** Who may refuse in a piece that says only that: "she said no", "Mom refused it", "pt declined". */
const REFUSERS = new Set([...CLAUSE_SUBJECTS, "mom", "dad", "patient", "pt", "client"]);

/** Words that may stand between a given dose and a refusal said after it: "gave metformin but she refused". */
const BEFORE_REFUSAL = new Set([...FILLER, ...REFUSERS, "but", "then", "so", "yet"]);
/** Words that may follow a refusal of the dose given before it: "… refused it outright". */
const AFTER_REFUSAL = new Set([...FILLER, ...STANDS_FOR, "again", "outright", "completely", "totally"]);

/**
 * A refusal said after the medication a giving verb at `verb` names, that takes the dose back ("gave
 * metformin 5 mg refused", "gave metformin but she refused it"): with only an amount or who refused between,
 * no negation of its own, and nothing after it but the dose again ("refused it"); not "gave metformin, she
 * refused lunch", nor "gave metformin after she refused breakfast". The refusal's words, else undefined.
 */
const refusedAfter = (s: PartState, verb: number, names: ReadonlySet<number>) => {
  const last = Math.max(verb, ...[...names].filter((k) => k > verb));
  if (last === verb) return undefined;
  const own = new Set([...names].filter((k) => k <= last).map((k) => s.tokens[k]!.w));
  const w = (k: number) => s.tokens[k]?.w ?? "";
  const j = s.free.find(
    (k) => k > last && (DOSE_VERBS[w(k)] === "refused" || (SAYING.has(w(k)) && w(k + 1) === "no")),
  );
  if (j === undefined || s.tokens.slice(Math.max(verb + 1, j - 3), j).some((t) => isNegating(t.w)))
    return undefined;
  const amount = (k: number) =>
    /^\d/.test(w(k)) ||
    countValue(w(k)) !== null ||
    AMOUNT_UNITS.test(w(k)) ||
    TABLET_WORDS.test(w(k)) ||
    SPOKEN_MEASURE.test(w(k));
  const said = SAYING.has(w(j)) ? (w(j + 2) === "to" ? [j, j + 1, j + 2] : [j, j + 1]) : [j];
  const fits = s.free.every(
    (k) =>
      k <= last ||
      said.includes(k) ||
      (k < j
        ? BEFORE_REFUSAL.has(w(k)) || amount(k)
        : AFTER_REFUSAL.has(w(k)) || (names.has(k) && own.has(w(k)))),
  );
  return fits ? said : undefined;
};

/**
 * "Lisinopril's in", "Lasix's done": the words among `idx` whose "'s" is the "is" of the "in" or "done" after
 * them, the tokenizer keeping "lisinopril's" one word; never in a question ("Lisinopril's in?") nor before
 * "with" ("Lasix's done with").
 */
const saidIs = (tokens: readonly Token[], idx: readonly number[]) =>
  new Set(
    idx.filter(
      (i) =>
        /['’]s$/.test(tokens[i]!.w) &&
        IS_IN.has(tokens[i + 1]?.w ?? "") &&
        tokens[i + 2]?.w !== "with" &&
        !tokens.slice(i).some((t) => t.raw.includes("?")),
    ),
  );

/**
 * Words of a medication's name that are everyday words on their own ("fish" of Fish oil, "milk" of Milk of
 * Magnesia): beside "had" or "got" they never name it alone. With `EVERYDAY_WORDS`, `OTHER_OBJECTS` and
 * `FORM_WORDS`, and words under four letters or with a digit ("ER", "PM", "XL", "D3", "81").
 */
const EVERYDAY_NAME_WORDS = new Set(
  (
    "fish oil cod liver milk salt sugar baby sleep night day morning evening eye eyes ear ears nose skin " +
    "hair cold cough sinus allergy relief extra strength plus regular original oral release extended " +
    "delayed chewable children kids adult senior women men mens womens care"
  ).split(" "),
);

/** Whether a word of a medication's name names it alone beside "had" or "got": "metformin" of Metformin ER. */
const nameWordAlone = (w: string) =>
  w.length >= 4 &&
  !/\d/.test(w) &&
  ![EVERYDAY_WORDS, OTHER_OBJECTS, FORM_WORDS, EVERYDAY_NAME_WORDS].some((list) => list.has(w));

/**
 * The words among `idx` that name a known medication beside an everyday wording: its whole name, every word
 * in order ("fish oil"), a word of its name that isn't an everyday word alone ("metformin" of Metformin ER,
 * not "fish" of Fish oil), or a brand from its directions; never a prefix or a near miss, which may be a
 * common word ("rest" isn't Restoril, "cola" isn't Colace, "lactose" isn't lactulose).
 */
const knownMedicationWords = (
  context: QuickEntryContext,
  tokens: readonly Token[],
  idx: readonly number[],
  isSaid: ReadonlySet<number>,
) => {
  const open = new Set(idx);
  const word = (i: number) => {
    if (!open.has(i)) return "";
    const words = wordsOf(isSaid.has(i) ? tokens[i]!.w.slice(0, -2) : tokens[i]!.w);
    return words.length === 1 ? words[0]! : "";
  };
  return context.medications.flatMap((med) => {
    const names = wordsOf(med.name);
    const brand = brandNames(med);
    return idx.flatMap((i) => {
      const w = word(i);
      if (brand.has(w) || (names.includes(w) && nameWordAlone(w))) return [i];
      return names.length && names.every((n, d) => word(i + d) === n) ? names.map((_, d) => i + d) : [];
    });
  });
};

/**
 * Whether the words ask rather than tell (`asksQuestion`), where an opening "had" asks only before who it
 * asks about ("had she had her metformin?"): "had her metformin" tells.
 */
const asksWording = (tokens: readonly Token[]) =>
  tokens[0]?.w === "had" && !/\?$/.test(tokens.at(-1)?.raw ?? "")
    ? CLAUSE_PEOPLE.has(tokens[1]?.w ?? "") || tokens[1]?.w === "you"
    : asksQuestion(tokens);

/**
 * The everyday wording of a dose among the `free` words (`doseWording`), its words' indices those of
 * `tokens`: asked only beside a known medication's name, never in a question.
 */
const saidWording = (tokens: readonly Token[], free: readonly number[], context: QuickEntryContext) => {
  if (asksWording(tokens)) return undefined;
  const open = free.filter((i) => !isNegating(tokens[i]!.w));
  const isSaid = saidIs(tokens, open);
  const known = new Set(knownMedicationWords(context, tokens, open, isSaid));
  // A comma after a word, or a time phrase taken out after it, breaks the clause there.
  const breaks = new Set(
    free.flatMap((i, k) =>
      /[,;:]$/.test(tokens[i]!.raw) || (k + 1 < free.length && free[k + 1] !== i + 1) ? [k] : [],
    ),
  );
  const said = doseWording(
    free.map((i) => tokens[i]!.w),
    free.flatMap((i, k) => (known.has(i) ? [k] : [])),
    breaks,
  );
  return said && { ...said, used: said.used.map((k) => free[k]!), isSaid };
};

/** A dose reading of a medication with only details beside it (`QuickEntryReading.detailed`). */
const markDetailed = (detailed: boolean, read: QuickEntryReading): QuickEntryReading =>
  detailed ? { ...read, detailed: true } : read;

/** Words that offer a dose, which a refusal after them answers: "offered the acetaminophen and she declined it". */
const OFFERING = new Set(["offered", "tried"]);

/** How a medication went in, said beside its name: "Atorvastatin, PO", "prn acetaminophen". */
const ROUTE_WORDS = new Set(
  "po p.o p.o. orally oral sl sublingual prn topically topical subq sc im pr".split(" "),
);

/** What a dose comes as, said beside its name: "latanoprost drops", "donepezil 1 tab". */
const DOSE_FORM_WORDS = new Set([
  ...FORM_WORDS,
  ...(
    "tab tabs tablet tablets capsule capsules cap caps pill pills dose doses med meds medication medicine " +
    "spoonful spoonfuls"
  ).split(" "),
]);

/** Whose dose it was, or an article: "moms lipitor", "her tylenol", "the lasix". */
const OWNER =
  /^(?:her|his|their|my|our|the|a|an|this|mom|mum|mother|dad|father|grandma|grandpa|gran|grans|nana|papa|pt|patient|client)(?:['’]?s)?$/;

/** Words that open what a dose was taken with or for: "with food", "w/ milk", "for knee pain". */
const DETAIL_CLAUSE = new Set(["with", "w/", "for"]);

/** The most words a "with" or "for" detail of a dose has: "w/ sips of water", "for shortness of breath". */
const MAX_DETAIL_CLAUSE = 6;

/** Words that make a "for" or "with" detail a plan or an errand, not a dose: "lipitor for refill". */
const PLAN_DETAIL_WORDS = new Set(
  "later refill refills pharmacy order ordered pickup pick tomorrow tonight next week month need needs".split(
    " ",
  ),
);

/**
 * Chat: words around a log that say nothing about the person's care: greetings, "ok bye", "lol", "poor
 * thing", "I'll tell you", the writer's own situation ("I'm in the car park"). A closed list, read as whole
 * words: any word not here may say something. Never a care abbreviation read in lowercase ("ER", "PT").
 */
export const CHAT: readonly string[] = [
  ...["hi", "hiya", "hey", "heya", "hello", "howdy", "hi all", "hi everyone", "hey all", "hello all"],
  ...["hello team", "hi team", "hey team", "morning all", "good morning", "good afternoon", "good evening"],
  ...["evening all", "afternoon all", "hope everybody is well", "hope everyone is well", "hey its me"],
  ...["lol", "lmao", "haha", "ha", "ugh", "um", "umm", "uh", "phew", "whew", "oops", "fyi", "bye"],
  ...["ok bye", "okay bye", "bye for now", "thanks", "thank you", "thank goodness", "cheers", "xx", "xo"],
  ...["nothing exciting", "nothing else to report", "nothing more to report", "nothing to report"],
  ...["all good here", "all good", "easy peasy", "my bad", "my apologies", "so sorry all", "sorry all"],
  ...["sorry everybody", "sorry everyone", "bless her", "bless him", "poor thing", "poor dear", "oh well"],
  ...["i'll tell you", "let me see", "let's see", "let me see now", "let's see now", "you know"],
  ...["you understand", "for the record", "heads up", "heads up team", "just so you know", "just so ya know"],
  ...["just so everybody knows", "just so everyone knows", "so everybody knows", "so everyone knows"],
  ...[
    "quick one from me",
    "quick one",
    "small thing",
    "confession time",
    "there we are",
    "there we are then",
  ],
  ...["just to keep everyone in the loop", "to keep everyone in the loop", "i'm in the car park"],
  ...[
    "i'm in the car",
    "i'm at work",
    "i'm running out the door",
    "running out the door",
    "if anyone's asking",
  ],
  ...["that's it", "that's all", "that's all for now", "that's the whole update", "so here it is"],
  // Sign-offs.
  ...["talk soon", "talk later", "ttyl", "catch you later", "have a good one", "keep you posted"],
  ...["how is everyone", "just so you've got it", "nothing dramatic", "one more thing"],
  ...["hello everyone", "hey everyone", "hello everybody", "hi everybody", "that's it from me"],
];
const CHAT_PHRASES = CHAT.map((phrase) => phrase.split(" ").map(withoutApostrophe)).sort(
  (a, b) => b.length - a.length,
);

/** Words that open a line and say nothing when a comma follows them or nothing else is said: "Well, …", "ok so". */
const OPENERS = new Set(["ok", "okay", "k", "well", "right", "alright", "so", "oh", "yes", "yeah", "anyway"]);

/**
 * Words that say nothing in a dose's leftover words: who gave or had it ("I", "mom's", "the client"),
 * articles, "of", "has been", "is", a form or route ("drops", "by mouth"), hedges ("just", "maybe"). A run
 * of only these, openers and chat is no note. "pt", "Pt" are the patient; "PT" is physical therapy.
 */
const NOTHING_SAID = new Set([
  ...DOSE_FILLER,
  ...PRONOUNS,
  ...DOSE_FORM_WORDS,
  ...[...ROUTE_WORDS].filter((w) => w !== "prn"),
  ...[
    "i",
    "ive",
    "im",
    "id",
    "we",
    "weve",
    "you",
    "our",
    "me",
    "us",
    "its",
    "thats",
    "that",
    "this",
    "there",
  ],
  ...["moms", "dads", "mum", "mums", "mother", "father", "wifes", "husbands", "lady", "girl", "client"],
  ...["clients", "pt", "pts", "patient", "patients", "have", "having", "been", "be", "are", "were", "did"],
  ...["do", "does", "would", "will", "then", "also", "too", "now", "really", "actually", "completely"],
  ...["finally", "already", "maybe", "like", "into", "by", "mouth", "so"],
]);

/** Whether a word says nothing in a dose's leftover words (`NOTHING_SAID`). */
const saysNothingWord = ({ raw, w }: Token) =>
  !/PT/.test(raw) && (NOTHING_SAID.has(withoutApostrophe(w)) || NOTHING_SAID.has(w));

/** The words of `idx` that make a `CHAT` phrase, each phrase's words side by side. */
const chatWords = (tokens: readonly Token[], idx: readonly number[]) => {
  const chat = new Set<number>();
  for (const [k, i] of idx.entries())
    for (const phrase of CHAT_PHRASES)
      if (phrase.every((w, d) => idx[k + d] === i + d && withoutApostrophe(tokens[i + d]!.w) === w)) {
        for (let d = 0; d < phrase.length; d++) chat.add(i + d);
        break;
      }
  return chat;
};

/**
 * The words of `idx` that say something, as a note: each run of words side by side, less chat, is kept
 * only if it says something (`NOTHING_SAID`), less the pronouns and comma-ended openers that lead it.
 * "I gave her one tablet of metformin" leaves none; "because her legs were huge" is kept whole.
 */
const sayingWords = (
  tokens: readonly Token[],
  idx: readonly number[],
  leading: ReadonlySet<string> = PRONOUNS,
) => {
  const word = (i: number) => withoutApostrophe(tokens[i]!.w);
  const chat = chatWords(tokens, idx);
  const runs: number[][] = [];
  for (const i of idx) {
    const run = runs.at(-1);
    if (chat.has(i)) runs.push([]);
    else if (run && run.at(-1) === i - 1) run.push(i);
    else runs.push([i]);
  }
  const opener = (i: number) => OPENERS.has(word(i)) && /,$/.test(tokens[i]!.raw);
  return runs.flatMap((run) => {
    if (run.every((i) => saysNothingWord(tokens[i]!) || OPENERS.has(word(i)))) return [];
    let k = 0;
    while (k < run.length && (leading.has(tokens[run[k]!]!.w) || opener(run[k]!))) k++;
    return run.slice(k);
  });
};

/**
 * What a piece of a line says, less its chat and the openers that lead it ("and I'll tell you, she coughed"
 * says "she coughed"); empty when it says nothing ("ok bye", "I", "hey its me").
 */
const sayingText = (text: string) => {
  const tokens = tokenize(text);
  const idx = sayingWords(
    tokens,
    tokens.map((_, i) => i),
    new Set(["and", "but"]),
  );
  return idx.length ? withoutFullStop(rawOf(tokens, idx)) : "";
};

/**
 * Whether the words beside a medication's name (`left`, its name's at `name`) are only details of a dose:
 * a route ("PO", "by mouth"), its form ("drops", "tab"), whose it was ("moms", "her"), and last a clause
 * of what it was taken with or for ("with food", "for knee pain"). The words that make no note
 * (`quiet`: all but the clause, and a "for" clause that only says who it was for); else null.
 */
const doseDetails = (
  tokens: readonly Token[],
  left: readonly number[],
  name: readonly number[],
  otherNames: ReadonlySet<number>,
) => {
  const quiet: number[] = [];
  const after = Math.max(...name);
  for (let k = 0; k < left.length; k++) {
    const i = left[k]!;
    const w = tokens[i]!.w;
    if (DETAIL_CLAUSE.has(w) && i > after) {
      const clause = left.slice(k);
      const words = clause.slice(1);
      if (
        !words.length ||
        words.length > MAX_DETAIL_CLAUSE ||
        clause.some((j, d) => j !== i + d || otherNames.has(j)) ||
        words.some((j) => PLAN_DETAIL_WORDS.has(tokens[j]!.w))
      )
        return null;
      if (w === "for" && words.every((j) => OWNER.test(tokens[j]!.w))) quiet.push(...clause);
      return { quiet };
    }
    if (w === "by" && tokens[i + 1]?.w === "mouth" && left[k + 1] === i + 1) {
      quiet.push(i, i + 1);
      k++;
      continue;
    }
    if (!ROUTE_WORDS.has(w) && !DOSE_FORM_WORDS.has(w) && !OWNER.test(w)) return null;
    quiet.push(i);
  }
  return { quiet };
};

/**
 * The time said after the giving verb at `verb`, which took back a refusal, when the refusal had one of its own:
 * "refused metformin at 6am, then took it at 8am" was given at 8. A day said with the refusal holds.
 */
const timeAfter = (s: PartState, verb: number) => {
  const words = s.tokens.map((t, k) => (k > verb && s.free.includes(k) ? t.w : ""));
  const found = s.time.spec ? findTime(words) : null;
  // "took it before her appointment at 8am": the appointment's time; not "after breakfast at 8am", "with food at 8am".
  const from = found ? Math.min(...found.used) : 0;
  const other = (t: Token, k: number, all: readonly Token[]) =>
    /^(?:before|until|when|for)$/.test(t.w) || (t.w === "after" && DETERMINERS.has(all[k + 1]?.w ?? ""));
  if (!found || s.tokens.slice(verb + 1, from).some(other)) return null;
  const day = s.time.spec && "day" in s.time.spec ? s.time.spec.day : undefined;
  const spec = day && !("day" in found.spec && found.spec.day) ? { ...found.spec, day } : found.spec;
  return { at: timeOf(spec, s.context).past.at, used: found.used };
};

const doseReadings = (s: PartState, forced: boolean): QuickEntryReading[] => {
  let status: DoseStatus | null = null;
  let negated = false;
  const verbUsed: number[] = [];
  // "no pain gave tylenol": words about something else, kept for the note and never read as a name.
  let otherPhrase: number[] = [];
  // A giving verb that doesn't say the dose went down: without another verb, the part stays a note.
  let unclear = false;
  // "refused metformin at 6am, then took it at 8am": when it was given after all.
  let givenAt: ReturnType<typeof timeAfter> = null;
  // "metformin done": the dose was given only when its name is all else the part says.
  let doneOnly = false;
  const nameWords = new Set(
    matchMedications(
      s.context,
      s.tokens,
      s.free.filter((i) => !isNegating(s.tokens[i]!.w) && !(s.tokens[i]!.w in DOSE_VERBS)),
    ).flatMap((m) => m.used),
  );
  for (const i of s.free) {
    const w = s.tokens[i]!.w;
    if (
      SAYING.has(w) &&
      s.tokens[i + 1]?.w === "no" &&
      s.free.includes(i + 1) &&
      saysNoToName(s, i, nameWords) &&
      !negatedAt(s, i)
    ) {
      // "said no to metformin but took it later": given.
      const taken = takenAfter(s, i + 1, nameWords);
      status = taken === undefined ? "refused" : "given";
      if (taken !== undefined) givenAt = timeAfter(s, taken);
      verbUsed.push(i, i + 1, ...(s.tokens[i + 2] ? [i + 2] : []), ...(taken === undefined ? [] : [taken]));
      break;
    }
    if (
      REFUSING.has(withoutApostrophe(w)) ||
      (w === "did" && s.tokens[i + 1]?.w === "not") ||
      (w === "would" && s.tokens[i + 1]?.w === "not")
    ) {
      // "didn't want" refuses only the medication it names, after it or ending the part ("lisinopril she
      // didn't want"), and never past a negation of its own ("not that she didn't want"):
      // "didn't want breakfast but took metformin" doesn't.
      const take = s.free.find(
        (k) =>
          k > i &&
          k <= i + 3 &&
          (["take", "have", "swallow"].includes(s.tokens[k]!.w) ||
            (s.tokens[k]!.w === "want" &&
              !negatedAt(s, i) &&
              !objectFirst(s, i) &&
              (namesNext(s, k + 1, nameWords) || endsOnName(s, k + 1, i, nameWords)))),
      );
      if (take !== undefined) {
        // "didn't want the metformin but took it", "wouldn't take metformin but took it later": given.
        const taken = takenAfter(s, take, nameWords);
        status = taken === undefined ? "refused" : "given";
        if (taken !== undefined) givenAt = timeAfter(s, taken);
        for (let k = i; k <= take; k++) verbUsed.push(k);
        if (taken !== undefined) verbUsed.push(taken);
        break;
      }
    }
    if (DONE_WORDS.has(w) && i === s.free.at(-1)) {
      if (negationBefore(s.tokens, s.free, i, nameWords) !== undefined || asksQuestion(s.tokens)) return [];
      status = "given";
      doneOnly = true;
      verbUsed.push(i);
      break;
    }
    if (w in DOSE_VERBS) {
      // "metformin she refused the walk": the walk is what was refused.
      if (DOSE_VERBS[w] === "refused" && refusesOther(s, i, nameWords)) {
        unclear = true;
        continue;
      }
      if (
        DOSE_VERBS[w] === "given" &&
        (notGiving(s.tokens, s.free, i, nameWords) ||
          (saidNoBefore(s, i, nameWords) && negationBefore(s.tokens, s.free, i, nameWords) === undefined))
      ) {
        unclear = true;
        continue;
      }
      const negation = negationBefore(s.tokens, s.free, i, nameWords);
      otherPhrase =
        (negation !== undefined &&
          DOSE_VERBS[w] === "given" &&
          symptomPhrase(s.tokens, s.free, s.context.medications, negation, i)) ||
        [];
      if (negation === undefined || otherPhrase.length) {
        status = DOSE_VERBS[w]!;
        verbUsed.push(i);
        // What was said last settles it: "refused metformin but took it later" is given, "gave metformin
        // 5 mg refused" refused.
        const later =
          status === "given"
            ? refusedAfter(s, i, nameWords)
            : otherPhrase.length
              ? undefined
              : takenAfter(s, i, nameWords);
        if (later !== undefined) {
          if (status !== "given") givenAt = timeAfter(s, later as number);
          status = status === "given" ? "refused" : "given";
          verbUsed.push(...[later].flat());
        }
        // "Gave metformin. Didn't.": not given, and nobody refused it.
        const denied = status === "given" ? deniedAtEnd(s, Math.max(i, ...nameWords)) : [];
        if (denied.length) {
          status = "skipped";
          verbUsed.push(...denied);
        }
        // "no pain metformin was given": the helpers are the verb's, not the note's.
        for (let k = i - 1; s.free.includes(k) && PASSIVE_HELPERS.has(s.tokens[k]!.w); k--) verbUsed.push(k);
      } else {
        // "didn't skip" is too unclear to log: the part stays a note.
        if (DOSE_VERBS[w] !== "given") return [];
        // "she wouldn't let me give her the metformin": refused, not skipped.
        const letMe = s.tokens[negation + 1]?.w === "let" && s.tokens[negation + 2]?.w === "me";
        status = letMe && negation + 3 === i ? "refused" : "skipped";
        negated = true;
        verbUsed.push(...negationWords(s.tokens, s.free, negation, i));
        if (status === "refused") verbUsed.push(negation + 1, negation + 2);
      }
      break;
    }
  }
  // "had her metformin", "the latanoprost drops are in": everyday wording, read only beside a known
  // medication's name and when no dose verb says more. A negation before "had" or "got" skips the dose.
  // The "'s" of "Lisinopril's in", the wording's "is" and not the name's.
  let isSaid: ReadonlySet<number> = new Set();
  // "Mom had a cola", "had fish for dinner": beside "had" or "got" with no wording read, a medication is
  // named as for the wording (`knownMedicationWords`), never by a prefix or a near miss ("cola" isn't Colace).
  let getting = false;
  if ((!status || doneOnly) && !s.free.some((i) => Object.hasOwn(DOSE_VERBS, s.tokens[i]!.w))) {
    const said = saidWording(s.tokens, s.free, s.context);
    getting = !said && !status && s.free.some((i) => GETTING_WORDS.has(s.tokens[i]!.w));
    if (said) {
      isSaid = said.isSaid;
      const at = Math.min(...said.used);
      const negation = negationBefore(s.tokens, s.free, at, nameWords);
      const phrase =
        (negation !== undefined && symptomPhrase(s.tokens, s.free, s.context.medications, negation, at)) ||
        [];
      // As with a carried negation, a brand alone isn't named surely enough to skip ("never got tylenol").
      const named = (matchMedications(s.context, s.tokens, [...nameWords])[0]?.score ?? 0) >= 0.85;
      if (negation === undefined || phrase.length || (said.negatable && named)) {
        verbUsed.length = 0;
        doneOnly = false;
        otherPhrase = phrase;
        status = negation === undefined || phrase.length ? said.status : "skipped";
        negated = status === "skipped";
        verbUsed.push(...(negated ? negationWords(s.tokens, s.free, negation!, at) : []), ...said.used);
      } else if (!said.negatable) return [];
    }
  }
  if (unclear && !status) return [];
  // "gave tylenol and not metoprolol": the negating word opens a part with no verb.
  const opener = s.free[0];
  const carriedNegation = !status && opener !== undefined && isNegating(s.tokens[opener]!.w);
  if (carriedNegation) {
    verbUsed.push(opener);
    // "never got lisinopril", "didn't get her lisinopril": getting it is what the negation says no to.
    const got = s.free[1];
    if (got === opener + 1 && NEGATED_GETTING.has(s.tokens[got]!.w)) verbUsed.push(got);
  }
  // "I offered the acetaminophen and she declined it": the later word says what became of it, the offer
  // before the medication is its.
  if (status && status !== "given") {
    const name = s.free.find((i) => nameWords.has(i));
    for (const i of s.free)
      if (OFFERING.has(s.tokens[i]!.w) && name !== undefined && i < name && i < Math.min(...verbUsed))
        verbUsed.push(i);
  }
  const rest = s.free.filter((i) => !verbUsed.includes(i) && !givenAt?.used.has(i));
  // "with 240 ml of water": the water's measure is no dose.
  // "2 tylenol 240 ml water", "15 ml and 200 ml water": the dose's own amount is another number's.
  const amounts = rest.filter(
    (i) => isNumberish(s.tokens, i) && (AMOUNT_UNITS.test(s.tokens[i + 1]?.w ?? "") || nameWords.has(i + 1)),
  );
  const served = amounts.filter((i) => isServed(s.tokens, i, [...nameWords], amounts.length > 1));
  const few = givenOf(s.tokens, rest, nameWords);
  const amountUsed = few
    ? [few.at, ...few.unit]
    : findAmount(
        s.tokens,
        rest.filter((i) => !served.includes(i) && !served.includes(i - 1)),
      );
  // "10-12 units of insulin": the range and its unit are the dose's amount, though it must be asked for.
  const range = rest.filter(
    (i) =>
      (RANGE.test(s.tokens[i]!.w) && AMOUNT_UNITS.test(s.tokens[i + 1]?.w ?? "")) ||
      (AMOUNT_UNITS.test(s.tokens[i]!.w) && RANGE.test(s.tokens[i - 1]?.w ?? "")),
  );
  const nameIdx = rest.filter(
    (i) =>
      !amountUsed.includes(i) &&
      !range.includes(i) &&
      !few?.of.includes(i) &&
      !DOSE_FILLER.has(s.tokens[i]!.w) &&
      !otherPhrase.includes(i),
  );
  const named = matchMedications(s.context, s.tokens, nameIdx, isSaid);
  if (getting && !carriedNegation && named.length) {
    const known = new Set(knownMedicationWords(s.context, s.tokens, nameIdx, isSaid));
    if (!named[0]!.used.every((i) => known.has(i))) return [];
  }
  const page = named.length ? null : pageDose(s, nameIdx, { said: !!status || forced, amountUsed });
  const matches = page ? [page.match] : named;
  if (!matches.length) return [];
  const typed = matches.map((m) => ({
    ...typedBeside(s.tokens, (k) => rest.includes(k) && !few?.of.includes(k) && !s.claimed.has(k), m, {
      wantCount: !amountUsed.length,
      verb: !!status || forced,
    }),
    ...(page?.count ? { count: page.count } : {}),
  }));
  const typedUsed = (rank: number) => [...(typed[rank]!.count?.used ?? []), ...typed[rank]!.strength];
  // A brand name, or a count or strength beside a brand word in the directions, names the medication; a
  // carried negation doesn't.
  const brand = brandNames(matches[0]!.item);
  const sureName =
    matches[0]!.score >= 0.85 ||
    (!carriedNegation &&
      (matches[0]!.used.some((i) => brand.has(wordsOf(s.tokens[i]!.w)[0] ?? "")) ||
        !!typed[0]!.count ||
        typed[0]!.strength.length > 0));
  // Without a verb of its own, only a medication's name or brand counts (not the rest of its notes).
  if (!status && !forced && !sureName) return [];
  // A line that is only a medication's name (and maybe an amount) is a dose too.
  // Chat beside it says nothing ("right so 2 of the lasix", "ok lisinopril").
  const chat = chatWords(s.tokens, nameIdx);
  const nameOnly =
    sureName &&
    nameIdx.every(
      (i) =>
        matches[0]!.used.includes(i) ||
        typedUsed(0).includes(i) ||
        chat.has(i) ||
        OPENERS.has(withoutApostrophe(s.tokens[i]!.w)),
    );
  // "Metformin with food", "Atorvastatin, PO", "moms lipitor": a medication with only details beside it is a
  // dose said as surely as with a verb, what it was with or for its note. It is named as for everyday wording,
  // never by a prefix or a near miss: "rest for an hour" isn't Restoril, "fish with dinner" isn't Fish oil.
  const knownName = () => {
    const known = new Set(knownMedicationWords(s.context, s.tokens, nameIdx, isSaid));
    return matches[0]!.used.every((i) => known.has(i));
  };
  const details =
    !status && !forced && !carriedNegation && sureName && !nameOnly && knownName()
      ? doseDetails(
          s.tokens,
          rest.filter(
            (i) => !amountUsed.includes(i) && !matches[0]!.used.includes(i) && !typedUsed(0).includes(i),
          ),
          matches[0]!.used,
          new Set(matches.slice(1).flatMap((m) => m.used)),
        )
      : null;
  // "metformin done tonight" is a plan, not a dose that went down.
  if (doneOnly && (!nameOnly || futureWarning(givenAt?.at ?? s.time.past.at, s.context).length)) return [];
  // Only a carried "given" can be negated, and only over a bare name ("no lisinopril side effects" is a note).
  if (carriedNegation && (!nameOnly || (s.previousDose ?? (forced ? "given" : null)) !== "given")) return [];
  // A skipped or refused before carries over a list ("refused lisinopril and metformin"), never over a
  // part with its own words for given ("held metformin + mom had her lisinopril").
  // Nor does a given one over a name with a "no" of its own just before it ("so no lisinopril for Mom"),
  // unless that "no" is itself negated ("she didn't say no to lisinopril") or turned onto eating or an
  // everyday thing before the name ("she wouldn't eat, lisinopril", "she said no to lunch, lisinopril").
  const name = Math.min(...matches[0]!.used);
  const ownNo = s.free.some(
    (i) =>
      i < name &&
      i >= name - 3 &&
      !verbUsed.includes(i) &&
      isNegating(s.tokens[i]!.w) &&
      !negatedAt(s, i) &&
      !s.tokens.slice(i + 1, name).some((t) => EATING.has(t.w) || OTHER_OBJECTS.has(t.w)),
  );
  const carried =
    (s.previousDose !== "given" && saysGiven(s.tokens, s.free)) || (s.previousDose === "given" && ownNo)
      ? null
      : s.previousDose;
  const inherited = carriedNegation ? "skipped" : (status ?? carried);
  if (!inherited && !forced && !nameOnly && !details) return [];
  // "metformin tomorrow at 8": a medication with no word of a dose, at a time still ahead, is a plan.
  if (!inherited && !forced && futureWarning(givenAt?.at ?? s.time.past.at, s.context).length) return [];
  for (const i of [...verbUsed, ...amountUsed, ...matches[0]!.used, ...typedUsed(0)]) s.claimed.add(i);
  const at = givenAt?.at ?? s.time.past.at;
  // "after she took tylenol": the dose is in a clause that opens the line, so the note leads.
  const inClause =
    !!verbUsed.length &&
    opener !== undefined &&
    opensClause(s.tokens, Math.min(...verbUsed), matches[0]!.used, opener);
  // "gave metformin maybe": not told as given, so the note leads here too.
  const hedged = inherited === "given" && endsOnHedge(s.tokens, matches[0]!.used);
  return matches.flatMap((m, rank) => {
    const amount = few
      ? few.amountFor(m.item.dose)
      : amountUsed.length
        ? typedAmount(s.tokens, amountUsed, m.item)
        : null;
    // What's left says something, or makes no note: "I gave her one tablet of metformin" has none.
    const noteIdx = sayingWords(
      s.tokens,
      rest.filter(
        (i) =>
          !amountUsed.includes(i) &&
          !m.used.includes(i) &&
          !typedUsed(rank).includes(i) &&
          !details?.quiet.includes(i),
      ),
    );
    // "1 of 2": how many there were stays told.
    const told = few ? [...new Set([...noteIdx, few.at, ...few.of])].sort((a, b) => a - b) : noteIdx;
    const note = told.length ? truncate(withoutFullStop(rawOf(s.tokens, told)), 500) : null;
    const base = negated
      ? 0.85
      : carriedNegation
        ? 0.75
        : status || details
          ? 0.9
          : carried
            ? 0.8
            : forced
              ? 0.9
              : 0.6;
    const confidence = (forced ? 1 : inClause || hedged ? CLAUSE_DOSE : base * m.score) - rank * 0.01;
    const doseOf = (recorded: string | null, score: number, warnings: QuickEntryWarning[]) =>
      markDetailed(
        !!details,
        reading(
          "dose",
          {
            type: "logDose",
            medicationId: m.item.id,
            status: inherited ?? "given",
            amount: recorded,
            note,
            occurredAt: at.toISOString(),
          },
          score,
          warnings,
        ),
      );
    const said = amount ?? typed[rank]!.count?.amount ?? typed[rank]!.partAmount;
    // "1 to 2 tablets": part of what was said is never the whole of it, nor is the usual dose. The caretaker says.
    const unread = unreadAmount(
      s.tokens,
      rest.filter(
        (i) =>
          !amountUsed.includes(i) &&
          !few?.of.includes(i) &&
          !m.used.includes(i) &&
          !typedUsed(rank).includes(i),
      ),
      amountUsed.length ? amountUsed : (typed[rank]!.count?.used ?? []),
      m.used,
      m.item,
    );
    if (unread) {
      const timing = futureWarning(at, s.context);
      if ((inherited ?? "given") !== "given") return [doseOf(null, confidence, timing)];
      const ends = rangeAmounts(
        s.tokens,
        rest.filter((i) => !m.used.includes(i)),
        m.item.dose,
      );
      return askedAmount(
        doseOf(null, confidence, timing),
        unread,
        m.item.dose,
        undefined,
        ends.length ? ends : [countWithPart(s.tokens, typed[rank]!.count?.used ?? [], m.item.dose) ?? said],
      );
    }
    // "tylenol 1 tablet plus advil": a medication named and not logged, and the amount may be either's.
    const other = (inherited ?? "given") === "given" && otherMedication(s, m, name);
    if (other)
      return askedAmount(
        doseOf(null, confidence, futureWarning(at, s.context)),
        other,
        m.item.dose,
        `“${other}” is named here too, and this logs only ${m.item.name}.`,
        [said],
      );
    // "lisinopril 10" at 10 mg with a usual 2 tablets: one tablet or the usual two? The caretaker says.
    if (!said && typed[rank]!.wholeAtStrength && isSeveralUnits(m.item.dose)) {
      // A dose that wasn't given has no amount to choose, and none to guess.
      if ((inherited ?? "given") !== "given") return [doseOf(null, confidence, futureWarning(at, s.context))];
      const usual = m.item.dose!.trim();
      const message = `Choose the amount: ${m.item.strength} is the strength, and the usual dose is ${usual}.`;
      return [
        {
          ...doseOf(null, confidence, [...futureWarning(at, s.context), { message, blocking: true }]),
          asksAmount: true,
        },
        ...[countedAmount("1", 1, usual), usual].map((choice, i) => ({
          ...doseOf(choice, confidence - (i + 1) * 0.001, futureWarning(at, s.context)),
          amountChoice: choice,
        })),
      ];
    }
    return [doseOf(said ?? m.item.dose ?? null, confidence, futureWarning(at, s.context))];
  });
};

/**
 * A pass's Given all: "gave evening meds", "gave morning", "evening meds
 * given", and "gave meds" or "gave all", which mean the pass due now (the
 * pass nearest a time phrase when there is one; otherwise due passes first,
 * then the nearest by the clock). Only "given": skipping or refusing a whole
 * pass is a dose at a time. Any other word (a medication's name, a note)
 * makes it something else.
 */
const passReadings = (s: PartState, forced: boolean): QuickEntryReading[] => {
  const passes = s.context.passes ?? [];
  if (!passes.length) return [];
  // Given all is the worst wrong reading: any negating word in the part rules it out.
  if (s.tokens.some((t) => isNegating(t.w))) return [];
  let status: DoseStatus | null = null;
  let verb = -1;
  for (const i of s.free) {
    const w = s.tokens[i]!.w;
    if (w in DOSE_VERBS) {
      status = DOSE_VERBS[w]!;
      verb = i;
      break;
    }
  }
  const inherited = status ?? s.previousDose;
  if (inherited && inherited !== "given") return [];
  const rest = s.free.filter((i) => i !== verb);

  // A pass named by all its words, the longest name first ("Late evening" over "Evening").
  const restWords = new Map(rest.map((i) => [i, wordsOf(s.tokens[i]!.w)[0] ?? ""]));
  const named = passes
    .map((pass) => {
      const words = wordsOf(pass.name);
      const used = words.map((w) => [...restWords].find(([, t]) => t === w)?.[0]);
      return words.length && used.every((i) => i !== undefined) ? { pass, used } : null;
    })
    .filter((m): m is { pass: QuickEntryPass; used: number[] } => !!m)
    .sort((a, b) => b.used.length - a.used.length)[0];
  const others = rest.filter((i) => !named?.used.includes(i) && !FILLER.has(s.tokens[i]!.w));
  // "Med time" is the screen's word for a pass: "time" counts only right after "med" ("gave evening med time").
  const medTime = (i: number) =>
    MED_TIME_WORDS.has(s.tokens[i]!.w) &&
    MED_TIME_LEADS.has(s.tokens[i - 1]?.w ?? "") &&
    others.includes(i - 1);
  if (!others.every((i) => GENERIC_MEDS.has(s.tokens[i]!.w) || medTime(i))) return [];
  const generic = others.length > 0;
  if (!named && !generic) return [];
  if (!inherited && !forced && !(named && generic)) return [];

  const at = s.time.past.at;
  const minutes = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  const clock = (d: Date) => {
    const parts = dateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: s.context.timeZone,
    }).formatToParts(d);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
    return minutes(`${get("hour")}:${get("minute")}`);
  };
  const distance = (pass: QuickEntryPass) => {
    const d = Math.abs(minutes(pass.time) - clock(at));
    return Math.min(d, 24 * 60 - d);
  };
  // Without a name: with a time phrase, the pass nearest it; otherwise due passes first. Never one
  // given only as needed: its stored time names no round.
  const ranked = named
    ? [named.pass]
    : passes
        .filter((p) => !p.asNeeded)
        .sort(
          (a, b) =>
            Number(a.open === 0) - Number(b.open === 0) ||
            (s.time.spec ? 0 : Number(!a.due) - Number(!b.due)) ||
            distance(a) - distance(b),
        );
  for (const i of [...(verb >= 0 ? [verb] : []), ...(named?.used ?? []), ...others]) s.claimed.add(i);
  return ranked.slice(0, 3).map((pass, rank) => {
    const base = named
      ? status || forced
        ? 0.97
        : inherited
          ? 0.85
          : 0.75
      : (pass.due && pass.open !== 0) || s.time.spec
        ? 0.92
        : 0.55;
    const warnings = futureWarning(at, s.context);
    // A typed time counts its own round, as Save does; a future one is refused already.
    const open = s.time.spec ? s.context.openAt?.(pass.id, at) : pass.open;
    if (open === 0 && !warnings.some((w) => w.blocking))
      warnings.push({
        message: pass.asNeeded
          ? pass.open === 0
            ? passHasNoMedications(pass.name)
            : asNeededGivenThen(pass.name)
          : pass.interval || s.time.spec
            ? nothingAtThatTime(pass.name)
            : nothingLeftToday(pass.name),
        blocking: true,
      });
    const given = reading(
      "dose",
      { type: "givePass", passId: pass.id, occurredAt: at.toISOString() },
      base - rank * 0.05,
      warnings,
    );
    return s.time.spec ? { ...given, typedTime: true as const } : given;
  });
};

const hasSymptomWord = (tokens: readonly Token[], idx: readonly number[]) => {
  const text = ` ${idx.map((i) => tokens[i]!.w).join(" ")} `;
  return SYMPTOM_STEMS.some((stem) =>
    stem.includes(" ") ? text.includes(` ${stem} `) : idx.some((i) => tokens[i]!.w.startsWith(stem)),
  );
};

/** "PT" in capitals is physical therapy, never "pt" for the patient. */
const isFiller = (token: Token, filler: ReadonlySet<string>) =>
  filler.has(token.w) && !(token.w === "pt" && /^\W*PT\b/.test(token.raw));

const stripLeading = (tokens: readonly Token[], idx: number[], filler: ReadonlySet<string>) => {
  let k = 0;
  while (k < idx.length && isFiller(tokens[idx[k]!]!, filler)) k++;
  return idx.slice(k);
};

/** Without the words that end a name before what follows it: "fatigue is an", "swelling noted". */
const stripTrailing = (tokens: readonly Token[], idx: number[]) => {
  let k = idx.length;
  while (k > 0 && TRAILING_SYMPTOM_FILLER.has(tokens[idx[k - 1]!]!.w)) k--;
  return idx.slice(0, k);
};

/** A number before one of these is an amount or a length, not a severity. */
const NOT_SEVERITY_AFTER =
  /^(tablets?|tabs?|capsules?|caps?|pills?|mg|mcg|g|ml|mls|cc|units?|puffs?|drops?|hours?|hrs?|h|min|mins|minutes?|times|x|kg|lbs?|pounds?|days?|weeks?|%)$/;

/** Whether the words are only a medication's: "tylenol" is never a symptom's name. */
const onlyMedicationWords = (s: PartState, idx: readonly number[]) => {
  const words = idx.filter((i) => !LEADING_SYMPTOM_FILLER.has(s.tokens[i]!.w) && !isNegating(s.tokens[i]!.w));
  return (
    words.length > 0 && words.every((i) => s.context.medications.some((m) => namesMedication(m, s.tokens, i)))
  );
};

/** Words between a medication and the time it was given: "lipitor was around 10". */
const GIVEN_AT_LINKS = new Set(["was", "is", "at", "around", "about", "by", "@"]);

/**
 * Whether the number at `i` is about a medication, never a severity: its count, with the links and whose it
 * was between ("2 of the lasix", "1 lasix"), or the time it was given ("lipitor was around 10").
 */
const aboutMedication = (s: PartState, i: number) => {
  const word = (k: number) => s.tokens[k]?.w ?? "";
  const known = new Set(knownMedicationWords(s.context, s.tokens, s.free, new Set()));
  const names = (k: number) => known.has(k);
  let k = i + 1;
  while (k <= i + 2 && (COUNT_LINKS.has(word(k)) || OWNER.test(word(k)))) k++;
  if (names(k)) return true;
  k = i - 1;
  while (k >= i - 3 && GIVEN_AT_LINKS.has(word(k))) k--;
  return k < i - 1 && names(k);
};

/**
 * Whether the symptom words among `idx` all follow a "for" after a medication: what it was taken for
 * ("Furosemide for ankle swelling"), not a symptom of its own.
 */
const takenFor = (s: PartState, idx: readonly number[]) => {
  const known = new Set(knownMedicationWords(s.context, s.tokens, idx, new Set()));
  const at = idx.findIndex((i, k) => s.tokens[i]!.w === "for" && idx.slice(0, k).some((j) => known.has(j)));
  return at > 0 && !hasSymptomWord(s.tokens, idx.slice(0, at));
};

const symptomReadings = (s: PartState, forced: boolean): QuickEntryReading[] => {
  const at = s.time.past.at;
  // The catalog's spelling for a name it has (same key: case and spaces), the typed words tried first: a
  // group with a "Dizzy" row keeps logging under it. Else a symptom's word said as how the person is
  // ("nauseous") is the symptom's own name, else the words as typed.
  const named = (name: string) => {
    // "headache's a 4": the 's is "is", not the name's.
    const said = withoutFullStop(name);
    const bare = said.replace(/['’]s$/u, "");
    const last = tokenize(bare).at(-1);
    const words = bare !== said && last && hasSymptomWord([last], [0]) ? bare : said;
    const catalog = s.context.symptoms ?? [];
    const own = similarSymptoms(words, catalog).exact?.name;
    if (own) return own;
    const typed = capitalize(
      truncate(SYMPTOM_FORMS[words.toLocaleLowerCase("en-US")] ?? words, TIMELINE_LIMITS.symptomName),
    );
    return similarSymptoms(typed, catalog).exact?.name ?? typed;
  };
  const make = (name: string, severity: number | null, note: string | null, confidence: number) =>
    reading(
      "symptom",
      {
        type: "logSymptom",
        name: named(name),
        severity,
        note,
        occurredAt: at.toISOString(),
      },
      confidence,
      futureWarning(at, s.context),
    );

  const free = s.free.filter((i) => !s.claimed.has(i));
  // Only a rating ("3 out of 10", "it's a 7"): no symptom is named by its words.
  if (
    !forced &&
    ratingOf(
      free.map((i) => s.tokens[i]!),
      true,
    ) !== undefined
  )
    return [];

  // An incident ("fell in the bathroom"): the symptom by its canonical name,
  // no severity, the words after it as the note. A visit to a named provider
  // ("saw Dr. Lee after the fall") is about the visit first.
  const incident = s.vocab.find((m) => m.entry.role === "symptomIncident");
  if (incident) {
    const last = incident.used.at(-1)!;
    const afterIdx = stripLeading(
      s.tokens,
      free.filter((i) => i > last),
      new Set(["-", ":", "="]),
    );
    const note = meaningful(s.tokens, afterIdx)
      ? truncate(rawOf(s.tokens, afterIdx), TIMELINE_LIMITS.body)
      : null;
    const visit = s.naming.length > 0 && hasRole(s, "visitVerb", "appointmentWord");
    return [make(incident.entry.name!, null, note, forced ? 1 : visit ? 0.7 : 0.88)];
  }

  if (free.some((i) => s.tokens[i]!.w in DOSE_VERBS || saidNoBecause(s, i))) return [];
  // A severity: "6", "6/10", "6 out of 10", "6 of 10"; a scale's own number ("out of 10") is none.
  let scale = -1;
  for (const [pos, i] of free.entries()) {
    const w = s.tokens[i]!.w;
    const end = i < scale ? undefined : severityAt(s.tokens, i);
    if (end === undefined) continue;
    // "right so 2 of the lasix": a number about a medication rates nothing, unless a symptom is named before it.
    if (aboutMedication(s, i) && !hasSymptomWord(s.tokens, free.slice(0, pos))) continue;
    scale = end;
    const severity = Number(/^\d+/.exec(w)![0]);
    const explicit = w.includes("/") || end > i + 1;
    let before = stripLeading(s.tokens, free.slice(0, pos), LEADING_SYMPTOM_FILLER);
    const led = before.length > 0;
    // "pain level 6", "pain of 6", "headache, it's a 7", "pain about 3/10"
    while (
      before.length &&
      (TRAILING_SYMPTOM_FILLER.has(s.tokens[before.at(-1)!]!.w) || isRatingLead(s.tokens[before.at(-1)!]!.w))
    )
      before = before.slice(0, -1);
    const after = free.filter((k) => k >= end);
    // "I'd say 5/10 if you want a number": a rating's lead words, and no symptom after it either.
    if (led && !before.length && !hasSymptomWord(s.tokens, after)) continue;
    if (before.length) {
      // "not 2 tylenol": a negating word is no symptom's name either.
      if (!forced && (before.every((k) => isNegating(s.tokens[k]!.w)) || onlyMedicationWords(s, before)))
        return [];
      const noteIdx = stripLeading(s.tokens, after, new Set(["in", "on", "at", "-", ":", "the"]));
      const note = meaningful(s.tokens, noteIdx) ? rawOf(s.tokens, noteIdx) : null;
      const long = before.length > 6;
      return [make(rawOf(s.tokens, before), severity, note, forced ? 1 : long ? 0.5 : 0.85)];
    }
    if (explicit && after.length) {
      const cut = after.findIndex((k) =>
        ["in", "on", "when", "after", "since", "at"].includes(s.tokens[k]!.w),
      );
      const nameIdx = cut > 0 ? after.slice(0, cut) : after;
      const noteIdx = cut > 0 ? stripLeading(s.tokens, after.slice(cut), new Set(["in", "on", "at"])) : [];
      if (!meaningful(s.tokens, nameIdx)) continue;
      if (!forced && onlyMedicationWords(s, nameIdx)) return [];
      return [
        make(
          rawOf(s.tokens, nameIdx),
          severity,
          meaningful(s.tokens, noteIdx) ? rawOf(s.tokens, noteIdx) : null,
          forced ? 1 : 0.8,
        ),
      ];
    }
  }

  // No severity: a short complaint ("dizzy", "nausea after lunch").
  if (free.length < s.free.length) return [];
  const idx = stripTrailing(s.tokens, stripLeading(s.tokens, free, LEADING_SYMPTOM_FILLER));
  if (!meaningful(s.tokens, idx)) return [];
  const word = hasSymptomWord(s.tokens, idx);
  if (!word && !forced) return [];
  if (!forced && takenFor(s, idx)) return [];
  const short = idx.length <= 5;
  // Its passing negated is said of it, not its name: "Nausea not gone".
  const tail = passingNegatedAt(s.tokens, idx);
  if (tail > 0 && meaningful(s.tokens, idx.slice(0, tail)))
    return [
      make(
        rawOf(s.tokens, idx.slice(0, tail)),
        null,
        rawOf(s.tokens, idx.slice(tail)),
        forced ? 1 : short ? 0.6 : 0.3,
      ),
    ];
  return [make(rawOf(s.tokens, idx), null, null, forced ? 1 : short ? 0.6 : 0.3)];
};

/**
 * Where a symptom's words turn to its passing negated, with the helpers just
 * before ("Nausea not gone", "Nausea has not resolved", "Nausea still not
 * cleared"): the place in `idx` past its first word, else -1.
 */
const passingNegatedAt = (tokens: readonly Token[], idx: readonly number[]) => {
  const word = (k: number) => (k < idx.length ? (tokens[idx[k]!]?.w ?? "") : "");
  for (let k = 1; k < idx.length; k++) {
    if (!negatesPassing(word, k)) continue;
    let from = k;
    while (from > 1 && (word(from - 1) === "still" || NEGATION_LEADS.has(word(from - 1)))) from--;
    return from;
  }
  return -1;
};

/** Words that never start an event's title. */
const TITLE_LEADING = new Set([...FILLER, "see", "seeing", "w/", "w", "about", "re"]);

/**
 * An event's time, read `direction` when ambiguous: a day without a time of
 * day is all day; no time phrase at all is null (the caller decides).
 */
const eventTime = (s: PartState, direction: TimeDirection): ResolvedTime | null => {
  const spec = s.time.spec;
  if (!spec) return null;
  const resolved = direction === "past" ? s.time.past : s.time.future;
  const dayOnly = !("relativeMinutes" in spec) && !!spec.day && !spec.clock && !spec.period;
  if (dayOnly && !resolved.allDay) {
    const tz = s.context.timeZone;
    return { at: wallTime(localDate(resolved.at, tz), 0, 0, tz), allDay: true };
  }
  return resolved;
};

/** All day today, in the recipient's zone. */
const allDayToday = (s: PartState): ResolvedTime => ({
  at: wallTime(localDate(s.context.now, s.context.timeZone), 0, 0, s.context.timeZone),
  allDay: true,
});

/**
 * An event: an appointment word ("appt dr lee tue 2pm"), a provider named
 * clearly ("Dr. Elena Alvarez on the 25th", "saw Dr. Lee today"), or a time
 * ahead ("dinner tomorrow", only an alternative to the todo such a line
 * makes). Its time reads ahead, or back after a visit
 * verb; a provider's event with no time is all day today. Its title is the
 * words left once the time, the provider, the verb and filler are out, else
 * the provider's name; its place is "at <place>" (a provider's address when
 * that names one), else the first provider's address. With a contact verb or
 * a note incident it's only an alternative to the note.
 *
 * Words left for the title (or a typed place) too long for a title, or a line
 * break, make it an unnamed event with the whole part as its text
 * (`fieldsFor`); a place that long is prose, so it isn't the place.
 */
/**
 * Visit verbs too loose to mean a visit on their own ("had a rough night",
 * "went for a walk"): they don't make a line on a provider's page its event.
 */
const LOOSE_VISIT_VERBS = new Set(["had", "went"]);

/**
 * Whether a line on a provider's page that names none tells of a visit ("saw
 * her yesterday"): the page's provider then counts as named, so it's an event
 * with them. Any other line there ("refill sent") keeps its reading (B-1056).
 */
const visitsPageProvider = (s: PartState) =>
  !!s.pageProvider &&
  s.vocab.some((m) => m.entry.role === "visitVerb" && !LOOSE_VISIT_VERBS.has(m.entry.phrase));

const eventReadings = (s: PartState, forced: boolean): QuickEntryReading[] => {
  const keywordIdx = roleIdx(s, "appointmentWord");
  const verbIdx = roleIdx(s, "visitVerb", "contactVerb");
  const keyword = keywordIdx.length > 0;
  const visit = hasRole(s, "visitVerb");
  const naming = s.naming.length > 0 || visitsPageProvider(s);
  const ahead = !!s.time.spec && saysFuture(s.time.spec);
  if (!keyword && !ahead && !naming && !forced) return [];
  // On a provider's page an event naming none is with that one, ranked as if named.
  const withProvider = aboutProvider(s);

  let rest = s.free.filter((i) => !keywordIdx.includes(i) && !verbIdx.includes(i));

  // The place: "at Riverside" (a time after "at" was taken already).
  const placeIdx: number[] = [];
  const atPos = rest.findIndex((i) => s.tokens[i]!.w === "at");
  if (atPos >= 0) {
    for (
      let k = atPos + 1;
      k < rest.length && !["with", "for", "to", "about"].includes(s.tokens[rest[k]!]!.w);
      k++
    )
      placeIdx.push(rest[k]!);
    if (placeIdx.length) rest = rest.filter((i) => i !== rest[atPos] && !placeIdx.includes(i));
  }
  const providers = s.providers.length ? s.providers : linkedProviders(s);
  const providerUsed = new Set(providers.flatMap((p) => p.used));
  const placeProvider = providers.find((p) => p.used.some((i) => placeIdx.includes(i)));
  const placeText = placeIdx.length ? rawOf(s.tokens, placeIdx) : null;
  // A private person's address (a neighbor's home) never fills the place.
  const shares = ({ type, memberId = null, emergencyRank = null }: QuickEntryProvider) =>
    sharesContactDetails({ type, memberId, emergencyRank });
  const address = (p: NameMatch<QuickEntryProvider> | undefined) =>
    (p && shares(p.item) && p.item.address?.trim()) || null;
  // A provider's own name in the place ("at Riverside Dialysis") isn't measured.
  const placeOver = isOverCut(
    rawOf(
      s.tokens,
      placeIdx.filter((i) => !providerUsed.has(i)),
    ),
  );
  const typedPlace = placeOver ? null : placeText;
  const place = placeProvider
    ? address(placeProvider) || typedPlace
    : (typedPlace ?? address(providers.find((p) => address(p))));

  const titleIdx = stripLeading(
    s.tokens,
    rest.filter((i) => !providerUsed.has(i)),
    TITLE_LEADING,
  ).filter((i, k, all) => !(k === all.length - 1 && ["with", "w/", "for", "to"].includes(s.tokens[i]!.w)));
  const titleWords = meaningful(s.tokens, titleIdx) ? rawOf(s.tokens, titleIdx) : "";
  const named = (s.naming[0] ?? providers[0])?.item.name;
  const title = keyword
    ? titleWords
      ? capitalize(titleWords)
      : named
        ? `Event with ${named}`
        : "Event"
    : capitalize(titleWords || named || s.text);

  // A title made for it, or a provider's own name, isn't measured: only what was typed.
  const fields =
    named && !titleWords && !placeOver && !hasLineBreak(s)
      ? { title: truncate(title, TIMELINE_LIMITS.title), text: null }
      : eventFields(s, title, placeOver ? s.text : titleWords || s.text);

  const warnings: QuickEntryWarning[] = [];
  let when = eventTime(s, visit ? "past" : "future");
  if (!when) {
    if (providers.length) when = allDayToday(s);
    else {
      when = s.time.past;
      if (keyword)
        warnings.push({
          message: "No time given, so it's set to now. Edit it to choose when.",
          blocking: false,
        });
    }
  }
  const noteFirst = hasRole(s, "contactVerb", "noteIncident");
  const confidence = forced
    ? 1
    : keyword
      ? 0.9
      : withProvider
        ? noteFirst
          ? 0.5
          : visit
            ? 0.85
            : 0.8
        : ahead
          ? 0.3 // below the todo a note line ahead becomes: plans without a provider are todos
          : 0.5;
  return [
    reading(
      "event",
      {
        type: "addEvent",
        ...fields,
        occurredAt: when.at.toISOString(),
        allDay: when.allDay,
        place: place ? truncate(place, TIMELINE_LIMITS.place) : null,
        providerIds: providers.map((p) => p.item.id),
        timeZone: s.context.timeZone,
      },
      confidence,
      warnings,
    ),
  ];
};

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const TRAILING_PUNCTUATION = /[)"'”’\].,!?:;]+$/;

/**
 * The part's text with each clearly named provider's words ("dr lee") as
 * "@<their name>" ("@Dr. Sandra Lee"), where the note's mention of them goes.
 * Words that aren't one run in the text are left as typed; the mention then
 * goes at the end (`noteDocFromText`).
 */
const mentionedText = (s: PartState) => {
  let text = s.text;
  for (const m of s.naming) {
    const used = [...m.used].sort((a, b) => a - b);
    if (used.some((i, k) => k > 0 && i !== used[k - 1]! + 1)) continue;
    const raws = used.map((i) => s.tokens[i]!.raw);
    const trailing = TRAILING_PUNCTUATION.exec(raws.at(-1)!)?.[0] ?? "";
    raws[raws.length - 1] = raws.at(-1)!.slice(0, raws.at(-1)!.length - trailing.length);
    const pattern = new RegExp(
      `(^|[\\s("'“‘[])${raws.map(escapeRegExp).join("\\s+")}(?![\\p{L}\\p{N}])`,
      "u",
    );
    text = text.replace(pattern, (_, before: string) => `${before}@${m.item.name}`);
  }
  return text;
};

const hasLineBreak = (s: PartState) => /[\r\n]/.test(s.text);

/** An event's title and text: `title` when `words` are short enough, else unnamed, with all that was typed. */
const eventFields = (s: PartState, title: string, words: string) => {
  const { text } = fieldsFor(words, { lineBreak: hasLineBreak(s), body: mentionedText(s) });
  return { title: text === null ? title : "Event", text };
};

/**
 * Whether the line opens by asking for something to be done ("call the
 * pharmacy", "remember to …") and nothing in it reports what happened.
 */
const asksForAction = (s: Pick<PartState, "vocab" | "free">) =>
  s.vocab.some(
    (m) => m.used[0] === s.free[0] && (m.entry.role === "requestVerb" || m.entry.role === "requestLead"),
  ) && !hasRole(s, "reportWord", "visitVerb", "contactVerb");

/**
 * Whether the part says a time ahead for a note: a phrase that points ahead
 * on its own ("tomorrow", "in 2 hours", "next friday"), any time beside an
 * appointment word that isn't a visit ("appt friday 3pm"), a part of day with
 * no day on a line asking for something ("call the pharmacy in the morning"),
 * a weekday not marked "last" on such a line ("check bp 120/80 friday" is the
 * coming one), or one that, read back as a note's is, is still to come today ("tonight",
 * "this evening"). A note can't be ahead, so such a line is a todo.
 */
const noteAhead = (s: PartState) => {
  if (!s.time.spec) return false;
  if ("period" in s.time.spec && s.time.spec.period && !s.time.spec.day && asksForAction(s)) return true;
  const day = "day" in s.time.spec ? s.time.spec.day : undefined;
  const comingWeekday = !!day && "weekday" in day && day.modifier !== "last" && asksForAction(s);
  const forward =
    saysFuture(s.time.spec) || comingWeekday || (hasRole(s, "appointmentWord") && !hasRole(s, "visitVerb"));
  const at = forward ? s.time.future.at : s.time.usual.at;
  return at.getTime() > s.context.now.getTime() + DEVICE_FUTURE_SKEW_MS;
};

/**
 * Whether the line asks for something at a time still ahead ("check bp 120/80
 * tomorrow", "ask about pain tonight"): its measurement or complaint is what
 * to ask about, not a report, so the todo comes before them.
 */
const requestsAhead = (s: PartState, ahead: boolean) => ahead && asksForAction(s);

/** Below a todo and its note: a vital or symptom on a line that only asks for one. */
const ASKED_FOR_CONFIDENCE = 0.3;

/** A note's title and text (empty when its title says it all). */
const noteFields = (words: string, options?: Parameters<typeof fieldsFor>[1]) => {
  const { title, text } = fieldsFor(words, options);
  return { title, text: text ?? "" };
};

/**
 * A note: what happened, at the part's time read back (a bare weekday or
 * day of the month is the last one). A time still ahead blocks it. With
 * `now`, it's dated now whatever the line says (the note a todo line offers).
 * Short words are its title, as typed; longer ones its text (`fieldsFor`).
 */
const noteReading = (s: PartState, confidence: number, { now = false } = {}): QuickEntryReading => {
  const at = now ? s.context.now : s.time.past.at;
  // The providers it names clearly are linked, and mentioned in its text (a title can't hold a mention).
  const providerIds = [...new Set(linkedProviders(s).map((m) => m.item.id))];
  return reading(
    "note",
    {
      type: "addNote",
      ...noteFields(s.text, { lineBreak: hasLineBreak(s), body: mentionedText(s) }),
      occurredAt: at.toISOString(),
      providerIds,
    },
    confidence,
    now ? [] : futureWarning(at, s.context),
  );
};

/**
 * An event from any text ("Save as event instead"): the text is its title
 * (a long one, its body), its time read ahead, linked to the providers a note of it would link.
 */
const eventFromText = (s: PartState, confidence: number): QuickEntryReading => {
  const when = eventTime(s, "future") ?? s.time.past;
  return reading(
    "event",
    {
      type: "addEvent",
      ...eventFields(s, capitalize(s.text), s.text),
      occurredAt: when.at.toISOString(),
      allDay: when.allDay,
      place: null,
      providerIds: [...new Set(linkedProviders(s).map((m) => m.item.id))],
      timeZone: s.context.timeZone,
    },
    confidence,
  );
};

/** Words left at the end of a todo's title by its due or assignee ("call pharmacy by friday"). */
const TODO_TRAILING = new Set([
  "by",
  "on",
  "at",
  "before",
  "due",
  "for",
  "until",
  "till",
  "to",
  "-",
  ":",
  "@",
]);

/**
 * The member a todo names after "for" or "@", starting at word `k`: the
 * longest match of a member's full name, else their first name. Two members
 * sharing the words is ambiguous (nobody is assigned).
 */
/** A token as one folded word, or "" when it's more ("sam's" isn't Sam). */
const oneWord = (w: string) => {
  const words = wordsOf(w);
  return words.length === 1 ? words[0]! : "";
};

const matchMember = (s: PartState, k: number, first: string) => {
  const members = s.context.members ?? [];
  let bestLength = 0;
  let found: QuickEntryMember[] = [];
  for (const member of members) {
    const words = wordsOf(member.name);
    if (!words.length) continue;
    const said = (n: number) => (n === 0 ? first : oneWord(s.tokens[k + n]?.w ?? ""));
    let length = 0;
    while (length < words.length && s.free.includes(k + length) && said(length) === words[length]) length++;
    // Only the whole name, or the first name on its own.
    if (length !== words.length && length !== 1) length = length > 1 ? 1 : 0;
    if (!length) continue;
    if (length > bestLength) {
      bestLength = length;
      found = [member];
    } else if (length === bestLength) found.push(member);
  }
  return bestLength ? { members: found, used: Array.from({ length: bestLength }, (_, n) => k + n) } : null;
};

/**
 * A todo (when the part asks for one, or a note line says a time ahead): its
 * title is what's left once the due phrase and the assignee are taken out.
 * "for Sam" or "@Sam" names a member (a name that matches nobody stays in the
 * title; a typed-in assignee is chosen in the sheet). A time phrase is the
 * due day and, when it says one, the time, read ahead in the recipient's zone.
 */
const todoReadings = (s: PartState, forced: boolean): QuickEntryReading[] =>
  forced ? [todoReading(s, 1)] : [];

const todoReading = (s: PartState, confidence: number): QuickEntryReading => {
  const warnings: QuickEntryWarning[] = [];
  let assigneeId: string | null = null;
  let assigneeUsed: number[] = [];
  for (const i of s.free) {
    const w = s.tokens[i]!.w;
    const at = w.startsWith("@") && w.length > 1;
    if (!at && w !== "for") continue;
    const match = at
      ? matchMember(s, i, oneWord(w.slice(1)))
      : s.free.includes(i + 1)
        ? matchMember(s, i + 1, oneWord(s.tokens[i + 1]!.w))
        : null;
    if (!match) continue;
    assigneeUsed = at ? match.used : [i, ...match.used];
    if (match.members.length === 1) assigneeId = match.members[0]!.id;
    else {
      const said = rawOf(s.tokens, match.used).replace(/^@/, "");
      warnings.push({
        message: `More than one member is called ${said}, so nobody is assigned. Edit it to choose.`,
        blocking: false,
      });
    }
    break;
  }

  let titleIdx = s.free.filter((i) => !assigneeUsed.includes(i));
  while (titleIdx.length && TODO_TRAILING.has(s.tokens[titleIdx.at(-1)!]!.w))
    titleIdx = titleIdx.slice(0, -1);
  titleIdx = stripLeading(s.tokens, titleIdx, new Set(["due", "-", ":"]));
  const title = truncate(capitalize(rawOf(s.tokens, titleIdx)), TODO_LIMITS.title);
  if (!title) warnings.push({ message: "Say what the todo is.", blocking: true });

  let dueOn: string | null = null;
  let dueTime: string | null = null;
  if (s.time.spec) {
    const { at, allDay } = s.time.future;
    dueOn = localDate(at, s.context.timeZone);
    if (!allDay) dueTime = localTime(at, s.context.timeZone).slice(0, 5);
    const passed = allDay
      ? dueOn < localDate(s.context.now, s.context.timeZone)
      : at.getTime() < s.context.now.getTime();
    if (passed) warnings.push({ message: "That's already past, so it's overdue.", blocking: false });
  }

  return reading(
    "todo",
    {
      type: "addTodo",
      title,
      assigneeId,
      dueOn,
      dueTime,
      providerId: null,
      medicationId: null,
      eventId: null,
      ...(s.repeatRule ? { repeatRule: s.repeatRule } : {}),
    },
    confidence,
    warnings,
  );
};

/** A medication or provider to add: no actions; its card's Save opens the Add sheet filled in. */
const newItemReading = (
  draft: NewItemDraft,
  confidence: number,
  near?: string | null,
): QuickEntryReading => ({
  kind: draft.kind,
  label: KIND_LABELS[draft.kind],
  actions: [],
  confidence,
  warnings: near ? [{ message: `Not on our medicine list. Did you mean ${near}?`, blocking: false }] : [],
  newItem: draft,
});

/** Words that may lead the time a lab line ends on: "… drawn friday", "… from yesterday". */
const LAB_TIME_LEADS = new Set(["from", "on", "drawn", "taken", "collected", "done", "this", "at"]);
/**
 * A `labs:` part's results, and the time it ends on. The time is only what stands after the last result, never one
 * of the numbers: "labs: sodium 131, hgb 12 yesterday 8am". A part that can't be read whole has no results, and
 * only a time that is no bare number.
 */
const readLabs = (body: string): { labs: LabResult[] | null; spec: TimeSpec | null } => {
  const read = (text: string) => {
    const results = readLabLine(text);
    return results && (labResultsDetailsZSchema.safeParse({ results }).data?.results ?? null);
  };
  const labs = read(body);
  if (labs) return { labs, spec: null };
  const words = [...body.matchAll(/\S+/g)];
  let last: TimeSpec | null = null;
  for (let k = words.length - 1; k > 0; k--) {
    const said = words.slice(k).map(([word]) => readWord(word));
    const time = findTime(said);
    if (!time || !said.every((w, i) => time.used.has(i) || LAB_TIME_LEADS.has(w))) continue;
    const before = read(body.slice(0, words[k]!.index));
    if (before) return { labs: before, spec: time.spec };
    if (!/^\d+$/.test(said[0]!)) last = time.spec;
  }
  return { labs: null, spec: last };
};

/** Lab results: a `labs:` part's alone, all day today unless it says when. Nothing where any of it can't be read. */
const labReadings = (s: PartState): QuickEntryReading[] => {
  if (!s.labs) return [];
  const when = eventTime(s, "past") ?? allDayToday(s);
  return [
    reading(
      "labResults",
      {
        type: "addLabResults",
        results: s.labs,
        occurredAt: when.at.toISOString(),
        allDay: when.allDay,
        providerIds: [],
      },
      1,
      futureWarning(when.at, s.context),
    ),
  ];
};

const DETECTORS: Record<
  Exclude<ActionKind, "note">,
  (s: PartState, forced: boolean) => QuickEntryReading[]
> = {
  vital: vitalReadings,
  nutrition: nutritionReadings,
  dose: (s, forced) => [...passReadings(s, forced), ...doseReadings(s, forced)],
  symptom: symptomReadings,
  event: eventReadings,
  todo: todoReadings,
  labResults: labReadings,
};

/** A proper fraction with a dose-like denominator: "3/8", "1/6", not "4/3" or "3/7". */
const DOSE_FRACTION = /^([1-9])\/([234568])$/;

const isDoseFraction = (tokens: readonly Token[], i: number) => {
  const fraction = DOSE_FRACTION.exec(tokens[i]!.w);
  return !!fraction && Number(fraction[1]) < Number(fraction[2]) && tokens[i - 1]?.w !== "on";
};

/**
 * Whether the word at `i` is a fraction typed directly before a medication's
 * words ("gave 3/8 tylenol", "3/8 of a tylenol"), so its amount and not a date.
 * "on" still makes it a date ("on 3/8 tylenol"). Without a dose verb the line
 * must be only the fraction and the name, so "appt 3/8 tylenol review" and
 * "dr lee 3/8 tylenol refill" keep their date.
 */
const isFractionAmount = (
  tokens: readonly Token[],
  medications: readonly QuickEntryMedication[],
  i: number,
  forcedDose: boolean,
) => {
  if (!isDoseFraction(tokens, i)) return false;
  let first = i + 1;
  while (first <= i + 2 && COUNT_LINKS.has(tokens[first]?.w ?? "")) first++;
  let named = first;
  while (/^\d/.test(tokens[named]?.w ?? "")) named++;
  if (named >= tokens.length) return false;
  const verb = forcedDose || tokens.some((t) => t.w in DOSE_VERBS);
  return medications.some(
    (m) =>
      namesMedication(m, tokens, named, { verb }) &&
      nameNumbers(m, tokens, named, -1, (k) => k >= first).length === named - first &&
      (verb || (i === 0 && tokens.slice(named).every((_, k) => namesMedication(m, tokens, named + k)))),
  );
};

/**
 * Whether the word at `i` is a fraction typed directly after a medication's
 * name on a line that gives it ("gave tylenol 3/8"), so its amount and not a
 * date. A dose not given has no amount, so there it stays a date ("skipped
 * tylenol 3/8"), as it does after a count ("gave 2 tylenol 3/8") or a time
 * unit ("gave tylenol 3/8 days"), and on a line asking for it rather than
 * reporting it ("need to take tylenol 3/8"). A "no" about a symptom doesn't
 * count against the dose ("no pain gave tylenol 3/8"). Without a verb the line
 * must be only the name and the fraction, so "refill tylenol 3/8" keeps its date.
 */
const isFractionAfterName = (
  tokens: readonly Token[],
  medications: readonly QuickEntryMedication[],
  i: number,
  forcedDose: boolean,
  previousDose: DoseStatus | null,
) => {
  if (i === 0 || !isDoseFraction(tokens, i)) return false;
  const next = tokens[i + 1]?.w ?? "";
  if (NOT_SEVERITY_AFTER.test(next) && !AMOUNT_UNITS.test(next)) return false;
  const verb = tokens.findIndex((t) => t.w in DOSE_VERBS);
  const status = verb < 0 ? previousDose : DOSE_VERBS[tokens[verb]!.w]!;
  if ((status ?? "given") !== "given") return false;
  const all = tokens.map((_, k) => k);
  if (verb >= 0) {
    const negation = negationBefore(tokens, all, verb, new Set());
    if (negation !== undefined && !symptomPhrase(tokens, all, medications, negation, verb)) return false;
    const opensWithRequest = findVocabulary(
      tokens.map((t) => vocabularyWord(t.w)),
      () => true,
    ).some((m) => m.used[0] === 0 && m.entry.role === "requestLead");
    if (opensWithRequest) return false;
  }
  let named = i - 1;
  while (named > 0 && /^\d/.test(tokens[named]!.w)) named--;
  return medications.some((m) => {
    const hasVerb = verb >= 0 || forcedDose;
    if (!namesMedication(m, tokens, named, { verb: hasVerb })) return false;
    if (nameNumbers(m, tokens, named, 1, (k) => k < i).length !== i - 1 - named) return false;
    let start = named;
    while (start > 0 && namesMedication(m, tokens, start - 1, { verb: hasVerb })) start--;
    start -= nameNumbers(m, tokens, start, -1, (k) => k >= 0).length;
    let before = start - 1;
    while (before >= 0 && COUNT_LINKS.has(tokens[before]!.w)) before--;
    if (before >= 0 && isCount(countValue(tokens[before]!.w))) return false;
    return hasVerb || (start === 0 && i === tokens.length - 1);
  });
};

/**
 * Vital keywords whose following slash number is a reading, even a mistyped
 * one. Not bare "sat" (Saturday), words for what happened on a day ("fever
 * 12/8", "weighed 12/8"), or the vitals logged as events (bowels, urine, sleep).
 */
const MEASURED_VITAL_WORDS = VITAL_WORDS.filter(
  ([words, type]) =>
    !["bowelMovement", "urineOutput", "sleep"].includes(type) &&
    !["sat", "fever", "weighed", "weighs"].includes(words.join(" ")),
).map(([words]) => words);

/** Symptoms people score: a slash number after one is a score when it's at most n/10. */
const SCALE_WORDS = new Set([
  "pain",
  "ache",
  "soreness",
  "headache",
  "migraine",
  "nausea",
  "dizziness",
  "fatigue",
  "anxiety",
  "itching",
  "swelling",
  "cramps",
]);

const MEASUREMENT_LINKS = new Set([":", "=", "-", "is", "was", "of", "level"]);

/**
 * Whether the slash number at `i` follows a measurement word ("bp 12/8", "pain
 * is 5/5"), so it's a value and not a date. A year, "on" or an appointment word
 * in the line keeps the date ("bp 12/8/26", "bp on 12/8", "appt for bp 12/8").
 */
const isMeasurementValue = (tokens: readonly Token[], i: number) => {
  const slash = /^(\d{1,2})\/(\d{1,2})$/.exec(tokens[i]!.w);
  if (!slash) return false;
  let last = i - 1;
  while (last >= 0 && MEASUREMENT_LINKS.has(tokens[last]!.w)) last--;
  if (last < 0) return false;
  const measured = SCALE_WORDS.has(tokens[last]!.w)
    ? Number(slash[1]) <= Number(slash[2]) && Number(slash[2]) <= 10
    : MEASURED_VITAL_WORDS.some((words) =>
        words.every((word, k) => tokens[last - words.length + 1 + k]?.w === word),
      );
  if (!measured) return false;
  return !findVocabulary(
    tokens.map((t) => vocabularyWord(t.w)),
    () => true,
  ).some((m) => m.entry.role === "appointmentWord");
};

/**
 * Whether the last word is "sat" after a line that is only a member's name
 * ("Sam sat", "Sam Rivera sat"): the verb, not Saturday. A name a provider also
 * has keeps the day ("Lee sat" can be a visit with Dr. Lee).
 */
const isSatAfterMember = (tokens: readonly Token[], context: QuickEntryContext, i: number) => {
  if (i === 0 || i !== tokens.length - 1 || tokens[i]!.w !== "sat") return false;
  const said = tokens.slice(0, i).map((t) => oneWord(t.w));
  if (context.providers.some((p) => said.some((w) => wordsOf(p.name).includes(w)))) return false;
  return (context.members ?? []).some((member) => {
    const name = wordsOf(member.name);
    return said.length === 1
      ? said[0] === name[0]
      : said.length === name.length && said.every((w, k) => w === name[k]);
  });
};

/**
 * Whether "sat" follows a number an oxygen saturation can be ("97 sat",
 * "97sat", "95% sat"): the reading's label, not Saturday.
 */
const isSatAfterValue = (tokens: readonly Token[], i: number) => {
  if (i === 0 || tokens[i]!.w !== "sat") return false;
  const n = numberToken(tokens[i - 1]!.w);
  return !!n && (n.bare || n.unit === "%") && n.value >= 50 && n.value <= 100;
};

/** A log reading this sure, the repeat's words aside, keeps the line a log ("gave tylenol every day"). */
const LOG_FIRST = 0.5;

/** On an event quick entry makes from a line with a repeat: it makes only the first. */
export const REPEATING_EVENT_MESSAGE =
  "Jot can't make a repeating event, so this is only the first one. Make it a todo to repeat it.";

/** An event this sure (an appointment word, a provider named) stays first over the repeating todo. */
const EVENT_FIRST = 0.8;

/**
 * A line with a repeat ("bins out every monday"): a repeating todo first,
 * due on the rule's first day; an event first instead when the line names a
 * provider or an appointment word, saying it won't repeat; then any weak
 * log reading, the note (dated now) and an event. Null when the line reads
 * as a vital, dose, pass or symptom: it stays one.
 */
const repeatReadings = (s: PartState): QuickEntryReading[] | null => {
  const found = [
    ...vitalReadings(s, false),
    ...passReadings(s, false),
    ...doseReadings(s, false),
    ...symptomReadings(s, false),
  ];
  if (found.some((r) => r.confidence >= LOG_FIRST)) return null;
  const logs = found.map((r) => ({ ...r, confidence: Math.min(r.confidence, ASKED_FOR_CONFIDENCE) }));
  const events = eventReadings(s, false);
  const event = events.find((r) => r.confidence >= EVENT_FIRST);
  if (event) event.warnings.push({ message: REPEATING_EVENT_MESSAGE, blocking: false });
  return [
    todoReading(s, event ? EVENT_FIRST - 0.05 : 0.85),
    ...events,
    ...logs,
    noteReading(s, 0.35, { now: true }),
    ...(events.length ? [] : [eventFromText(s, 0.2)]),
  ];
};

/** A part as read, and whether it opens by asking for something to be done (`asksForAction`). */
type ReadPart = { part: QuickEntryPart; asks: boolean };

/**
 * Read one part. With `keepNote` (the rest of a mixed line), it stays a note:
 * the note first (dated now when its words point ahead), the other readings
 * after it in their order, a dose, pass or vital after those; nothing in it
 * is a new medication or provider.
 */
/**
 * The words of a time that says since when a dose's reason held, not when it was given: "gave lactulose because
 * she's had no bowel movement since Monday".
 */
const sinceInReason = (tokens: readonly Token[]) => {
  const found = new Set<number>();
  const verb = tokens.findIndex((t) => PAST_GIVING.has(t.w));
  const since = tokens.findIndex((t, k) => t.w === "since" && verb >= 0 && k > verb);
  // The reason comes between: "gave tylenol for pain since Monday", not "gave metformin since Monday".
  if (since < 0 || !tokens.slice(verb, since).some((t) => REASON_LEADS.has(t.w) || t.w === "for"))
    return found;
  const time = findTime(tokens.slice(since + 1).map((t) => t.w));
  for (let k = 0; time?.used.has(k); k++) found.add(since + 1 + k);
  return found;
};

const parsePart = (
  text: string,
  context: QuickEntryContext,
  previousDose: DoseStatus | null,
  { keepNote = false } = {},
): ReadPart => {
  const cue = kindCue(text);
  const forced = cue?.kind ?? null;
  const body = text.slice(cue?.length ?? 0).trim();
  const tokens = tokenize(body, context.medications);
  // A fraction that is a dose's amount is hidden from the date finder; a line forced to another kind keeps it.
  const labs = forced === "labResults" ? readLabs(body) : null;
  const readsAmounts = forced === null || forced === "dose";
  // So is a measurement's value or a member's "sat", unless the line was asked to be something with a day.
  const readsValues = forced !== "event" && forced !== "todo";
  const reasonTime = readsAmounts ? sinceInReason(tokens) : new Set<number>();
  const timeWords = tokens.map((t, i) =>
    reasonTime.has(i) ||
    (readsAmounts &&
      (isFractionAmount(tokens, context.medications, i, forced === "dose") ||
        isFractionAfterName(tokens, context.medications, i, forced === "dose", previousDose))) ||
    (readsValues &&
      (isMeasurementValue(tokens, i) || isSatAfterMember(tokens, context, i) || isSatAfterValue(tokens, i)))
      ? ""
      : t.w,
  );
  const wordsLeft = (found: ReturnType<typeof findTime>, taken: ReadonlySet<number> = new Set()) => {
    const free = tokens.map((_, i) => i).filter((i) => !found?.used.has(i) && !taken.has(i));
    const vocab = findVocabulary(
      tokens.map((t) => vocabularyWord(t.w)),
      (i) => free.includes(i),
    );
    return { free, vocab };
  };
  // "tomorrow morning", "next friday morning": a part of day on a request; a report or event keeps its day.
  const partTime = (words: readonly string[], taken?: ReadonlySet<number>) => {
    const requested = forced === null || forced === "todo" ? findTime(words, { periodAfterDay: true }) : null;
    return requested && asksForAction(wordsLeft(requested, taken)) ? requested : findTime(words);
  };
  const stateOf = (spec: TimeSpec | null, { free, vocab }: ReturnType<typeof wordsLeft>): PartState => {
    const providers = matchProviders(context, tokens, free);
    // On a provider's page, a note or event naming no provider is about that one.
    const onPage = providers.length
      ? undefined
      : context.providers.find((p) => p.id === context.page?.providerId);
    const verb = vocab.some((m) => ["visitVerb", "contactVerb", "noteIncident"].includes(m.entry.role));
    return {
      text: body,
      tokens,
      time: timeOf(spec, context),
      free,
      context,
      previousDose,
      claimed: new Set(),
      vocab,
      providers,
      naming: providers.filter((m) => namesClearly(m, tokens, verb)),
      ...(onPage ? { pageProvider: { item: onPage, score: 1, used: [] } } : {}),
    };
  };
  // A lab's numbers are never a time: a `labs:` part has only the one it ends on.
  const time = labs ? null : partTime(timeWords);
  const plain = { ...stateOf(labs?.spec ?? time?.spec ?? null, wordsLeft(time)), labs: labs?.labs };

  // "bins out every monday 7am": the repeat's words are out of the time
  // phrase and the title; its first day is the due day, at the time said.
  const repeatState = (): PartState | null => {
    const today = localDate(context.now, context.timeZone);
    const words = tokens.map((t) => t.w);
    const found = readRepeat(words, today);
    if (!found) return null;
    const rest = partTime(
      timeWords.map((w, i) => (found.used.has(i) ? "" : w)),
      found.used,
    );
    const said = rest && !("relativeMinutes" in rest.spec) ? rest.spec : null;
    // "every monday from dec 1": the first one on or after that day.
    const from = said?.day
      ? localDate(
          resolveTime(said, { now: context.now, timeZone: context.timeZone, direction: "future" }).at,
          context.timeZone,
        )
      : today;
    const repeat = from === today ? found : (readRepeat(words, today, { from }) ?? found);
    const offset = Math.round((Date.parse(repeat.firstDay) - Date.parse(today)) / 86_400_000);
    const spec: TimeSpec = {
      day: { offset },
      ...(said?.clock ? { clock: said.clock } : {}),
      ...(said?.period ? { period: said.period } : {}),
    };
    return { ...stateOf(spec, wordsLeft(rest, found.used)), repeatRule: repeat.rule };
  };
  // A medication or provider to add ("new med lisinopril 10 mg daily") keeps its words.
  const newItem =
    forced === null && !keepNote ? readNewItem(body, context.providers, context.newMedicines) : null;
  const repeated = (forced === null && !newItem) || forced === "todo" ? repeatState() : null;
  const s = forced === "todo" && repeated ? repeated : plain;
  // A note incident ("911", "the ER"), or a contact verb with a provider
  // ("called Dr. Lee"), makes a note first.
  const noteFirst = hasRole(s, "noteIncident") || (hasRole(s, "contactVerb") && aboutProvider(s));

  // A note can't be ahead: a line that says a time ahead offers a todo where
  // its note would be, and the note (dated now, the whole line) after it.
  const ahead = noteAhead(s);

  let readings: QuickEntryReading[];
  if (forced === "note")
    // Asked for a note: it stays one (blocked when ahead), with the todo one tap away.
    readings = [noteReading(s, 1), ...(ahead ? [todoReading(s, 0.3)] : []), eventFromText(s, 0.2)];
  else if (forced) {
    readings = DETECTORS[forced](s, true);
    if (!readings.length && forced === "event") readings = [eventFromText(s, 1)];
    const confidence = readings.length ? 0.4 : 0.5;
    const fallback =
      forced === "todo" || ahead ? noteReading(s, confidence, { now: true }) : noteReading(s, confidence);
    if (!readings.length)
      fallback.warnings.push({
        message:
          forced === "labResults"
            ? "Couldn't read lab results in this, so it's a note."
            : `Couldn't read a ${KIND_LABELS[forced].toLowerCase()} in this, so it's a note.`,
        blocking: false,
      });
    readings.push(fallback);
  } else {
    // "new med lisinopril 10 mg", "add provider Dr Kim": ahead of any loose match to what the group has.
    readings = [
      ...(newItem ? [newItemReading(newItem.draft, newItem.confidence, newItem.near)] : []),
      ...vitalReadings(s, false),
      ...passReadings(s, false),
      ...doseReadings(s, false),
      ...nutritionReadings(s, false),
      ...symptomReadings(s, false),
      ...eventReadings(s, false),
      ...(ahead
        ? [todoReading(s, noteFirst ? 0.8 : 0.4), noteReading(s, noteFirst ? 0.45 : 0.35, { now: true })]
        : [noteReading(s, noteFirst ? 0.8 : 0.4)]),
    ];
    if (!readings.some((r) => r.kind === "event")) readings.push(eventFromText(s, 0.2));
    if (requestsAhead(s, ahead))
      readings = readings.map((r) =>
        r.kind === "vital" || r.kind === "symptom" || r.kind === "nutrition"
          ? { ...r, confidence: Math.min(r.confidence, ASKED_FOR_CONFIDENCE) }
          : r,
      );
    // A repeat makes a repeating todo, unless the line tells what happened.
    if (repeated && !hasRole(s, "reportWord", "visitVerb", "contactVerb")) {
      const made = repeatReadings(repeated);
      if (made) readings = made;
    }
  }
  readings.sort((a, b) => b.confidence - a.confidence);
  if (keepNote && forced === null) {
    // A line ahead already offers its note dated now.
    const note = readings.find((r) => r.kind === "note")!;
    const others = readings.filter((r) => r !== note);
    const logs = (r: QuickEntryReading) => r.kind === "dose" || r.kind === "vital" || r.kind === "nutrition";
    readings = [note, ...others.filter((r) => !logs(r)), ...others.filter(logs)];
  }
  return { part: { text: body, readings }, asks: asksForAction(s) };
};

// ---------------------------------------------------------------------------
// The line
// ---------------------------------------------------------------------------

/**
 * A line's parts: split on commas, semicolons, new lines, sentence ends and
 * "and" (not a comma inside a number, "1,000"). A line that starts with `n:` or `e:` (or
 * "note", "add event") is one note or event, whatever it says, and one that starts with `labs:` one report. A todo keeps its "and" ("todo: pick
 * up milk and bread") up to the next comma, semicolon or line, and a repeat
 * its weekdays ("every mon, wed and fri"), and an amount of time its "and"
 * ("an hour and a half ago").
 */
const SOFT_SPLIT = /\s*(?:\band\b|\bthen\b|&|\+)\s*/i;
const SOFT_SPLIT_START = /^\s*(?:\band\b|\bthen\b|&|\+)\s*/i;
const TODO_AFTER_SOFT = /\s*(?:\band\b|\bthen\b|&|\+)\s*(?=(?:t|task|todo|to-do|to do)\s*:|todo\b)/i;

const DAY_WORD = String.raw`(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:s|nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)s?\b`;
const DAY_LINK = String.raw`(?:\s*,\s*(?:(?:and|or)\s+|[&+]\s*)?|\s+(?:and|or)\s+|\s*[&+]\s*|\s+)`;
/** A repeat's weekday list: "every mon, wed and fri", "every other week on tue & thu". */
const REPEAT_DAYS = new RegExp(
  String.raw`\b(?:every|weekly)\b(?:\s+(?:other|second|\d+|weeks?|on))*\s+${DAY_WORD}(?:${DAY_LINK}${DAY_WORD})+`,
  "gi",
);
const SPAN_UNIT = String.raw`(?:hours?|hrs?|minutes?|mins?)`;
/**
 * An amount of time with "and" in it: "an hour and a half", "one and a half hours", "2 hours and 10 minutes",
 * "a hundred and twenty minutes".
 */
const SPAN_AND = new RegExp(
  String.raw`\b${SPAN_UNIT}\s+and\s+a\s+half\b|\b[\w.-]+\s+and\s+a\s+half\s+${SPAN_UNIT}\b|\b(?:hours?|hrs?)\s+and\s+(?:[\w-]+\s+){1,2}(?:minutes?|mins?)\b|\bhundred\s+and\s+(?:[\w-]+\s+){1,2}${SPAN_UNIT}\b`,
  "gi",
);
/** What the splitter would split a weekday list on, hidden while it splits (private-use characters). */
const LIST_MASKS: [string, string][] = [
  [",", "\uE000"],
  ["&", "\uE002"],
  ["+", "\uE003"],
];
/** "and" keeps its letters (and case), broken by a mark so the soft split misses it. */
const AND_MARK = "\uE001";
const maskList = (list: string) =>
  LIST_MASKS.reduce((text, [was, mask]) => text.replaceAll(was, mask), list).replace(
    /\b(a)(nd)\b/gi,
    `$1${AND_MARK}$2`,
  );
/**
 * An amount of time's "and" keeps its length, its "n" swapped for a mark, so
 * the places `segments` cuts at stay true; a repeat's grows by a mark, and
 * `segments` keeps such a line whole.
 */
const SPAN_N: [string, string][] = [
  ["n", "\uE004"],
  ["N", "\uE005"],
];
const maskSpan = (span: string) =>
  span.replace(
    /\b(a)(n)(d)\b/gi,
    (_, a: string, n: string, d: string) => `${a}${n === "n" ? "\uE004" : "\uE005"}${d}`,
  );
/**
 * A chunk with the "and" inside a dose's amount hidden ("gave one and a half tablets"), as an amount of
 * time's is: split there, its first part would be read as the whole of it.
 */
const maskAmounts = (chunk: string, medications: readonly QuickEntryMedication[]) => {
  if (!/\band\b|[&+]/i.test(chunk)) return chunk;
  const found = [...chunk.matchAll(/\S+/g)];
  const words = found.map((m) => ({ raw: m[0], w: readWord(m[0]) }));
  const amounts: { from: number; to: number }[] = amountsIn(words, medications);
  // "between 1 and 2 tablets": one amount, though none that can be told.
  const isName = (i: number) =>
    i >= 0 && i < words.length && medications.some((med) => matchMedication(med, words, [i]));
  for (const [i, { w }] of words.entries()) {
    // "gave tylenol one and a half crushed": one amount still, whatever comes after it.
    const lead = i > 0 && (isName(i - 1) || Object.hasOwn(DOSE_VERBS, words[i - 1]!.w));
    const said = words.slice(i, i + 4).map((word) => word.w);
    const length = /^(?:a|one) half$/.test(said.slice(2).join(" "))
      ? 4
      : /^(?:1\/2|½|half)$/.test(said[2] ?? "")
        ? 3
        : 0;
    // "metformin 2 and a half tablet of lisinopril": the half is the other one's.
    const next = i + length + (AMOUNT_UNITS.test(words[i + length]?.w ?? "") ? 1 : 0);
    const others = isName(i - 1) && isName(next + (words[next]?.w === "of" ? 1 : 0));
    if (lead && length && said[1] === "and" && isNumberish(words, i) && !others)
      amounts.push({ from: i, to: i + length });
    if (w !== "between" || words[i + 2]?.w !== "and") continue;
    const beside = i > 0 && medications.some((med) => matchMedication(med, words, [i - 1]));
    if (
      AMOUNT_UNITS.test(words[i + 4]?.w ?? "") ||
      isName(i + 4) ||
      ((beside || isNumberish(words, i + 4)) && isBetweenAmounts(words, i))
    )
      amounts.push({ from: i, to: i + 4 });
  }
  return amounts.reduce((text, { from, to }) => {
    const until = Math.min(to, found.length) - 1;
    const [start, end] = [found[from]!.index, found[until]!.index + found[until]![0].length];
    const amount = LIST_MASKS.reduce((t, [was, mask]) => t.replaceAll(was, mask), text.slice(start, end));
    return text.slice(0, start) + maskSpan(amount) + text.slice(end);
  }, chunk);
};
const unmask = (text: string) =>
  [...LIST_MASKS, ...SPAN_N]
    .reduce((t, [was, mask]) => t.replaceAll(mask, was), text)
    .replaceAll(AND_MARK, "");

/** One soft piece of a chunk: its text (unmasked, trimmed) and where it sits in the masked chunk. */
type Candidate = {
  text: string;
  start: number;
  end: number;
  /** A symptom said as a sentence of its own after another log (`sentenceSymptomAnchors`). */
  sentence?: boolean;
  /** A dose joined to the one before it by "with", "plus" or the like (`joinedDoses`). */
  joins?: boolean;
};

const COMMA = /(?<!\d),|,(?!\d)/g;
const SOFT_SPLIT_ALL = new RegExp(SOFT_SPLIT.source, "gi");

/**
 * `text` cut at `separator` (none: whole), where `cuts` agrees, each piece
 * trimmed, with where it starts (`at` is where `text` does).
 */
const piecesOf = (
  text: string,
  at: number,
  separator?: RegExp,
  cuts: (text: string, match: RegExpExecArray) => boolean = () => true,
) => {
  const pieces: { text: string; start: number }[] = [];
  const push = (from: number, to: number) => {
    const piece = text.slice(from, to);
    const lead = piece.length - piece.trimStart().length;
    pieces.push({ text: piece.trim(), start: at + from + lead });
  };
  let from = 0;
  for (const m of separator ? text.matchAll(separator) : []) {
    if (!cuts(text, m)) continue;
    push(from, m.index);
    from = m.index + m[0].length;
  }
  push(from, text.length);
  return pieces;
};

/**
 * A chunk's soft pieces (at commas, "and", "then", "&", "+"), with their
 * places in the masked chunk. From a todo's prefix on, only a comma ends it.
 */
const candidates = (chunk: string): Candidate[] =>
  piecesOf(chunk, 0, COMMA)
    .flatMap((piece) => {
      const todo = kindCue(piece.text)?.kind === "todo" ? 0 : piece.text.search(TODO_AFTER_SOFT);
      const head = todo < 0 ? piece.text : piece.text.slice(0, todo);
      const tail = todo < 0 ? "" : piece.text.slice(todo);
      const lead = SOFT_SPLIT_START.exec(tail)?.[0].length ?? 0;
      return [
        ...(head ? piecesOf(head, piece.start, SOFT_SPLIT_ALL) : []),
        ...(todo < 0 ? [] : piecesOf(tail.slice(lead), piece.start + todo + lead)),
      ];
    })
    .map((p) => ({ text: unmask(p.text).trim(), start: p.start, end: p.start + p.text.length }))
    .filter((p) => /[\p{L}\p{N}]/u.test(p.text));

/** Titles: a full stop after one never ends a sentence ("Dr. Lee"). */
const TITLES = new Set(["dr", "drs", "mr", "mrs", "ms", "mx", "prof", "st", "jr", "sr", "rev"]);
/** Short forms a full stop ends a sentence after only before a capital: "approx. 2", "2 tabs. with food", "Wed. morning". */
const SHORT_FORMS = new Set([
  ...["approx", "tabs", "caps"],
  ...["mon", "tue", "tues", "wed", "thu", "thur", "thurs", "fri", "sat", "sun"],
  ...["jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec"],
]);
const SENTENCE_END = /[.!?]+\s+/g;
/** Text before a list's item number: a 1 at the start or after a colon, or such a first item before it. */
const LIST_MARKER = /(?:^|:)\s*1(?:$|\.\s)/;

/**
 * Whether `end` (a `SENTENCE_END` match in `text`) ends a sentence: "!" or
 * "?" (or a run with one) or an ellipsis does, and a full stop, but not after
 * a title, an initial (or "a.m.", "p.m.") or a short form going
 * on in lower case, nor after a dose's unit and its number ("5 ml.", "5ml.")
 * going on into a known medication's name (`namesMedication`), in either
 * case. A decimal ("98.6") has no space after its point.
 */
const endsSentence = (
  text: string,
  end: RegExpExecArray,
  namesMedication: (rest: string) => boolean = () => false,
) => {
  if (end[0].trimEnd() !== ".") return true;
  const before = text.slice(0, end.index);
  const word = /[\p{L}\p{N}]*$/u.exec(before)![0];
  const lower = word.toLowerCase();
  // An initial stands alone or after another ("J. Lee", "a.m."); "h/a" is a word.
  const initial = /^\p{L}$/u.test(word) && /^[\s.(]?$/.test(text.charAt(end.index - 2));
  if (initial || TITLES.has(lower)) return false;
  // A list's number ("Need refills: 1. metformin 2. lisinopril") marks an item: a 1 at the start or
  // after a colon, or any after that first item ("pain: 6. gave tylenol" still ends at the 6).
  if (/^\d{1,2}$/.test(word) && LIST_MARKER.test(before)) return false;
  const rest = text.slice(end.index + end[0].length);
  const unit = /^(?:\d+(?:\.\d+)?|½)?([a-z]+)$/.exec(lower);
  const amount =
    !!unit && AMOUNT_UNITS.test(unit[1]!) && (unit[1] !== lower || /(?:\d|½)\s+[\p{L}]+$/u.test(before));
  if (amount && namesMedication(rest)) return false;
  return !SHORT_FORMS.has(lower) || /^\p{Lu}/u.test(rest);
};

type Chunk = { chunk: string; candidates: Candidate[] };
/** A sentence, a chunk of its own, and where it starts in its hard chunk. */
type Sentence = Chunk & { at: number };
const sentence = (chunk: string, at: number): Sentence => ({ chunk, candidates: candidates(chunk), at });

/** Cues that keep the rest of their hard chunk whole (lab results, the rest of the line: `chunksOf`). */
const WHOLE_CUES: ReadonlySet<ActionKind | undefined> = new Set(["note", "event", "labResults"] as const);
/**
 * A hard chunk's sentences. A `n:` or `e:` cue, opening a sentence or after
 * a comma or "and" in one, keeps the rest of the hard chunk whole.
 */
const sentencesOf = (chunk: string, namesMedication?: (rest: string) => boolean): Sentence[] => {
  const sentences: Sentence[] = [];
  const ends = (text: string, end: RegExpExecArray) => endsSentence(text, end, namesMedication);
  for (const piece of piecesOf(chunk, 0, SENTENCE_END, ends)) {
    const { start } = piece;
    // A question keeps its "?" (the words read it as asking: "metformin done? gave lisinopril").
    const text = chunk.charAt(start + piece.text.length) === "?" ? `${piece.text}?` : piece.text;
    if (!text) continue;
    const cue = kindCue(text)?.kind;
    if (WHOLE_CUES.has(cue)) return [...sentences, sentence(chunk.slice(start).trim(), start)];
    const said = sentence(text, start);
    // A cue after a comma or "and" keeps the rest of the hard chunk too.
    const cued = said.candidates.findIndex((c) => WHOLE_CUES.has(kindCue(c.text)?.kind));
    if (cued >= 0) {
      const rest = chunk.slice(start).trimEnd();
      const from = said.candidates[cued]!.start;
      const whole = { text: unmask(rest.slice(from)).trim(), start: from, end: rest.length };
      return [
        ...sentences,
        { chunk: rest, candidates: [...said.candidates.slice(0, cued), whole], at: start },
      ];
    }
    sentences.push(said);
  }
  return sentences;
};

/**
 * A line's hard chunks (cut at semicolons and new lines), masked, each with
 * its sentences, a `labs:` part and all after it a chunk of its own; `namesMedication` says whether words open with a known
 * medication's name.
 */
const chunksOf = (
  text: string,
  namesMedication: (rest: string) => boolean = () => false,
  medications: readonly QuickEntryMedication[] = [],
): { chunk: string; sentences: Sentence[] }[] => {
  const line = text.trim();
  if (!line) return [];
  const cue = kindCue(line)?.kind;
  if (WHOLE_CUES.has(cue) || keepsNewItemLine(line))
    return [
      {
        chunk: line,
        sentences: [{ chunk: line, candidates: [{ text: line, start: 0, end: line.length }], at: 0 }],
      },
    ];
  const labs = spansOf(line).find((span) => span.cue === "labResults");
  if (labs) {
    // Its own to the line's end, as when it opens the line: no mark in it splits it.
    const before = line.slice(0, labs.from).replace(/(?:[\s,;&+]|\b(?:and|then)\s)+$/i, "");
    return [before, line.slice(labs.from)].flatMap((part) => chunksOf(part, namesMedication, medications));
  }
  return piecesOf(line.replace(REPEAT_DAYS, maskList).replace(SPAN_AND, maskSpan), 0, /[;\n]/g).map(
    ({ text }) => {
      const chunk = maskAmounts(text, medications);
      return { chunk, sentences: sentencesOf(chunk, namesMedication) };
    },
  );
};

export const splitQuickEntry = (text: string): string[] =>
  chunksOf(text).flatMap((c) => c.sentences.flatMap((s) => s.candidates.map((p) => p.text)));

const best = (part: QuickEntryPart) => part.readings[0]!;

/** Vitals in neighbouring parts ("bp 130/85 and hr 72") are one sitting: one entry, as the form makes it. */
const mergeVitals = (parts: QuickEntryPart[]): QuickEntryPart[] => {
  const merged: QuickEntryPart[] = [];
  for (const part of parts) {
    const prev = merged.at(-1);
    const a = prev && best(prev);
    const b = best(part);
    const av = a?.actions[0];
    const bv = b.actions[0];
    if (
      prev &&
      a &&
      av?.type === "logVital" &&
      bv?.type === "logVital" &&
      av.occurredAt === bv.occurredAt &&
      !av.note &&
      !bv.note &&
      !bv.readings.some((r) => av.readings.some((x) => x.type === r.type))
    ) {
      const action = { ...av, readings: [...av.readings, ...bv.readings] };
      const text = `${prev.text}, ${part.text}`;
      const vital: QuickEntryReading = {
        ...a,
        actions: [action],
        confidence: Math.min(a.confidence, b.confidence),
        warnings: [...a.warnings, ...b.warnings],
      };
      const note: QuickEntryReading = {
        ...prev.readings.find((r) => r.kind === "note")!,
        actions: [{ type: "addNote", ...noteFields(text), occurredAt: av.occurredAt, providerIds: [] }],
      };
      merged[merged.length - 1] = { text, readings: [vital, note] };
      continue;
    }
    merged.push(part);
  }
  return merged;
};

/** The dose status a part's best reading logs: its dose's, "given" for a pass, else none. */
const doseStatusOf = (part: QuickEntryPart): DoseStatus | null => {
  const top = best(part).actions[0];
  return top?.type === "logDose" ? top.status : top?.type === "givePass" ? "given" : null;
};

/**
 * Whether the words say what became of a dose: a dose verb, a refusing word, a `d:` cue, or everyday wording
 * beside a known medication ("had her metformin").
 */
const saysDose = (text: string, context: QuickEntryContext) => {
  if (kindCue(text)?.kind === "dose") return true;
  const tokens = tokenize(text);
  if (tokens.some((t) => Object.hasOwn(DOSE_VERBS, t.w) || REFUSING.has(withoutApostrophe(t.w)))) return true;
  const time = findTime(tokens.map((t) => t.w));
  return !!saidWording(
    tokens,
    tokens.map((_, i) => i).filter((i) => !time?.used.has(i)),
    context,
  );
};

/** Words before a dose verb that make it a plan or an instruction, not a dose: "will give", "to hold". */
const FUTURE_WORDS = new Set(["will", "gonna", "shall"]);

/** Whether the dose at `verb` (its medication's words `names`) is a plan or an instruction, not said. */
const plannedDose = (tokens: readonly Token[], verb: number, names: readonly number[]) => {
  const before = [tokens[verb - 1]?.w ?? "", tokens[verb - 2]?.w ?? ""];
  if (before[0] === "to" || before.some((w) => FUTURE_WORDS.has(w) || /['’]ll$/.test(w))) return true;
  const after = Math.max(verb, ...names);
  return [1, 2].some((k) => tokens[after + k]?.w === "later");
};

/** Whether the dose at `verb` sits inside a clause: "after she took tylenol", "after metformin given". */
const inClause = (tokens: readonly Token[], verb: number, names: readonly number[]) => {
  for (let k = verb - 1; k >= 0; k--)
    if (PHRASE_ENDS.has(tokens[k]!.w)) return opensClause(tokens, verb, names, k);
  return false;
};

/** Verbs said after the medication they are about: "metformin given", "lasix refused". */
const SAID_AFTER = new Set([
  ...["given", "taken", "administered", "skipped", "missed", "held", "withheld", "omitted"],
  ...["refused", "declined", "rejected"],
]);
/** Words before a medication that say whose dose it is: "her dose of", "the". */
const OWNER_LEADS = new Set(["the", "her", "his", "their", "my", "dose", "doses"]);
/** Words of an amount before a medication, besides numbers and units: "half a", "one tablet of". */
const AMOUNT_LEADS = new Set(["a", "an", "of", "half"]);
/** Words joining medications into one list: "metformin or lisinopril", "metformin & lisinopril". */
const LIST_WORDS = new Set(["and", "or", "nor", "&", "+"]);
/** Helpers between a medication and its verb: "metformin was given", "lactulose has been administered". */
const PASSIVE_HELPERS = new Set(["was", "were", "is", "has", "had", "been", "got"]);

/** Words linking a symptom to the dose said after it, which keep them one: "sore back so she had tylenol". */
const SYMPTOM_LINKS = new Set([
  ...["so", "because", "cause", "cuz", "since", "and", "then", "but", "after", "before", "when", "while"],
  ...["as", "with", "for", "from", "until", "till"],
]);

/**
 * Where each dose said in `tokens` begins: at its verb (or refusing word)
 * followed by a known medication, or at the medication before a verb said
 * after it ("given", "held", "refused"), past "was" or "has been"; a negation
 * within three words before the verb moves it there ("didn't take", "no
 * metoprolol given"). After another medication's name, "had" or "got"
 * before a medication opens its dose too, at who had it ("she's had her
 * metformin"). Not in a clause, nor planned.
 */
const doseAnchors = (tokens: readonly Token[], context: QuickEntryContext) => {
  const all = tokens.map((_, i) => i);
  const candidates = all.filter((i) => !isNegating(tokens[i]!.w) && !Object.hasOwn(DOSE_VERBS, tokens[i]!.w));
  const medWords = new Set([
    ...matchMedications(context, tokens, candidates).flatMap((m) => m.used),
    // "given tylenol and lisinopril": a brand word names its medication even beside another's
    // exact name, which outscores it on the line as a whole.
    ...candidates.filter((i) =>
      context.medications.some((m) => (matchMedication(m, tokens, [i])?.score ?? 0) >= 0.8),
    ),
  ]);
  const isName = (i: number) => medWords.has(i) && !DOSE_FILLER.has(tokens[i]!.w);
  /** Whether the words at `a` and `b` are of one medication's name ("vitamin d3"), not each a name of its own. */
  const oneMedication = (a: number, b: number) =>
    context.medications.some((m) => matchMedication(m, tokens, [a]) && matchMedication(m, tokens, [b]));
  const namesAlone = (k: number) => context.medications.some((m) => matchMedication(m, tokens, [k]));
  const cuts: number[] = [];
  const add = (verb: number, name: number, start: number) => {
    if (plannedDose(tokens, verb, [name]) || inClause(tokens, verb, [name])) return;
    const found = negationBefore(tokens, all, verb, medWords);
    const negation =
      found !== undefined && (negatesOther(found, name, verb) || verbBetween(found, verb))
        ? undefined
        : found;
    cuts.push(
      negation === undefined ? start : Math.min(start, negationWords(tokens, all, negation, verb)[0]!),
    );
  };
  /**
   * Whether the negation at `negation` is about another medication named
   * before this dose's `name` (past an amount), not the dose's `verb`: "no
   * tylenol 2 tabs gave metformin", "no tylenol but metformin was given". A
   * list before a verb said after it shares it: "no metformin or lisinopril
   * given" is neither.
   */
  const negatesOther = (negation: number, name: number, verb: number) => {
    let next = negation + 1;
    while (next < name && (amountWord(next) || ownerWord(next))) next++;
    if (next >= name || !isName(next)) return false;
    // "no vitamin d3 gummy chew given": words of the dose's own name.
    if (oneMedication(next, name)) return false;
    return name > verb || !tokens.slice(next, name).some((t) => LIST_WORDS.has(t.w));
  };
  /**
   * Whether a dose verb of another dose sits between the negation at
   * `negation` and this dose's `verb`, so the negation is that dose's: "no
   * pain tylenol given skipped lisinopril".
   */
  const verbBetween = (negation: number, verb: number) =>
    tokens
      .slice(negation + 1, verb)
      .some((t) => Object.hasOwn(DOSE_VERBS, t.w) || REFUSING.has(withoutApostrophe(t.w)));
  /** The first word of the name the said-after verb at `i` follows, past its helpers: "metformin was given". */
  const nameBefore = (i: number) => {
    let name = i - 1;
    if (isNegating(tokens[name]?.w ?? "")) name--;
    else while (name > i - 3 && PASSIVE_HELPERS.has(tokens[name]?.w ?? "")) name--;
    if (!isName(name)) return undefined;
    // "had her lactulose Metformin was given": a word naming another medication alone isn't this name's.
    while (isName(name - 1) && (oneMedication(name - 1, name) || !namesAlone(name - 1) || !namesAlone(name)))
      name--;
    return name;
  };
  const word = (k: number) => tokens[k]?.w ?? "";
  /** A scale's top, no amount: the 10 of "eight out of 10". */
  const scaleTop = (k: number) => word(k - 1) === "out" || (word(k - 1) === "of" && word(k - 2) === "out");
  const amountWord = (k: number) =>
    AMOUNT_LEADS.has(word(k)) ||
    AMOUNT_UNITS.test(word(k)) ||
    ((/^\d/.test(word(k)) || countValue(word(k)) !== null) && !scaleTop(k));
  const ownerWord = (k: number) =>
    OWNER_LEADS.has(word(k)) || (word(k) === "of" && /^doses?$/.test(word(k - 1)));
  /**
   * Where the dose whose name starts at `name` begins: the words that say
   * whose it is ("her dose of donepezil"), a time said as its owner ("last
   * night's donepezil") and, when they open the line, its amount ("one tablet
   * of donepezil"); a count with words before it may be theirs ("just the
   * half Donepezil given").
   */
  const leadOf = (name: number) => {
    let start = name;
    while (start > 0 && (amountWord(start - 1) || ownerWord(start - 1))) start--;
    if (start === 0) return 0;
    start = name;
    while (start > 0 && ownerWord(start - 1)) start--;
    const owner = start - 1;
    if (!/['’]s$/.test(word(owner))) return start;
    const words = tokens.slice(0, owner + 1).map((t) => t.w.replace(/['’]s$/, ""));
    for (let k = Math.max(0, owner - 3); k <= owner; k++) {
      const time = findTime(words.slice(k));
      if (time && time.used.size === owner + 1 - k) return k;
    }
    return start;
  };
  /** The name a verb at `i` reads forward to, past small words, an amount or another verb: "didn't take her metformin", "gave 2 tylenol". */
  const nameAfter = (i: number) => {
    for (let j = i + 1; j < tokens.length && j <= i + 4; j++) {
      if (isName(j)) return j;
      const next = tokens[j]!.w;
      if (!DOSE_FILLER.has(next) && !/^\d/.test(next) && !Object.hasOwn(DOSE_VERBS, next)) return undefined;
    }
    return undefined;
  };
  /** The first name after `i` past small words, amounts and words saying which dose: "her second dose of metformin". */
  const nameWithin = (i: number, small: (k: number) => boolean) => {
    let k = i + 1;
    while (k < tokens.length && !isName(k) && small(k)) k++;
    return isName(k) ? k : undefined;
  };
  /** Where a dose told as another than the one before begins: "refused metformin but took her second dose of it". */
  const anotherDose = (i: number) => {
    const name = nameWithin(i, (k) => DOSE_FILLER.has(word(k)) || ownerWord(k) || ANOTHER_DOSE.test(word(k)));
    if (name === undefined || !tokens.slice(i + 1, name).some((t) => ANOTHER_DOSE.test(t.w)))
      return undefined;
    if (!all.some((k) => k < i && isName(k)) || inClause(tokens, i, [name])) return undefined;
    owned.add(name);
    return i;
  };
  /**
   * Where a medication named after "took it" begins, a dose of its own: "she declined metformin but took it
   * later tylenol 2 tabs".
   */
  const doseAfterTurn = (i: number) => {
    if (!STANDS_FOR.has(word(i + 1))) return undefined;
    const before = all.filter((k) => k < i && isName(k)).at(-1);
    const said = findTime(tokens.slice(i + 2).map((t) => t.w))?.used;
    const name = nameWithin(
      i + 1,
      (k) => GIVEN_BETWEEN.has(word(k)) || amountWord(k) || !!said?.has(k - i - 2),
    );
    if (before === undefined || name === undefined || oneMedication(before, name)) return undefined;
    let start = name;
    while (start > i + 2 && amountWord(start - 1) && !said?.has(start - 3 - i)) start--;
    return start;
  };
  /** Names a verb before them already took, or a word saying a dose went down: "gave metformin", "had metformin". */
  const owned = new Set<number>();
  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i]!.w;
    // "I've got" holds, not gives: "that's what I've got Metformin was given".
    if (GIVEN_WORDS.has(w) && !(w === "got" && /^(have|has)$|['’]ve$/.test(word(i - 1)))) {
      // Only past whose it is or an amount: "had her metformin", not "got it the metformin".
      let name = i + 1;
      while (name <= i + 4 && !isName(name) && (ownerWord(name) || amountWord(name))) name++;
      if (isName(name)) {
        owned.add(name);
        // After another medication's name the words open a dose of their own, with who had it: "gave
        // her Tylenol she's had two tabs of atorvastatin"; not after its own ("Lasix for swelling mom
        // had half a tablet of furosemide").
        let start = i;
        while (start > i - 3 && COMPLETION_SUBJECTS.has(withoutApostrophe(word(start - 1)))) start--;
        // So they do after a symptom said with no link to them: "constipated she's had two tabs of
        // atorvastatin", not "sore back so she had her tylenol".
        const afterSymptom =
          start > 0 && !SYMPTOM_LINKS.has(word(start - 1)) && hasSymptomWord(tokens, all.slice(0, start));
        if (afterSymptom || all.slice(0, start).some((k) => isName(k) && !oneMedication(k, name)))
          add(i, name, start);
      }
    }
    const forward =
      Object.hasOwn(DOSE_VERBS, w) || REFUSING.has(withoutApostrophe(w)) ? nameAfter(i) : undefined;
    if (SAID_AFTER.has(w)) {
      // "metformin given", "metformin not given", "lactulose has been administered", "lasix held":
      // the cut falls before the name, all its words, and the verb looks no further. A name its
      // own verb took before it is a finished dose: the verb may open the next ("gave metformin
      // refused lisinopril"), else it stays in that dose's words.
      const name = nameBefore(i);
      if (name !== undefined && !owned.has(name)) {
        add(i, name, leadOf(name));
        continue;
      }
    }
    if (forward !== undefined) {
      owned.add(forward);
      add(i, forward, i);
    } else if (
      GIVEN_PAST.has(w) &&
      // Not "but she never took her second dose", "she might have taken …", "she will be given …".
      !tokens
        .slice(Math.max(0, i - 3), i)
        .some(
          (t) => isNegating(t.w) || UNSURE_GIVING.has(withoutApostrophe(t.w)) || /^(?:will|be)$/.test(t.w),
        )
    ) {
      const start = anotherDose(i) ?? doseAfterTurn(i);
      if (start !== undefined) cuts.push(start);
    }
  }
  return cuts;
};

/**
 * The end (exclusive) of a Med time phrase starting at token `i`: a pass's
 * name, word for word (the longest), then the generic medicine words and
 * "time" after a Med time lead ("evening meds", "evening med time", "meds",
 * "all"); none without passes, or when no word matched.
 */
const medTimeAt = (tokens: readonly Token[], i: number, context: QuickEntryContext) => {
  const passes = context.passes ?? [];
  if (!passes.length) return undefined;
  const word = (k: number) => tokens[k]?.w ?? "";
  let end = i;
  for (const pass of passes) {
    const words = wordsOf(pass.name);
    if (words.length && words.every((w, k) => wordsOf(word(i + k))[0] === w))
      end = Math.max(end, i + words.length);
  }
  while (
    GENERIC_MEDS.has(word(end)) ||
    (end > i && MED_TIME_WORDS.has(word(end)) && MED_TIME_LEADS.has(word(end - 1)))
  )
    end++;
  return end > i ? end : undefined;
};

/**
 * Where each Med time said given begins, only right after a vital or a dose
 * read whole: at a giving verb (not "given" or "taken") followed, past small
 * words, by a Med time phrase ("bp 130/85 gave evening meds", "hr 72 gave
 * meds"), or before a phrase with a pass's name or "med time" followed by
 * "given" or "taken" ("bp 130/85 evening meds given"). The words from the
 * nearest earlier anchor in `others` (a vital's or dose's) to the cut must
 * read as that vital or dose with no word left for its note and no time
 * (which may be the Med time's), so a qualifier, plan or negation before the
 * phrase ("only half of", "will have", "no")
 * makes no cut; nor does a negation, clause or plan at the verb.
 */
const medTimeAnchors = (tokens: readonly Token[], context: QuickEntryContext, others: readonly number[]) => {
  const all = tokens.map((_, i) => i);
  const cuts: number[] = [];
  const readsWhole = (from: number, to: number) => {
    const piece = tokens.slice(from, to);
    // A time there ("bp 130/85 yesterday evening meds given") may be the Med time's too: no cut.
    if (findTime(piece.map((t) => t.w))) return false;
    const text = piece.map((t) => t.raw).join(" ");
    const action = best(parsePart(text, context, null).part).actions[0];
    return (action?.type === "logVital" || action?.type === "logDose") && !action.note;
  };
  const add = (verb: number, from: number, end: number) => {
    const start = Math.min(verb, from);
    const names = all.slice(from, end);
    const before = Math.max(-1, ...others.filter((a) => a < start));
    if (before < 0 || !readsWhole(before, start)) return;
    if (plannedDose(tokens, verb, names) || inClause(tokens, verb, names)) return;
    if (negationBefore(tokens, all, verb, new Set(names)) !== undefined) return;
    cuts.push(start);
  };
  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i]!.w;
    if (w === "given" || w === "taken") {
      // The earliest start whose phrase ends right at the verb: "evening meds given" from "evening".
      const from = all.slice(0, i).find((k) => medTimeAt(tokens, k, context) === i);
      // Generic words alone ("pills given", "meds given") may be a medication's amount or its doses.
      if (from !== undefined && all.slice(from, i).some((k) => !GENERIC_MEDS.has(tokens[k]!.w)))
        add(i, from, i);
    } else if (Object.hasOwn(DOSE_VERBS, w) && DOSE_VERBS[w] === "given") {
      let j = i + 1;
      while (j < tokens.length && FILLER.has(tokens[j]!.w)) j++;
      const end = medTimeAt(tokens, j, context);
      if (end !== undefined) add(i, j, end);
    }
  }
  return cuts;
};

/** Whether the number at `i` is a scale's end, never a severity: "the whole 0 to 10 thing", "from one to ten". */
const inScale = (tokens: readonly Token[], i: number) => {
  const word = (k: number) => tokens[k]?.w ?? "";
  const bottom = (k: number) => ["0", "1", "zero", "one"].includes(word(k));
  const top = (k: number) => ["10", "ten"].includes(word(k));
  return (
    (bottom(i) && word(i + 1) === "to" && top(i + 2)) || (top(i) && word(i - 1) === "to" && bottom(i - 2))
  );
};

/**
 * The end (exclusive) of a severity starting at token `i`: a number up to the
 * scale's top, "N/10" or "N out of 10" (or "out 10", "of 10"); none before a
 * unit or count word ("2 tablets", "3 days").
 */
const severityAt = (tokens: readonly Token[], i: number) => {
  const m = /^(\d{1,2})(?:\/10)?$/.exec(tokens[i]?.w ?? "");
  if (!m || Number(m[1]) > TIMELINE_LIMITS.severityMax || inScale(tokens, i)) return undefined;
  if (NOT_SEVERITY_AFTER.test(tokens[i + 1]?.w ?? "")) return undefined;
  const word = (k: number) => tokens[i + k]?.w;
  if (word(1) === "out" && word(2) === "of" && word(3) === "10") return i + 4;
  return (word(1) === "out" || word(1) === "of") && word(2) === "10" ? i + 3 : i + 1;
};

/**
 * Words that lead into a rating and name nothing, compared with the apostrophe
 * removed: "I would say 6/10", "it's a 7", "call it a 4", "she's about a 5".
 */
const RATING_LEADS = new Set([
  ...["i", "id", "would", "say", "says", "said", "call", "rate", "rated", "it", "its", "that", "thats"],
  ...["she", "shes", "he", "hes", "is", "was", "a", "an"],
  ...["about", "around", "maybe", "like", "roughly", "approx", "approximately", "probably"],
]);
const isRatingLead = (w: string) => RATING_LEADS.has(withoutApostrophe(w));

/**
 * The severity words that are only a rating say ("3 out of 10", "8 out 10",
 * "I would say 6/10", "it's a 7"), else none; a number with no scale or lead
 * word ("5") is one only at the end of the line (`atEnd`).
 */
const ratingOf = (tokens: readonly Token[], atEnd: boolean) => {
  let i = 0;
  while (i < tokens.length && isRatingLead(tokens[i]!.w)) i++;
  const end = severityAt(tokens, i);
  if (end !== tokens.length || !(atEnd || i > 0 || end > i + 1 || tokens[i]!.w.includes("/")))
    return undefined;
  return Number(/^\d+/.exec(tokens[i]!.w)![0]);
};

/** Words between a symptom's name and its severity: "pain level 6", "pain is 6". */
const SEVERITY_LINKS = new Set(["level", "of", "is", "at"]);

/** Words that make what follows a dose's or vital's reason: "gave tylenol for pain 6". */
const REASON_WORDS = new Set(["for", "because"]);

/**
 * Where each rated symptom begins, only after another log's anchor in
 * `others` (a vital's, dose's or Med time's), so a line holding one symptom
 * is never cut: at a severity whose words before (past a link word) end a
 * name in the group's symptom catalog (the whole name, longest first; the cut
 * at its first word), else are a word a symptom stem or scale word starts
 * (the cut at that word). Any other word ("ate 2 eggs") makes no cut, nor
 * does a number the clock takes ("pain at 4 am", "pain 4 pm"). The words from
 * the nearest earlier anchor to the cut must read as that vital, dose, Med
 * time said given (its phrase alone) or rated symptom with no word left for
 * its note and no time, and hold no reason word ("for", "because", "due to"),
 * negation or plan; nor may the symptom's own words take it back ("pain 6
 * resolved").
 */
const symptomAnchors = (tokens: readonly Token[], context: QuickEntryContext, others: readonly number[]) => {
  if (!others.length) return [];
  const first = Math.min(...others);
  const word = (k: number) => tokens[k]?.w ?? "";
  const names = (context.symptoms ?? [])
    .map((s) => wordsOf(s.name))
    .filter((w) => w.length > 0)
    .sort((a, b) => b.length - a.length);
  const nameStart = (last: number) => {
    for (const words of names) {
      const from = last - words.length + 1;
      if (from >= 0 && words.every((w, k) => wordsOf(word(from + k))[0] === w)) return from;
    }
    // A stem of several words, all of them: "short of breath", the cut at "short".
    for (const stem of SYMPTOM_STEMS) {
      const words = stem.split(" ");
      const from = last - words.length + 1;
      if (words.length > 1 && from >= 0 && words.every((w, k) => word(from + k) === w)) return from;
    }
    const w = word(last);
    return SCALE_WORDS.has(w) || SYMPTOM_STEMS.some((stem) => !stem.includes(" ") && w.startsWith(stem))
      ? last
      : undefined;
  };
  /** A Med time said given, its phrase and nothing more: "gave evening meds", "evening meds given". */
  const passWhole = (from: number, to: number) => {
    if (Object.hasOwn(DOSE_VERBS, word(from)) && DOSE_VERBS[word(from)] === "given") {
      let j = from + 1;
      while (j < to && FILLER.has(word(j))) j++;
      return medTimeAt(tokens, j, context) === to;
    }
    return (
      (word(to - 1) === "given" || word(to - 1) === "taken") && medTimeAt(tokens, from, context) === to - 1
    );
  };
  const readsWhole = (from: number, to: number) => {
    const piece = tokens.slice(from, to);
    if (findTime(piece.map((t) => t.w))) return false;
    const action = best(parsePart(piece.map((t) => t.raw).join(" "), context, null).part).actions[0];
    if (action?.type === "logSymptom") return action.severity !== null && !action.note;
    if (action?.type === "givePass") return passWhole(from, to);
    return (action?.type === "logVital" || action?.type === "logDose") && !action.note;
  };
  const cuts: number[] = [];
  for (let i = first + 1; i < tokens.length; i++) {
    const end = severityAt(tokens, i);
    if (end === undefined) continue;
    let last = i - 1;
    while (last > first && SEVERITY_LINKS.has(word(last))) last--;
    // The clock's number, not a severity: "pain at 4 am", "pain 4 pm".
    if (findTime(tokens.slice(last + 1).map((t) => t.w))?.used.has(i - last - 1)) continue;
    const start = last > first ? nameStart(last) : undefined;
    if (start === undefined || start <= first) continue;
    const before = Math.max(...others.filter((a) => a < start), ...cuts);
    const between = tokens.slice(before, start).map((t) => t.w);
    const reason = between.some(
      (w, k) => REASON_WORDS.has(w) || (w === "due" && between[k + 1] === "to") || isNegating(w),
    );
    if (reason || between.some((w) => FUTURE_WORDS.has(w) || PHRASE_ENDS.has(w))) continue;
    if (!readsWhole(before, start)) continue;
    // Its own words may take it back: "pain 6 resolved".
    if (takenBack(tokens, end, Math.min(tokens.length, ...others.filter((a) => a > start)))) continue;
    cuts.push(start);
    i = end - 1;
  }
  return cuts;
};

/** Words a sentence of its own opens with that no symptom does: "I". */
const NO_SENTENCE_START = new Set(["i"]);

/** Words saying a symptom was absent, kept with the log before it: "took metformin without Nausea". */
const ABSENT_WORDS = new Set(["without", "minus", "sans", "free", "deny", "denies", "denied", "denying"]);
/** Words after a symptom saying it wasn't had: "Nausea none", "Nausea resolved". */
const DENYING_AFTER = new Set([
  ...["none", "denied", "denies", "absent", "gone", "resolved", "subsided", "cleared"],
]);
/** Words that, after a negation, say a symptom wasn't had: "did not occur", "not present". */
const NOT_HAD = new Set([
  ...[
    "occur",
    "occurred",
    "occurring",
    "happen",
    "happened",
    "present",
    "there",
    "noted",
    "seen",
    "observed",
  ],
  ...["return", "returned", "recur", "recurred"],
]);

/**
 * Whether a symptom's own words, from `from` to `to`, take it back: "Nausea
 * did not occur", "Nausea no longer", "Nausea resolved"; not a negation of
 * something else ("Nausea could not eat"), nor its passing negated within two
 * words before ("pain 6 not resolved", "still not cleared", "not yet gone").
 */
const takenBack = (tokens: readonly Token[], from: number, to: number) => {
  const word = (k: number) => (k < to && k >= from ? (tokens[k]?.w ?? "") : "");
  const notPassed = (n: number) =>
    PASSED.has(word(n)) && [1, 2].some((d) => word(n - d) !== "no" && isNegating(word(n - d)));
  for (let n = from; n < to; n++) {
    const w = word(n);
    if (notPassed(n)) continue;
    if (DENYING_AFTER.has(w) || (w === "no" && word(n + 1) === "longer")) return true;
    if (isNegating(w) && [1, 2].some((d) => NOT_HAD.has(word(n + d)))) return true;
  }
  return false;
};

/** Words saying a symptom is guarded against, not had: "to prevent Nausea", "against Nausea", "in case of Nausea". */
const PREVENTING_WORDS = new Set(["prevent", "preventing", "avoid", "avoiding", "against", "stop", "case"]);

/**
 * Where each symptom said as a sentence of its own begins, after a log said
 * whole with nothing between them, as dictation writes it ("I just gave Mom
 * her Tylenol Vomited at 6:45 a.m.", "She had a headache this morning Nausea
 * with sweating"): at a capitalised word that opens a symptom (a symptom
 * word, an incident or a catalog name), not after a small or linking word
 * ("for Headache", "no Pain", "without Nausea", "denies Nausea"), nor within
 * three words of a word saying it was absent or guarded against ("without any
 * Nausea", "to prevent Nausea"), nor where its own words take it back ("Nausea
 * did not occur", "Nausea resolved"). The words
 * from the nearest earlier anchor in `others` (else the line's start) to it
 * must read as a dose, vital, Med time or symptom, and the words from it to
 * the next anchor as a symptom. Capitalised words just before it the log's
 * reading leaves in a note ("gave metformin Chest Pain") open the symptom:
 * the cut moves to the first of them, or there's none. A lower-case word is
 * no sentence's start: typed run-ons stay as they read.
 */
const sentenceSymptomAnchors = (
  tokens: readonly Token[],
  context: QuickEntryContext,
  others: readonly number[],
) => {
  const word = (k: number) => tokens[k]?.w ?? "";
  const incidents = new Set(
    findVocabulary(tokens.map((t) => vocabularyWord(t.w)))
      .filter((m) => m.entry.role === "symptomIncident")
      .map((m) => m.used[0]!),
  );
  const catalog = (context.symptoms ?? []).map((s) => wordsOf(s.name)).filter((w) => w.length > 0);
  const opensSymptom = (k: number) =>
    incidents.has(k) ||
    hasSymptomWord(tokens, [k]) ||
    SYMPTOM_STEMS.some((stem) => stem.includes(" ") && stem.split(" ").every((w, n) => word(k + n) === w)) ||
    catalog.some((words) => words.every((w, n) => wordsOf(word(k + n))[0] === w));
  const capitalised = (k: number) => /^\p{Lu}\p{Ll}/u.test(tokens[k]!.raw.replace(/^[("'“‘[]+/, ""));
  const linking = (w: string) =>
    FILLER.has(w) ||
    LEADING_SYMPTOM_FILLER.has(w) ||
    REASON_WORDS.has(w) ||
    PHRASE_ENDS.has(w) ||
    isNegating(w) ||
    ABSENT_WORDS.has(w) ||
    w === "due";
  const reads = (from: number, to: number) =>
    best(
      parsePart(
        rawOf(
          tokens,
          tokens.slice(from, to).map((_, n) => from + n),
        ),
        context,
        null,
      ).part,
    ).actions[0];
  const LOGS = new Set(["logDose", "logVital", "givePass", "logSymptom"]);
  /** Whether a cut at `at` parts a whole log from a symptom; `bare` asks the log for no note. */
  /** A word saying the symptom was absent or guarded against: "without any Nausea", "with no more Nausea". */
  const guards = (w: string) =>
    isNegating(w) || ABSENT_WORDS.has(w) || PREVENTING_WORDS.has(w) || REASON_WORDS.has(w);
  const parts = (before: number, at: number, next: number, bare: boolean) => {
    if (linking(word(at - 1))) return false;
    const head = reads(before, at);
    if (!head || !LOGS.has(head.type) || (bare && "note" in head && head.note)) return false;
    if (takenBack(tokens, at + 1, next)) return false;
    return reads(at, next)?.type === "logSymptom";
  };
  const cuts: number[] = [];
  for (let k = 1; k < tokens.length; k++) {
    if (NO_SENTENCE_START.has(word(k)) || !capitalised(k) || !opensSymptom(k)) continue;
    const before = Math.max(0, ...others.filter((a) => a < k), ...cuts);
    const next = Math.min(tokens.length, ...others.filter((a) => a > k));
    // The capitalised words just before: the log's own ("her Tylenol"), else the symptom's ("Chest Pain").
    let first = k;
    while (first - 1 > before && capitalised(first - 1) && !NO_SENTENCE_START.has(word(first - 1))) first--;
    if (tokens.slice(Math.max(before, first - 3), k).some((t) => guards(t.w))) continue;
    const at = first === k || parts(before, k, next, true) ? k : first;
    // Words the symptom takes in say nothing of their own: "Chest" of "Chest Pain", not a medication.
    if (tokens.slice(at, k).some((_, n) => reads(at + n, at + n + 1)?.type !== "addNote")) continue;
    if (!parts(before, at, next, at < k)) continue;
    cuts.push(at);
  }
  return cuts;
};

/** Where each vital with a value begins, but one right after another vital or a reason word ("for fever 101"). */
const vitalAnchors = (tokens: readonly Token[], context: QuickEntryContext) => {
  const labelled = findVitals(tokens, new Set(), context.units);
  const found = labelled.found.filter((v) => v.used.some((i) => /\d/.test(tokens[i]!.w)));
  const inVital = new Set([...labelled.used, ...findImplied(tokens, labelled.used, context.units).used]);
  return found
    .map((v) => Math.min(...v.used))
    .filter((start) => !inVital.has(start - 1) && tokens[start - 1]?.w !== "for");
};

/**
 * Where each food or drink said after another log begins ("drank 8 oz water ate half lunch",
 * "gave metformin ate half lunch"): at a nutrition verb whose words up to the next such verb read
 * as a food or drink, and whose words since the last cut read whole as a log.
 */
const nutritionAnchors = (
  tokens: readonly Token[],
  context: QuickEntryContext,
  others: readonly number[],
) => {
  const NUTRITION_LOGS = new Set(["logDose", "logVital", "givePass", "logNutrition"]);
  const reads = (from: number, to: number) =>
    best(
      parsePart(
        rawOf(
          tokens,
          tokens.slice(from, to).map((_, n) => from + n),
        ),
        context,
        null,
      ).part,
    ).actions[0];
  const verbs = tokens
    .map((t, k) => k)
    .filter((k) => {
      const w = tokens[k]!.w;
      return k > 0 && (FOOD_VERBS.has(w) || DRINK_VERBS.has(w) || HAD_VERBS.has(w));
    });
  const cuts: number[] = [];
  for (const k of verbs) {
    const before = Math.max(0, ...others.filter((a) => a < k), ...cuts);
    const next = Math.min(tokens.length, ...others.filter((a) => a > k), ...verbs.filter((v) => v > k));
    if (reads(k, next)?.type !== "logNutrition") continue;
    const head = reads(before, k);
    if (!head || !NUTRITION_LOGS.has(head.type) || ("note" in head && head.note)) continue;
    cuts.push(k);
  }
  return cuts;
};

/**
 * Whether the words lead into what follows rather than being a log or note of
 * their own: only a time and small words ("this morning", "on 3/8"), or a
 * phrase opened by a clause word ("after lunch").
 */
const leadsIn = (tokens: readonly Token[]) => {
  const words = tokens.map((t) => t.w);
  if (PHRASE_ENDS.has(words[0] ?? "")) return true;
  const time = findTime(words);
  return words.every((w, i) => time?.used.has(i) || FILLER.has(w));
};

/** A token's place in its text: a running search, allowing the spaces `tokenize` closed ("130 / 85"). */
const tokenStarts = (text: string, tokens: readonly Token[]) => {
  const starts: number[] = [];
  let at = 0;
  for (const t of tokens) {
    const pattern = new RegExp(
      escapeRegExp(t.raw)
        .replace(/\s+/g, String.raw`\s+`)
        .replaceAll("/", String.raw`\s*/\s*`)
        .replaceAll("°", String.raw`\s*°`),
      "g",
    );
    pattern.lastIndex = at;
    const m = pattern.exec(text);
    if (!m) return null;
    starts.push(m.index);
    at = m.index + m[0].length;
  }
  return starts;
};

/** Words saying a dose is still to come: "lisinopril due at 8pm". */
const NOT_YET = /^(?:due|yet|still|next|tomorrow|tonight|scheduled|needs)$/;
/** Words that join two medications given as "and" does: "tylenol plus lisinopril", "tylenol con lisinopril". */
const DOSE_JOINS = new Set(["plus", "with", "y", "con", "mas", "más"]);
/**
 * Where a medication joined to a dose told before it by "plus", "with" or the like begins (`to`), and its joining
 * words (`from`): only an amount or a time stands between the two ("gave tylenol 1 tablet at 8 plus 2 lisinopril"),
 * they are two medications ("Tylenol with codeine" may be one), and the first reads as a dose on its own.
 */
const joinedDoses = (
  tokens: readonly Token[],
  context: QuickEntryContext,
  anchors: readonly number[],
  led: boolean,
) => {
  const found: { from: number; to: number }[] = [];
  const word = (k: number) => tokens[k]?.w ?? "";
  if (!tokens.some((t) => DOSE_JOINS.has(t.w)) || asksQuestion(tokens)) return found;
  const named = (k: number) =>
    k < 0 ||
    k >= tokens.length ||
    EVERYDAY_NAMES.has(word(k)) ||
    OTHER_THINGS.has(word(k)) ||
    hasSymptomWord(tokens, [k])
      ? []
      : context.medications.filter((m) => (matchMedication(m, tokens, [k])?.score ?? 0) >= 0.8);
  const time = findTime(tokens.map((t) => t.w))?.used;
  const small = (k: number) => k < tokens.length && isPlainDoseWord(tokens, k);
  for (let j = 1; j < tokens.length; j++) {
    if (!DOSE_JOINS.has(word(j))) continue;
    const from = /^(?:along|together)$/.test(word(j - 1)) ? j - 1 : j;
    const rest = (k: number) => small(k) || !!time?.has(k) || FILLER.has(word(k)) || word(k) === "crushed";
    let left = from - 1;
    while (left > 0 && !named(left).length && rest(left)) left--;
    // "tylenol for pain with lisinopril", "metformin after lunch with lisinopril": why, when or how, in a few words.
    if (!named(left).length) {
      const lead = [1, 2, 3].map((d) => left + 1 - d).find((k) => /^(?:for|after|before|in)$/.test(word(k)));
      const between = lead === undefined ? [] : tokens.slice(lead + 1, left + 1).map((t) => t.w);
      const plain = (w: string) =>
        /^\p{L}+$/u.test(w) && !isNegating(w) && !CLAUSE_SUBJECTS.has(w) && !Object.hasOwn(DOSE_VERBS, w);
      if (lead !== undefined && between.length && between.every(plain)) left = lead - 1;
      while (left > 0 && !named(left).length && rest(left)) left--;
    }
    let right = j + 1;
    while (!named(right).length && small(right)) right++;
    const [first, second] = [named(left), named(right)];
    if (!first.length || !second.length || first.some((m) => second.includes(m))) continue;
    // "held lasix with metformin still going": only the first was held, where more is told of the second.
    const verb = tokens.slice(0, left).reduce((last, t) => (Object.hasOwn(DOSE_VERBS, t.w) ? t.w : last), "");
    let after = right + 1;
    while (after < tokens.length && (named(after).length || small(after) || time?.has(after))) after++;
    const ends =
      after === tokens.length ||
      DOSE_JOINS.has(word(after)) ||
      /^(?:and|because)$/.test(word(after)) ||
      (word(after) === "due" && word(after + 1) === "to");
    // "gave metformin with lisinopril not yet", "… lisinopril due at 8pm": only a few words may follow the second,
    // and none that say it wasn't given.
    if (tokens.slice(right + 1).some((t, k, all) => NOT_YET.test(t.w) && all[k + 1]?.w !== "to")) continue;
    const follows =
      /^(?:for|after|before|with|this|today|then|crushed|together|in|by|per|since)$/.test(word(after)) &&
      !tokens.slice(after).some((t) => isNegating(t.w) || DOSE_VERBS[t.w] !== undefined);
    if (!ends && !(follows && (!verb || DOSE_VERBS[verb] === "given"))) continue;
    const start = Math.max(0, ...anchors.filter((a) => a < from), ...found.map((f) => f.to));
    if (!led && !found.length && !tokens.slice(start, left).some((t) => Object.hasOwn(DOSE_VERBS, t.w)))
      continue;
    const own = tokens
      .slice(start, from)
      .map((t) => t.raw)
      .join(" ");
    if (best(parsePart(own, context, led || found.length ? "given" : null).part).kind !== "dose") continue;
    found.push({ from, to: j + 1 });
  }
  return found;
};

/**
 * A soft candidate cut where a new log begins: a vital's label with its
 * value, a dose said of a known medication (`doseAnchors`), a Med time
 * said given (`medTimeAnchors`) or, after one of those, a rated symptom
 * (`symptomAnchors`). It cuts at
 * every such anchor past its first word, but where the words before only lead
 * into it ("this morning gave …"); with none it comes back whole, as does a
 * cued candidate, one opening a new medication or provider, and one opening
 * with a request ("check bp 120/80 tomorrow": what to do, not a report).
 * Vitals in a row stay together. `led`: a dose was said before it in its chunk.
 */
const segments = (candidate: Candidate, context: QuickEntryContext, led = false): Candidate[] => {
  const { text, start } = candidate;
  // A masked "and" (a repeat's weekday list) shifts the places: such a line is a todo, whole.
  if (kindCue(text) || keepsNewItemLine(text) || candidate.end - start !== text.length) return [candidate];
  const tokens = tokenize(text, context.medications);
  const opensWithRequest = findVocabulary(tokens.map((t) => vocabularyWord(t.w))).some(
    (m) => m.used[0] === 0 && (m.entry.role === "requestVerb" || m.entry.role === "requestLead"),
  );
  if (opensWithRequest) return [candidate];
  const logAnchors = [...vitalAnchors(tokens, context), ...doseAnchors(tokens, context)];
  const timed = [...logAnchors, ...medTimeAnchors(tokens, context, logAnchors)];
  const others = [...timed, ...nutritionAnchors(tokens, context, timed)];
  const sentences = sentenceSymptomAnchors(tokens, context, others);
  const anchors = [...new Set([...others, ...symptomAnchors(tokens, context, others), ...sentences])].sort(
    (a, b) => a - b,
  );
  const joined = joinedDoses(tokens, context, anchors, led);
  for (const { to } of joined) if (!anchors.includes(to)) anchors.push(to);
  anchors.sort((a, b) => a - b);
  const cuts: number[] = [];
  for (const at of anchors) if (at > 0 && !leadsIn(tokens.slice(cuts.at(-1) ?? 0, at))) cuts.push(at);
  if (!cuts.length) return [candidate];
  const starts = tokenStarts(text, tokens);
  if (!starts) return [candidate];
  const offsets = [0, ...cuts.map((i) => starts[i]!), text.length];
  return offsets.slice(0, -1).map((from, k) => {
    // "tylenol plus": the word that joins two doses is neither's.
    const join = joined.find(({ to }) => to === cuts[k]);
    const piece = text.slice(from, join ? starts[join.from] : offsets[k + 1]).trimEnd();
    const own = k > 0 && sentences.includes(cuts[k - 1]!);
    return {
      text: piece,
      start: start + from,
      end: start + from + piece.length,
      ...(own && { sentence: true }),
      ...(k > 0 && joined.some(({ to }) => to === cuts[k - 1]) && { joins: true }),
    };
  });
};

type ReadCandidate = Candidate &
  ReadPart & {
    /** A medicine the group doesn't have, said as given or not (`otherMedicine`): the words that say so, "She took". */
    lead?: string;
    /** A dose or pass the words said, or one after such a dose by a bare name (chained). */
    said: boolean;
    cued: boolean;
    /** The dose state it was read with: a bare name after "refused metformin" is refused too. */
    before: DoseStatus | null;
  };

/**
 * Whether a candidate of a mixed chunk gets its own part: a vital, a food or drink, a said
 * dose or pass, a symptom with a severity, a cued piece, a new medication or
 * provider, a todo that repeats or opens on a request.
 */
const isLifted = (c: ReadCandidate) => {
  const top = best(c.part);
  const action = top.actions[0];
  if (c.cued || c.lead || top.newItem || top.kind === "vital" || top.kind === "nutrition") return true;
  if (top.kind === "dose") return c.said;
  if (action?.type === "logSymptom") return action.severity !== null;
  if (action?.type === "addTodo") return c.asks || !!action.repeatRule;
  return false;
};

/** Words that say a symptom is had, in a line of prose: "Dad's got a cough", "she's dizzy", "her ankles are swollen". */
const HAVING = new Set([
  "has",
  "have",
  "got",
  "gotten",
  "is",
  "are",
  "shes",
  "hes",
  "theyre",
  "theyve",
  "theres",
]);

/** What the writer saw, said of the person: "I noticed her toe is red", "I saw a bruise on her hip". */
const OBSERVING = new Set(["saw", "see", "noticed", "notice", "spotted", "found"]);

/** Words that tell of what follows, never a detail of a symptom: "Dad says his big toe hurts", "texted that". */
const TELLING = new Set([
  ...["says", "said", "say", "told", "tells", "telling", "texted", "mentioned", "reckons", "thinks"],
  ...["that", "out", "and", "but", "so", "then", "now", "me", "um", "uh"],
]);

/** Words that open a clause, whose words aren't a symptom's detail: "when he left she got anxious". */
const CLAUSE_LEADS = new Set(["when", "after", "before", "since", "because", "if", "while", "once"]);

/** Words that lead a piece of prose and say nothing: "so um, …", "but anyway …", "and then …". */
const PROSE_LEADS = new Set([...OPENERS, "and", "but", "then", "um", "umm", "uh", "like", "just", "now"]);

/** The words of a piece past its leading openers, chat and "and", "but": "but um, Dad's got a cough" from "Dad's". */
const proseWords = (text: string) => {
  const tokens = tokenize(text);
  const chat = chatWords(
    tokens,
    tokens.map((_, i) => i),
  );
  let k = 0;
  while (k < tokens.length && (chat.has(k) || PROSE_LEADS.has(withoutApostrophe(tokens[k]!.w)))) k++;
  return tokens.slice(k);
};

/** The writer speaking of themselves: "I'm about to run out the door", "we did the whole 0 to 10 thing". */
const WRITER = new Set([
  ...["i", "im", "ive", "id", "ill", "we", "were", "weve", "wed", "me", "this"],
  // Said with the "I" left out: "forgot to write this down", "sorry its late", "just checking in".
  ...["forgot", "meant", "sorry", "hope", "hoping", "wanted", "gotta", "checking", "logging", "writing"],
  ...["typing", "popped", "stopped"],
]);

/** Words between the word that says a symptom is had and its name: "got a", "is all", "was having some". */
const HAD_LEADS = new Set([
  ...LEADING_SYMPTOM_FILLER,
  ...["a", "an", "the", "some", "this", "all", "so", "super", "pretty", "much", "really", "very", "totally"],
  ...[
    "bit",
    "of",
    "getting",
    "having",
    "had",
    "been",
    "now",
    "just",
    "kind",
    "kinda",
    "sort",
    "real",
    "quite",
  ],
  ...["little", "extra", "awful", "awfully", "terribly", "bad", "badly"],
]);

/** Who a symptom is about, never a detail of it: "both her ankles" says "both ankles". */
const WHOSE = new Set([
  ...[...LEADING_SYMPTOM_FILLER, "her", "his", "their", "my", "your", "our", "the", "poor", "there", "it"],
  ...["does", "did", "do", "really", "still"],
]);

/** Words after a symptom's name that say nothing of it: "he does have heartburn though". */
const NAME_TAILS = new Set([
  ...["though", "too", "again", "also", "now", "still", "honestly", "really", "her", "him"],
  ...["pls", "plz", "thx", "tbh", "ok", "okay", "x", "xx"],
]);

/** A symptom said as what a place does: "her hip is paining her", "his tummy hurts". Pain, at that place. */
const HURTING = new Set(["hurts", "hurting", "hurt", "paining", "aches", "aching", "achy", "sore"]);

/** Words after a symptom's name that say where it is: "swelling in her right knee". */
const WHERE = new Set(["in", "on"]);

/**
 * A clear symptom in a piece of prose, read again from its own words: a short name its stem gives after a
 * word that says it is had ("has", "got", "is", "are", "she's"; in a rambling line "was" too), the words
 * before that word that aren't who it is about ("both her ankles are swollen") and the place after it
 * ("swelling in her right knee") its note; or a symptom named first that "is in" a place ("the pain is in
 * his upper back"). Never with a negation, in a question, about the writer ("I'm tired") or with a
 * severity of its own (`isLifted` has those): "but um, Dad's got a cough" gives Cough. Null when it isn't one.
 */
const proseSymptom = (c: ReadCandidate, rambling: boolean, context: QuickEntryContext) => {
  const top = best(c.part);
  const action = top.actions[0];
  if (c.cued || c.text.trim().endsWith("?")) return null;
  if (top.kind !== "note" && (action?.type !== "logSymptom" || action.severity !== null)) return null;
  const all = proseWords(c.text);
  const chat = chatWords(
    all,
    all.map((_, i) => i),
  );
  const time = findTime(all.map((t) => t.w))?.used;
  let words = all.filter((_, i) => !chat.has(i) && !time?.has(i));
  // What the writer saw is said of the person: "I noticed her right big toe is red", "I saw a bruise".
  const seen = words[0]?.w === "i" && OBSERVING.has(words[1]?.w ?? "");
  if (seen) words = words.slice(words[2]?.w === "that" ? 3 : 2);
  if (!words.length || WRITER.has(withoutApostrophe(words[0]!.w))) return null;
  if (words.some((t) => isNegating(t.w) || (DOSE_VERBS[t.w] !== undefined && !["had", "got"].includes(t.w))))
    return null;
  // "had" is a symptom's only with no medication named ("Dad had a cough"; "had her tylenol" is a dose's).
  const had = !mentionsMedication({ chunk: c.text }, context);
  // "has to", "have to" is a plan, not a symptom had.
  const has = (k: number) =>
    words[k + 1]?.w !== "to" &&
    (HAVING.has(withoutApostrophe(words[k]!.w)) ||
      (had && words[k]!.w === "had") ||
      (rambling && ["was", "were"].includes(words[k]!.w)));
  // The last such word before the symptom's own: "only thing is she is tired".
  const firstStem = words.findIndex((_, k) => hasSymptomWord(words, [k]));
  let at = (firstStem < 0 ? words.length : firstStem) - 1;
  while (at >= 0 && !has(at)) at--;
  if (at < 0 && !seen) return null;
  const stem = (from: number, to: number) =>
    words.slice(from, to).some((_, k) => hasSymptomWord(words, [from + k]));
  const raw = (from: number, to: number) =>
    words
      .slice(from, to)
      .map((t) => t.raw)
      .join(" ");
  const place = (from: number) => {
    let k = from;
    while (k < words.length && WHOSE.has(words[k]!.w)) k++;
    return k < words.length ? raw(k, words.length) : null;
  };
  let name: string;
  const notes: string[] = [];
  if (at > 0 && stem(0, at) && WHERE.has(words[at + 1]?.w ?? "")) {
    // "the pain is in his upper back": the name before, the place after.
    let k = 0;
    while (k < at && WHOSE.has(words[k]!.w)) k++;
    name = raw(k, at);
    const where = place(at + 2);
    if (where) notes.push(where);
  } else {
    // "parking is a pain" calls a thing a pain; "she is a bit dizzy" is how she is.
    const copula = at >= 0 && ["is", "are", "was", "were"].includes(words[at]!.w);
    const article = ["a", "an", "the"].includes(words[at + 1]?.w ?? "");
    const there = words[at - 1]?.w === "there";
    if (copula && article && !there && !["bit", "little"].includes(words[at + 2]?.w ?? "")) return null;
    let from = at + 1;
    while (from < words.length && HAD_LEADS.has(words[from]!.w)) from++;
    let to = from;
    while (to < words.length && !WHERE.has(words[to]!.w)) to++;
    let end = to;
    while (end > from && NAME_TAILS.has(words[end - 1]!.w)) end--;
    if (end === from || end - from > 3 || !stem(from, end)) return null;
    // The words beside the name are where it is, or nothing: "swelling in her right knee", not "… after lunch".
    if (to < words.length && !place(to + 1)) return null;
    name = end - from === 1 && HURTING.has(words[from]!.w) ? "pain" : raw(from, end);
    // The words before it back to what tells of it ("Dad says his big toe hurts": "big toe"), unless a
    // clause leads them ("when he left she got anxious").
    let first = Math.max(0, at);
    while (first > 0 && !TELLING.has(withoutApostrophe(words[first - 1]!.w))) first--;
    const span = words.slice(first, Math.max(0, at));
    if (span.some((t) => hasSymptomWord([t], [0]) || WRITER.has(withoutApostrophe(t.w)))) return null;
    const before = span.filter((t) => !WHOSE.has(t.w));
    // Only a place said of a copula is a detail ("both her ankles are swollen"); who has it is not ("Mr. H is").
    if (
      copula &&
      before.length > 0 &&
      before.length <= 3 &&
      !before.some((t) => /^\p{Lu}/u.test(t.raw)) &&
      !span.some((t) => CLAUSE_LEADS.has(t.w))
    )
      notes.push(before.map((t) => t.raw).join(" "));
    if (to < words.length) notes.push(place(to + 1)!);
  }
  const read = parsePart(withoutFullStop(name), context, null).part.readings.find(
    (r) => r.actions[0]?.type === "logSymptom",
  );
  const symptom = read?.actions[0];
  if (symptom?.type !== "logSymptom" || symptom.severity !== null) return null;
  if (tokenize(symptom.name).length > 3) return null;
  const at0 = action && "occurredAt" in action ? action.occurredAt : symptom.occurredAt;
  const note = notes.length ? truncate(withoutFullStop(notes.join(", ")), TIMELINE_LIMITS.body) : null;
  return { ...read!, actions: [{ ...symptom, note, occurredAt: at0 }] } satisfies QuickEntryReading;
};

/**
 * A symptom's part without the prose words that lead its name ("so pain is a 2", "like tired 9 out of 10"),
 * named again from the words left; as it was when none lead it or what's left names no symptom.
 */
const withoutLeads = (part: QuickEntryPart, context: QuickEntryContext): QuickEntryPart => {
  const action = best(part).actions[0];
  if (action?.type !== "logSymptom") return part;
  const tokens = tokenize(action.name);
  let k = 0;
  while (k < tokens.length - 1 && PROSE_LEADS.has(withoutApostrophe(tokens[k]!.w))) k++;
  const rest = tokens.slice(k).map((_, i) => k + i);
  if (k === 0 || !hasSymptomWord(tokens, rest)) return part;
  const again = parsePart(rawOf(tokens, rest), context, null).part.readings;
  const named = again.find((r) => r.actions[0]?.type === "logSymptom")?.actions[0];
  if (named?.type !== "logSymptom") return part;
  const readings = part.readings.map((r) => {
    const a = r.actions[0];
    return a?.type === "logSymptom" ? { ...r, actions: [{ ...a, name: named.name }] } : r;
  });
  return { ...part, readings };
};

/**
 * Whether a piece of prose is chat about the writer or the rating's asking, not about the person's care:
 * "I'm about to run out the door", "so we did the whole 0 to 10 thing", "just so everybody knows".
 */
const writerChat = (text: string) => {
  const words = proseWords(text);
  const tokens = tokenize(text);
  return (
    !words.length ||
    WRITER.has(withoutApostrophe(words[0]!.w)) ||
    !sayingText(text) ||
    chatWords(
      tokens,
      tokens.map((_, i) => i),
    ).size > 0 ||
    tokens.some((t) => FIRST_PERSON.has(withoutApostrophe(t.w)) && !/PT/.test(t.raw))
  );
};

/**
 * Whether a piece beside a lifted symptom is only chat, to be dropped. Fail closed by construction: the
 * chat phrases are taken out of it (`CHAT`, the writer's own state and time, the logging itself: "sorry its
 * late", "I have like two minutes", "so I'm just putting that in here") and it is chat only when nothing
 * with content is left; a rating's asking is chat too ("so we did the whole 0 to 10 thing"). Care the writer
 * gave or missed stays ("I put cream on it", "I forgot her inhaler", "sorry its late gave her ice").
 */
const chatPiece = (text: string) => {
  if (CARE_WORDS.test(text)) return false;
  if (ratingAsked(text)) return true;
  const tokens = tokenize(text);
  const all = tokens.map((_, i) => i);
  const chat = new Set([
    ...chatWords(tokens, all),
    ...phraseWords(tokens, WRITER_CHAT),
    ...writerTime(tokens),
  ]);
  return all.every(
    (i) =>
      chat.has(i) ||
      CHAT_FILLER.has(withoutApostrophe(tokens[i]!.w)) ||
      !/[\p{L}\p{N}]/u.test(tokens[i]!.w) ||
      saysNothingWord(tokens[i]!),
  );
};

/** Phrases of the writer's own state and of the logging itself, taken out of a piece beside a symptom. */
const WRITER_CHAT = [
  ...["sorry its late", "sorry this is late", "sorry for the delay", "sorry im late"],
  ...["typing w one hand", "typing with one hand", "just checking in", "checking in"],
  ...["gotta run", "gotta go", "got to run", "got to go", "got a work call coming up"],
  ...["about to run out the door", "run out the door", "going in here", "thats going in here"],
  ...["putting that in here", "putting it in here", "putting this in here"],
  ...["writing it down", "writing that down", "writing that in", "writing it in"],
  ...["write this down", "write it down", "write everything down", "for the log"],
  ...["logging it", "logging that", "logging this", "so here it is"],
  ...["just letting you know", "letting you know", "letting everyone know", "so you know"],
  ...["before i forget", "b4 i forget", "i almost forgot", "i wanted the family to have that"],
].map((phrase) => phrase.split(" ").map(withoutApostrophe));

/** Words left beside chat that say nothing of their own: "so I am", "just here", "for you guys". */
const CHAT_FILLER = new Set([
  ...PROSE_LEADS,
  ...["am", "is", "was", "just", "here", "it", "that", "this", "a", "the", "to", "in", "for", "all", "you"],
  ...["guys", "yall", "everyone", "everybody", "hi", "hey", "hello", "though", "tho", "sorry"],
]);

/** The words of `tokens` that make one of `phrases`, each phrase's words side by side. */
const phraseWords = (tokens: readonly Token[], phrases: readonly (readonly string[])[]) => {
  const found = new Set<number>();
  for (let i = 0; i < tokens.length; i++)
    for (const phrase of phrases)
      if (phrase.every((w, d) => tokens[i + d] && withoutApostrophe(tokens[i + d]!.w) === w))
        for (let d = 0; d < phrase.length; d++) found.add(i + d);
  return found;
};

/** The words telling the writer's own time: "I have like two minutes", "we've only got a sec". */
const writerTime = (tokens: readonly Token[]) => {
  const word = (k: number) => withoutApostrophe(tokens[k]?.w ?? "");
  for (let i = 0; i < tokens.length; i++) {
    if (!["i", "we", "ive", "weve"].includes(word(i))) continue;
    let k = i + 1;
    if (word(k) === "only") k++;
    if (!["have", "got"].includes(word(k))) continue;
    k++;
    if (["like", "about", "maybe"].includes(word(k))) k++;
    if (/^(?:minutes?|mins?|secs?|seconds?)$/.test(word(k + 1)))
      return new Set(Array.from({ length: k + 2 - i }, (_, d) => i + d));
  }
  return new Set<number>();
};

/** A piece about asking for the rating: "so we did the whole 0 to 10 thing", "i asked her for a number". */
const ratingAsked = (text: string) => {
  const tokens = tokenize(text);
  const words = new Set(tokens.map((t) => withoutApostrophe(t.w)));
  return (
    tokens.some((_, i) => inScale(tokens, i)) ||
    (writerChat(text) && ["number", "numbers", "scale", "rating", "score"].some((w) => words.has(w))) ||
    // "i asked", its answer read as the rating: "i asked and he told me 7 out of 10".
    (words.size > 0 &&
      [...words].every((w) => ["i", "we", "asked", "her", "him", "them", "and", "so"].includes(w)))
  );
};

/** Words of care a note beside a symptom may hold, never chat: "I called the ER", "the nurse came". */
const CARE_WORDS = {
  test: (text: string) =>
    /\b(?:ER|PT|OT|ICU|EMS|911|A&E)\b/u.test(text) ||
    /\b(?:ambulance|hospital|doctor|dr|nurse|clinic|pharmacy|urgent care|paramedics?)\b/iu.test(text),
};

/** The writer's own words, anywhere in a piece: "before i forget bc my brain is mush". */
const FIRST_PERSON = new Set(["i", "im", "ive", "id", "ill", "me", "my", "we", "weve", "wed", "us", "our"]);

/** A part with its symptom readings' severity or note set. */
const withSymptom = (part: QuickEntryPart, set: { severity?: number; note?: string }): QuickEntryPart => ({
  ...part,
  readings: part.readings.map((r) => {
    const a = r.actions[0];
    return a?.type === "logSymptom" ? { ...r, actions: [{ ...a, ...set }] } : r;
  }),
});

/** Words a piece that only gives a rating may hold besides it: "he told me 7", "i would give it 6 out of 10". */
const RATING_TALK = new Set([
  ...RATING_LEADS,
  ...TELLING,
  ...PROSE_LEADS,
  ...["give", "gave", "goes", "at", "put", "putting", "write", "writing", "im", "reckons", "calling", "yes"],
  ...["picked", "landed", "on", "her", "him", "his", "number", "they", "we", "called", "forth", "back"],
]);

/** The severity a piece of only rating talk gives ("shes at a 6", "he told me 7 out of 10"), else none. */
const ratingIn = (text: string) => {
  const tokens = tokenize(text);
  let found: number | undefined;
  for (let i = 0; i < tokens.length; i++) {
    const end = found === undefined ? severityAt(tokens, i) : undefined;
    if (end !== undefined && (end > i + 1 || tokens.some((t, k) => k < i && RATING_TALK.has(t.w)))) {
      found = Number(/^\d+/.exec(tokens[i]!.w)![0]);
      i = end - 1;
    } else if (!RATING_TALK.has(withoutApostrophe(tokens[i]!.w)) && !RATING_TALK.has(tokens[i]!.w))
      return undefined;
  }
  return found;
};

/** A piece that only says where the symptom before it is: "its in her calves", "it is behind her knees". */
const placeOf = (text: string) => {
  const tokens = tokenize(withoutFullStop(text));
  const opener = ["its", "it's", "it’s"].includes(tokens[0]?.w ?? "")
    ? 1
    : tokens[0]?.w === "it" && tokens[1]?.w === "is"
      ? 2
      : 0;
  if (!opener) return null;
  // "its in her calves" says "calves"; "it is behind her knees" keeps its words.
  let k = WHERE.has(tokens[opener]?.w ?? "") ? opener + 1 : opener;
  while (k < tokens.length && WHOSE.has(tokens[k]!.w)) k++;
  const rest = tokens.slice(k);
  if (!rest.length || rest.length > 4 || rest.some((t) => hasSymptomWord([t], [0]) || /\d/.test(t.w)))
    return null;
  return rest.map((t) => t.raw).join(" ");
};

/**
 * A rating said in a piece after its symptom's ("shes dizzy and i asked her for a number and she goes 5",
 * "the nausea, we talked about it and settled on 3"): a rated symptom whose name is no symptom's (no stem
 * and not the catalog's) gives its severity to the symptom before it that has none, and is no part of its
 * own; one that repeats the severity that symptom has ("he told me 7, so im putting 7") is dropped too.
 */
const ratingAfter = (reads: ReadCandidate[], context: QuickEntryContext) => {
  const symptomOf = (r: ReadCandidate) => {
    const a = best(r.part).actions[0];
    return a?.type === "logSymptom" && !r.cued ? a : null;
  };
  for (let k = 1; k < reads.length; k++) {
    const piece = reads[k]!;
    const before = reads
      .slice(0, k)
      .reverse()
      .find((r) => symptomOf(r) !== null);
    if (before && !piece.cued && best(piece.part).kind === "note") {
      const said = ratingIn(piece.text);
      const where = said === undefined ? placeOf(piece.text) : null;
      const named = symptomOf(before)!;
      if (said !== undefined && (named.severity === null || named.severity === said)) {
        if (named.severity === null) before.part = withSymptom(before.part, { severity: said });
        reads.splice(k--, 1);
      } else if (where && before === reads[k - 1] && !named.note) {
        before.part = withSymptom(before.part, { note: where });
        reads.splice(k--, 1);
      }
      continue;
    }
    const rating = symptomOf(piece);
    if (rating?.severity == null) continue;
    // Its name only words of the rating's telling ("Goes", "She reckons", "So im putting"); a misspelt name
    // ("sweling 6/10") or one with no stem ("shortness of breath at 4/10") is a symptom of its own.
    const name = tokenize(rating.name);
    if (!name.every((t) => RATING_TALK.has(t.w) || RATING_TALK.has(withoutApostrophe(t.w)))) continue;
    if (similarSymptoms(rating.name, context.symptoms ?? []).exact) continue;
    const named = before && symptomOf(before)!;
    if (!before || !named || (named.severity !== null && named.severity !== rating.severity)) continue;
    if (named.severity === null) before.part = withSymptom(before.part, { severity: rating.severity });
    reads.splice(k--, 1);
  }
};

/** The words a piece that only takes back the symptom before it may hold besides negations: "it did not occur". */
const TAKE_BACK_WORDS = new Set(["it", "that", "longer", ...NEGATION_LEADS, ...NOT_HAD, ...DENYING_AFTER]);

/**
 * Whether the rated symptom at `at` in `reads` is taken back by the note piece after it, which says nothing
 * but that: "Headache 6, did not occur", "Headache 6, never mind"; not "Headache 6, the visit didn't happen",
 * nor a denial negated ("Headache 6, not absent"),
 * nor when a piece not lifted follows, which the negation may be about ("Headache 6, didn't happen, the visit").
 */
const takenBackAfter = (reads: readonly ReadCandidate[], at: number) => {
  const [symptom, next] = [reads[at]!, reads[at + 1]];
  const action = best(symptom.part).actions[0];
  if (action?.type !== "logSymptom" || action.severity === null || symptom.cued) return false;
  if (!next || next.cued || best(next.part).kind !== "note") return false;
  if (reads[at + 2] && !isLifted(reads[at + 2]!)) return false;
  const tokens = tokenize(next.text);
  const words = tokens.map((t) => t.w);
  if (["never mind", "nevermind"].includes(words.join(" "))) return true;
  // A denial negated says the symptom is there: "not absent", "not none", "not denied".
  const negated = (k: number) => [1, 2].some((d) => k >= d && isNegating(words[k - d]!));
  if (words.some((w, k) => DENYING_AFTER.has(w) && negated(k))) return false;
  return words.every((w) => isNegating(w) || TAKE_BACK_WORDS.has(w)) && takenBack(tokens, 0, tokens.length);
};

/** A candidate that opens an event's group: cue-less, read as an event at `EVENT_FIRST` or more. */
const opensEvent = (c: ReadCandidate) => {
  const top = best(c.part);
  return !c.cued && top.kind === "event" && top.confidence >= EVENT_FIRST;
};

/** A candidate the event before it takes in: a cue-less note, or a bare symptom (no severity, not an incident). */
const joinsEvent = (c: ReadCandidate) => {
  const top = best(c.part);
  const action = top.actions[0];
  return (
    !c.cued &&
    (top.kind === "note" ||
      (action?.type === "logSymptom" && action.severity === null && top.confidence <= BARE_SYMPTOM))
  );
};

/** The most a bare symptom ("she was tired") reads as; an incident reads higher. */
const BARE_SYMPTOM = 0.6;

/**
 * The text of some of a chunk's candidates: neighbouring ones with the text
 * between them as typed, others joined by ", ".
 */
const textOf = (chunk: string, group: readonly ReadCandidate[], reads: readonly ReadCandidate[]) => {
  const runs: { start: number; end: number; last: number }[] = [];
  for (const r of group) {
    const i = reads.indexOf(r);
    const run = runs.at(-1);
    if (run?.last === i - 1) Object.assign(run, { end: r.end, last: i });
    else runs.push({ start: r.start, end: r.end, last: i });
  }
  return runs.map((g) => unmask(chunk.slice(g.start, g.end)).trim()).join(", ");
};

/**
 * A group that opens with an event, as one event: the first candidate's
 * event, the later candidates' words added to its text, then the whole
 * group's other readings, the note first. Alone, the event as it reads.
 */
const eventPart = (
  chunk: string,
  group: readonly ReadCandidate[],
  reads: readonly ReadCandidate[],
  context: QuickEntryContext,
): QuickEntryPart => {
  const [head, ...after] = group;
  const event = best(head!.part);
  const action = event.actions[0];
  if (!after.length || action?.type !== "addEvent") return head!.part;
  const more = textOf(chunk, after, reads);
  const text = textOf(chunk, group, reads);
  const others = parsePart(text, context, null, { keepNote: true }).part.readings.filter(
    (r) => r.kind !== "event",
  );
  const words = [action.text, more].filter(Boolean).join(", ");
  return {
    text,
    readings: [
      { ...event, actions: [{ ...action, text: truncate(words, TIMELINE_LIMITS.body) }] },
      ...others,
    ],
  };
};

/** How sure a symptom rated by a piece after it is, as one rated in its own words. */
const RATED_SYMPTOM = 0.85;

/**
 * The entry a piece that only tells more of it (a detail) makes with the
 * entry read before it in its chunk, else none: a rating (`ratingOf`; a bare
 * number only when `atEnd`) after a symptom with no severity rates it, the
 * symptom's words and time unchanged, the other readings those of the joined
 * text ("Dizziness, 3 out of 10", "fell, 3 out of 10"). After anything else
 * (a vital, a dose, a rated symptom) it joins nothing.
 */
const joinDetail = (
  entry: ReadCandidate,
  piece: Candidate,
  chunk: string,
  context: QuickEntryContext,
  atEnd: boolean,
): ReadCandidate | null => {
  const severity = ratingOf(tokenize(piece.text), atEnd);
  if (severity === undefined) return null;
  const top = best(entry.part);
  const action = top.actions[0];
  if (action?.type !== "logSymptom" || action.severity !== null) return null;
  const more = unmask(chunk.slice(entry.end, piece.end));
  const read = parsePart(`${entry.part.text}${more}`, context, null);
  const rated: QuickEntryReading = {
    ...top,
    actions: [{ ...action, severity }],
    confidence: Math.max(top.confidence, RATED_SYMPTOM),
  };
  const others = read.part.readings.filter((r) => r.kind !== "symptom");
  return {
    ...entry,
    text: `${entry.text}${more}`,
    end: piece.end,
    part: { text: read.part.text, readings: [rated, ...others] },
  };
};

/** Whether words say a time of their own ("at 6am", "yesterday"). */
const saysTime = (text: string) => findTime(tokenize(text).map((t) => t.w)) !== null;

/** Other words a piece that tells only of a dose may have: "she took it", "pt declined", "that was about 8". */
const DOSE_DETAIL_FILLER = new Set([
  ...DOSE_FILLER,
  ...["pt", "patient", "client", "resident", "that", "about", "around"],
]);

/**
 * What a piece tells of a dose when that is all it tells: an amount ("ten
 * milligrams", "1 tablet"), a time ("8:10 AM", "last night", its spec) or what
 * became of it ("done", "she took it", "pt declined"), with only filler
 * between; else null.
 */
const doseDetailOf = (text: string) => {
  const tokens = tokenize(text);
  // "gave metformin, one and a half": no unit, but no other thing to be a half of.
  if (isAmountAlone(tokens.map((t) => t.w)))
    return { time: null, amount: true, status: false, route: false, clause: false };
  const time = findTime(tokens.map((t) => t.w));
  const free = tokens.map((_, i) => i).filter((i) => !time?.used.has(i));
  const amount = findAmount(tokens, free);
  const left = free.filter((i) => !amount.includes(i));
  const statusWord = (w: string) =>
    Object.hasOwn(DOSE_VERBS, w) || DONE_WORDS.has(w) || REFUSING.has(withoutApostrophe(w)) || isNegating(w);
  const status = left.filter((i) => statusWord(tokens[i]!.w));
  // "PO", "by mouth": how it went in, which tells no more than that it did.
  const route = left.filter(
    (i) =>
      ROUTE_WORDS.has(tokens[i]!.w) ||
      (tokens[i]!.w === "by" && tokens[i + 1]?.w === "mouth") ||
      (tokens[i]!.w === "mouth" && tokens[i - 1]?.w === "by"),
  );
  // "with milk", "for knee pain": what it was taken with or for, the whole piece.
  const clause =
    !time &&
    !amount.length &&
    !!tokens.length &&
    DETAIL_CLAUSE.has(tokens[0]!.w) &&
    tokens.length > 1 &&
    tokens.length <= MAX_DETAIL_CLAUSE + 1 &&
    !tokens.some((t) => PLAN_DETAIL_WORDS.has(t.w) || statusWord(t.w));
  if (
    !clause &&
    left.some((i) => !status.includes(i) && !route.includes(i) && !DOSE_DETAIL_FILLER.has(tokens[i]!.w))
  )
    return null;
  const detail = {
    time: time?.spec ?? null,
    amount: amount.length > 0,
    status: status.length > 0,
    route: route.length > 0,
    clause,
  };
  return detail.time || detail.amount || detail.status || detail.route || detail.clause ? detail : null;
};

/** What a time says: an amount of time ago, or which of a day, a clock time and a part of the day. */
const timeFields = (spec: TimeSpec): readonly string[] =>
  "relativeMinutes" in spec ? ["ago"] : (["day", "clock", "period"] as const).filter((k) => spec[k]);

/**
 * Whether a time (`more`) tells what another (`said`, or none) left out:
 * "6:30 PM" after "yesterday", not "9am" after "at 8am".
 */
const addsToTime = (said: TimeSpec | null, more: TimeSpec) => {
  if (!said) return true;
  const [a, b] = [timeFields(said), timeFields(more)];
  return !a.includes("ago") && !b.includes("ago") && !b.some((f) => a.includes(f));
};

/**
 * Whether words count a medication beside its name ("gave 2 metformin",
 * "metformin x2", "gave 10 lisinopril" at 10 mg), as `typedBeside` reads the
 * dose's amount: a number after the name at its saved strength is no count.
 */
const countsBeside = (tokens: readonly Token[], medicationId: string, context: QuickEntryContext) => {
  const time = findTime(tokens.map((t) => t.w));
  const free = tokens.map((_, i) => i).filter((i) => !time?.used.has(i));
  const match = matchMedications(context, tokens, free).find((m) => m.item.id === medicationId);
  if (!match) return false;
  const open = (k: number) => free.includes(k);
  return !!typedBeside(tokens, open, match, { wantCount: true, verb: saysDose(rawOf(tokens, free), context) })
    .count;
};

/**
 * A clock time (`clock`'s, in the recipient's zone) on the day of `day`,
 * unless that is still ahead; else null.
 */
const onDayOf = (day: string, clock: string, context: QuickEntryContext) => {
  const tz = context.timeZone;
  const [hour, minute] = localTime(clock, tz).split(":").map(Number);
  const at = wallTime(localDate(day, tz), hour!, minute!, tz);
  return at.getTime() > context.now.getTime() + DEVICE_FUTURE_SKEW_MS ? null : at.toISOString();
};

/** Whether a time names no day of its own: a clock time or a part of the day ("6am", "in the evening"). */
const dayless = (spec: TimeSpec | null | undefined) => !!spec && !("relativeMinutes" in spec) && !spec.day;

/**
 * When a dose is given once a detail's time with no day of its own (`time`,
 * read as `joined`) joins it: on the day the dose was given, when that day
 * came from before it ("gave metformin yesterday and lisinopril too, 6am" is
 * yesterday at 6am), unless that is still ahead; else null, as joined.
 */
const onDoseDay = (
  entry: ReadCandidate,
  time: TimeSpec,
  joined: string | null,
  context: QuickEntryContext,
) => {
  const given = doseTimeOf(entry.part);
  if (!given || !joined || !dayless(time)) return null;
  // Its own words give the dose its day: the joined words read it as before.
  if (doseTimeOf(parsePart(entry.part.text, context, entry.before).part) === given) return null;
  return onDayOf(given, joined, context);
};

/**
 * The count a piece says when it only says a dose's amount again: a number word or digit, "whole" or "full"
 * if it likes, and what the dose comes as ("two whole tabs", "2 tabs", "one tablet"); else null.
 */
const restatedCount = (text: string) => {
  const words = tokenize(text).map((t) => t.w);
  const [count, ...rest] = words;
  const form = rest.at(-1);
  const value = count === undefined ? null : countValue(count);
  const shape =
    rest.length >= 1 &&
    rest.length <= 2 &&
    DOSE_FORM_WORDS.has(form!) &&
    (rest.length === 1 || rest[0] === "whole" || rest[0] === "full");
  return shape && isCount(value) ? value : null;
};

/** Words that make a part of one said after a dose more of it: "and another half", "plus half". */
const MORE_WORDS = new Set(["another", "other", "extra", "more", "plus", "whole", "full"]);
/** Words of a piece about doses to come, allowed or in stock, not one given: "can have 2 more at 8", "2 more left". */
const NOT_GIVEN_NOW = new Set(
  "will can may could should gonna going shall need needs remaining refill refills pharmacy next dropped spilled bottle picked ordered".split(
    " ",
  ),
);
/** Small words that lead to an amount: "no, make it 3", "about 1-2", "it was 2". */
const LEADS_AMOUNT = new Set(
  "it that was a an just only about around maybe like probably i we she he no wait sorry mean meant think her him had to be mom dad they only".split(
    " ",
  ),
);
/**
 * The dose before a piece with a part of one in it ("one tablet and another half", "1 tablet at 8 and a
 * half tablet at 9"), its amount asked for: how much was given is no longer sure; `own`: the piece is a log too
 * ("another half after she ate lunch"). None where the piece is a log
 * of its own, eating or another medication's, where the part says what else it is of, or where the dose said no
 * amount and the piece is simply it ("metformin, half a tablet").
 */
const askLeftPart = (
  entry: ReadCandidate,
  piece: Candidate,
  chunk: string,
  context: QuickEntryContext,
): { entry: ReadCandidate; own: boolean } | null => {
  const [dose] = entry.part.readings;
  const action = dose?.actions[0];
  if (action?.type !== "logDose" || action.status !== "given") return null;
  const tokens = tokenize(piece.text);
  // A piece of its own kind ("n: half a tablet fell") says what it is.
  if (kindCue(piece.text)) return null;
  const words = tokens.map((token) => token.w);
  // Another medication's piece is its own; "another half of the metformin" is more of this one.
  // "the full fifteen milliliters" is the usual amount, no more of it.
  const usualCount = parseFloat(action.amount ?? "");
  const full = (k: number) =>
    /^(?:full|whole)$/.test(words[k]!) &&
    words[k - 1] === "the" &&
    (countValue(words[k + 1] ?? "") ?? spelledNumber(words, k + 1)?.value) === usualCount;
  const more = words.some((w, k) => MORE_WORDS.has(w) && !full(k));
  const named = matchMedications(
    context,
    tokens,
    tokens.map((_, i) => i),
  );
  const same = named.length > 0 && named[0]!.item.id === action.medicationId;
  if (named.length && !(same && more && !words.some((w) => Object.hasOwn(DOSE_VERBS, w)))) return null;
  const eats = (w: string) => FOOD_VERBS.has(w) || DRINK_VERBS.has(w);
  // "will give 2 more at 8", "one more tonight", "2 more pills left": not given now.
  const later = (w: string, k: number) =>
    /['’]ll$/.test(w) ||
    // "Will gave another half" names him; "2 more left" is stock, "her left hand" isn't.
    (NOT_GIVEN_NOW.has(w) && !PAST_GIVING.has(words[k + 1] ?? "")) ||
    (w === "due" && /^(?:at|in|by|tonight|later|again|next)$/.test(words[k + 1] ?? "")) ||
    (w === "left" && k > 0 && (k === words.length - 1 || AMOUNT_UNITS.test(words[k - 1]!)));
  if (words.some(later)) return null;
  const ahead = findTime(words);
  if (ahead && timeOf(ahead.spec, context)[saysFuture(ahead.spec) ? "future" : "usual"].at > context.now)
    return null;
  // "half a Lasix, just the half": the same part said again.
  const again = /^(?:just|only)\s+(?:the\s+)?(half|quarter|third)[.!]*$/i.exec(piece.text.trim());
  if (again && action.amount?.toLowerCase().startsWith(again[1]!.toLowerCase())) return null;
  // "10 units, the full 10 units": the same amount said again.
  if (words.length <= 4 && words[1] && full(1) && action.amount?.toLowerCase().endsWith(words.at(-1)!))
    return null;
  const unread = tokens.some((token, i) => {
    // "ate a sandwich and half": what was eaten is no dose; "another half after she ate" is.
    if (words.slice(0, i).some(eats)) return false;
    const next = words[i + 1] ?? "";
    // "lunch half eaten".
    if (
      (MEAL_WORDS.has(words[i - 1] ?? "") && PART_WORD.test(token.w) && !AMOUNT_UNITS.test(next)) ||
      /^(?:eaten|drunk|finished)$/.test(next)
    )
      return false;
    // "nurse here 1-3", "napped from 1-3": hours, where no amount leads to them.
    const hours =
      RANGE.test(token.w) &&
      !/\p{L}$/u.test(token.w) &&
      !AMOUNT_UNITS.test(next) &&
      i > 0 &&
      !LEADS_AMOUNT.has(words[i - 1]!) &&
      !Object.hasOwn(DOSE_VERBS, words[i - 1]!);
    if (hours) return false;
    const part = PART_WORD.test(token.w) || !!token.joined || RANGE.test(token.w);
    const amount = isNumberish(tokens, i) && AMOUNT_UNITS.test(next);
    // "one more", "2 more tablets at 9", never "2 more crackers".
    const after = words[i + 2] ?? "";
    const extra =
      isNumberish(tokens, i) &&
      /^(?:more|extra|other)$/.test(next) &&
      (!after ||
        AMOUNT_UNITS.test(after) ||
        NO_THING.has(after) ||
        VITAL_KEYWORD_WORDS.includes(after) ||
        isNumberish(tokens, i + 2));
    // "no, make it 3".
    // Not "make dinner for 4", "make 2 calls", "actually has 2 bruises".
    const turn = Math.max(-1, ...words.flatMap((w, k) => (k < i && PUT_RIGHT.test(w) ? [k] : [])));
    const put =
      isNumberish(tokens, i) &&
      turn >= Math.max(0, i - 3) &&
      words.slice(turn + 1, i).every((w) => LEADS_AMOUNT.has(w) || Object.hasOwn(DOSE_VERBS, w)) &&
      (!next ||
        AMOUNT_UNITS.test(next) ||
        NO_THING.has(next) ||
        PUT_RIGHT.test(next) ||
        /^(?:was|were)$/.test(next));
    // "gave insulin 10 units and 45 g lunch".
    if (isServed(tokens, i, [], true)) return false;
    return (part || amount || extra || put) && !isOtherNumber(tokens, i, []);
  });
  if (!unread) return null;
  const kind = best(parsePart(piece.text, context, null).part).kind;
  if (!same && !["note", "symptom", "nutrition"].includes(kind)) return null;
  const before = tokenize(entry.text, context.medications);
  const all = before.map((_, i) => i);
  const said =
    dose!.asksAmount ||
    findAmount(before, all).length > 0 ||
    countsBeside(before, action.medicationId, context);
  // "gave her insulin, between 10 and 12 units": the piece is its amount, and can't be told.
  const usual = context.medications.find((m) => m.id === action.medicationId)?.dose;
  const inPiece = tokenize(piece.text, context.medications);
  const ends = said
    ? []
    : rangeAmounts(joinBetween(inPiece, context.medications), [...inPiece.keys()], usual);
  if (!said && !more && !ends.length) return null;
  const rest = unmask(chunk.slice(entry.end, piece.end));
  // What was eaten or drunk stays a log of its own.
  const own = kind === "nutrition";
  // What the piece tells stays with the dose, whichever amount is picked.
  const told = rest.replace(/^[\s,&+]*(?:(?:and|then)\b\s*)?/i, "").trim();
  const noted = (r: QuickEntryReading) =>
    own
      ? r
      : {
          ...r,
          actions: r.actions.map((a) =>
            a.type === "logDose"
              ? { ...a, note: truncate([a.note, told].filter(Boolean).join(", "), 500) }
              : a,
          ),
        };
  const doses = dose!.asksAmount
    ? entry.part.readings.filter((r) => r.kind === "dose").map(noted)
    : // Each medication the dose may be of asks its own: "metoprolol", where the group has two.
      entry.part.readings.flatMap((r) => {
        const own = r.actions[0];
        if (r.kind !== "dose" || own?.type !== "logDose") return [];
        const dose = context.medications.find((m) => m.id === own.medicationId)?.dose;
        const amounts = [...ends, said ? own.amount : null];
        return askedAmount(noted(r), `${own.amount ?? ""}${rest}`.trim(), dose, undefined, amounts);
      });
  if (own) {
    const others = entry.part.readings.filter((r) => r.kind !== "dose");
    return { entry: { ...entry, part: { ...entry.part, readings: [...doses, ...others] } }, own };
  }
  const joined = `${entry.part.text}${rest}`;
  // What else the line may be is read from all its words, so a note keeps the half too.
  const others = parsePart(joined, context, entry.before).part.readings.filter((r) => r.kind !== "dose");
  return {
    own,
    entry: {
      ...entry,
      part: { text: joined, readings: [...doses, ...others] },
      text: `${entry.text}${rest}`,
      end: piece.end,
    },
  };
};

/**
 * The dose a piece that only tells more of it (`doseDetailOf`) makes with the
 * dose read before it in its chunk, else none: "Donepezil given, ten
 * milligrams", "Furosemide refused, 8:10 AM", "Metformin, she took it". The
 * dose must not have said that already (its own amount, status, or the same
 * part of its time: "Lactulose, yesterday, 6:30 PM" joins), and the joined
 * words must still log the same medication, with the dose's own note.
 */
const joinDoseDetail = (
  entry: ReadCandidate,
  piece: Candidate,
  chunk: string,
  context: QuickEntryContext,
): ReadCandidate | null => {
  const action = best(entry.part).actions[0];
  if (action?.type !== "logDose") return null;
  // "2 of the lasix, two whole tabs": the amount said again joins its dose as it is; a different one doesn't.
  const restated = restatedCount(piece.text);
  if (restated !== null && action.amount && countValue(action.amount.split(" ")[0]!) === restated) {
    const more = unmask(chunk.slice(entry.end, piece.end));
    return {
      ...entry,
      part: { ...entry.part, text: `${entry.part.text}${more}` },
      text: `${entry.text}${more}`,
      end: piece.end,
    };
  }
  // "two whole tabs" reads as "two tabs" once it only says the amount.
  const plain = (text: string) => (restated === null ? text : text.replace(/\b(?:whole|full)\s+/i, ""));
  const tokens = tokenize(entry.text);
  const detail = doseDetailOf(plain(piece.text));
  if (!detail) return null;
  const said = findTime(tokens.map((t) => t.w))?.spec ?? null;
  const all = tokens.map((_, i) => i);
  if (
    (detail.time && !addsToTime(said, detail.time)) ||
    (detail.status && saysDose(entry.text, context)) ||
    (detail.clause && (!!action.note || mentionsMedication({ chunk: piece.text }, context))) ||
    (detail.amount &&
      (findAmount(tokens, all).length > 0 || countsBeside(tokens, action.medicationId, context)))
  )
    return null;
  const more = unmask(chunk.slice(entry.end, piece.end));
  const reread = parsePart(`${entry.part.text}${plain(more)}`, context, entry.before);
  const joined = best(reread.part).actions[0];
  if (joined?.type !== "logDose" || joined.medicationId !== action.medicationId) return null;
  // A detail with no time keeps the dose's, which may be the one before's ("… and lisinopril too, 2 tablets").
  const at = detail.time
    ? onDoseDay(entry, detail.time, doseTimeOf(reread.part), context)
    : action.occurredAt;
  const read = at ? { ...reread, part: retimed(reread.part, new Date(at), context) } : reread;
  // The dose's note is the one its own words make: the detail's other words ("pt", "it was") add none; what it
  // was taken with or for ("with milk") is its note.
  const readings = detail.clause
    ? read.part.readings
    : read.part.readings.map((r) => {
        const a = r.actions[0];
        return a?.type === "logDose" ? { ...r, actions: [{ ...a, note: action.note }] } : r;
      });
  const text = `${entry.text}${more}`;
  return {
    ...entry,
    ...read,
    part: { ...read.part, text: `${entry.part.text}${more}`, readings },
    text,
    end: piece.end,
    said: entry.said || saysDose(text, context),
  };
};

/** The most words a reason after a dose not given has: "fell asleep early", "the bottle's empty". */
const MAX_REASON_WORDS = 8;

/**
 * A piece that says why the dose before it wasn't given, as that dose's note: "No Lipitor last night,
 * fell asleep early", "no to lactulose yesterday, too sweet". The dose was said refused or skipped, with no
 * note of its own, and the piece reads only as a note, with no time, take-back or dose words of its own.
 */
const joinReason = (
  entry: ReadCandidate,
  piece: Candidate,
  chunk: string,
  context: QuickEntryContext,
): ReadCandidate | null => {
  const action = best(entry.part).actions[0];
  if (!entry.said || entry.cued || action?.type !== "logDose" || action.status === "given" || action.note)
    return null;
  // Only after a comma, and only a dose said in everyday words: a dose verb's line goes on to other things
  // ("mom refused lisinopril, dad's ankle is swollen").
  const more = unmask(chunk.slice(entry.end, piece.end));
  const said = tokenize(entry.text);
  if (
    !/^\s*,\s*$/.test(more.slice(0, more.length - piece.text.length)) ||
    said.some((t) => Object.hasOwn(DOSE_VERBS, t.w) || REFUSING.has(withoutApostrophe(t.w)))
  )
    return null;
  const words = tokenize(piece.text);
  if (
    !words.length ||
    words.length > MAX_REASON_WORDS ||
    kindCue(piece.text) !== null ||
    mayTakeBack(piece.text) ||
    saysDose(piece.text, context) ||
    saysTime(piece.text) ||
    best(parsePart(piece.text, context, null).part).kind !== "note"
  )
    return null;
  const note = truncate(withoutFullStop(piece.text), 500);
  const readings = entry.part.readings.map((r) => {
    const a = r.actions[0];
    return a?.type === "logDose" && a.medicationId === action.medicationId && !a.note
      ? { ...r, actions: [{ ...a, note }] }
      : r;
  });
  return {
    ...entry,
    part: { text: `${entry.part.text}${more}`, readings },
    text: `${entry.text}${more}`,
    end: piece.end,
  };
};

/** A list's conjunction between two pieces, a comma before it or not: "metformin on Monday and lisinopril". */
const LIST_JOIN =
  /^\s*,?\s*(?:(?:and|plus|(?:(?:along|together)\s+)?with|y|con|m[aá]s)(?![\p{L}\p{N}])|[&+])\s*$/iu;

/** The most words a piece that only adds a dose to the one before has: "2 tabs of lisinopril as well". */
const ADDED_DOSE_WORDS = 6;

/**
 * A piece's reading (`read`) given when the dose before it in its chunk
 * (`entry`) was, when the piece only adds a dose (a few words, with no
 * subject, negation, dose verb or time of its own) and says it's the same
 * again ("gave metformin on Mon, lisinopril too") or follows a list's
 * conjunction ("gave metformin on Monday and lisinopril"); else as read.
 * "… + she's had one tab of metformin" is a statement of its own.
 */
const withTimeBefore = (
  entry: ReadCandidate | undefined,
  piece: Candidate,
  chunk: string,
  read: ReadPart,
  context: QuickEntryContext,
): ReadPart => {
  const at = entry && doseTimeOf(entry.part);
  if (!at || at === doseTimeOf(read.part)) return read;
  const words = tokenize(piece.text).map((t) => t.w);
  const adds =
    best(read.part).actions[0]?.type === "logDose" &&
    words.length <= ADDED_DOSE_WORDS &&
    !OWN_SUBJECT.test(piece.text) &&
    !words.some(isNegating) &&
    !saysDose(piece.text, context) &&
    !saysTime(piece.text);
  if (!adds) return read;
  const between = unmask(chunk.slice(entry.end, piece.start));
  if (!SAME_AGAIN.test(piece.text) && !LIST_JOIN.test(between)) return read;
  return { ...read, part: retimed(read.part, new Date(at), context) };
};

/**
 * Read a hard chunk: each candidate, cut where a new log begins (`segments`),
 * left to right (a bare name after a dose is a dose too, as ever); a detail
 * joins the entry before it (`joinDetail`, `joinDoseDetail`), and one that only
 * adds a dose is given when the dose before was (`withTimeBefore`). A first candidate that is an event, with only
 * notes and bare symptoms after it, makes the chunk one event. Else every
 * candidate reading clearly (its best reading isn't a note, or it has a cue)
 * keeps them split. Otherwise the lifted ones (`isLifted`, and a symptom said
 * as a sentence of its own with only lifted ones after it) keep their parts and
 * the rest is one note, at the first rest piece's place: neighbouring pieces with the
 * text between them as typed, others joined by ", ". A rest that opens with
 * an event is one event instead, up to the next event, which begins another.
 * The dose state for the next chunk is the last candidate's, when all split
 * or when it was said.
 */
/** Whether a piece has words that may take back a dose: a negating word or a refusing, holding one. */
const mayTakeBack = (text: string) =>
  tokenize(text).some(
    (t) =>
      isNegating(t.w) || REFUSING.has(withoutApostrophe(t.w)) || (DOSE_VERBS[t.w] ?? "given") !== "given",
  );

/** Words between a take-back and its object: "didn't want to eat her …", "said no to the …". */
const OBJECT_LEADS = new Set([
  ...["a", "an", "the", "her", "his", "their", "my", "any", "some", "to", "want", "wanted", "eat", "have"],
  ...SAYING,
  ...Object.keys(DOSE_VERBS),
]);

/** Words for a medication taken, besides its tablet words: "her lie sinner med", "the blue dose". */
const PILL_WORDS = new Set([
  "med",
  "meds",
  "medication",
  "medications",
  "medicine",
  "medicines",
  "dose",
  "doses",
]);

/** Words before a pill or dose that still mean the one beside it: "she refused her evening pill". */
const OWN_DOSE_WORDS = new Set([
  ...["morning", "noon", "afternoon", "evening", "night", "bedtime", "nightly", "daily", "usual", "regular"],
  ...["am", "pm", "last", "first", "second", "one", "two", "half", "whole", "big", "little", "new"],
]);

/**
 * Whether a note piece's take-back (`text`, its first refusing, holding or negating word) may be about the
 * dose beside it: unless the thing it names is one of `OTHER_OBJECTS`, said after it, leads aside ("she
 * refused lunch", "she said no to the walk"), or opening the piece before it ("lunch she refused"), or it
 * names a medication of its own, a word before its pill or dose ("held her lie sinner pill").
 */
const takesBackDose = (text: string) => {
  const tokens = tokenize(text.slice(kindCue(text)?.length ?? 0)).map((t) => t.w);
  const at = tokens.findIndex((w) => mayTakeBack(w));
  let j = at + 1;
  while (j < tokens.length && (OBJECT_LEADS.has(tokens[j]!) || mayTakeBack(tokens[j]!))) j++;
  if (OTHER_OBJECTS.has(tokens[j] ?? "")) return false;
  const pill = tokens.findIndex((w, i) => i > j && i <= j + 3 && (TABLET_WORDS.test(w) || PILL_WORDS.has(w)));
  const before = tokens.slice(j, pill);
  if (pill > j && before.some((w) => !OWN_DOSE_WORDS.has(w)) && !before.some((w) => WHEN_LEADS.has(w)))
    return false;
  let k = 0;
  while (k < at && OBJECT_LEADS.has(tokens[k]!)) k++;
  return !(k < at && OTHER_OBJECTS.has(tokens[k]!));
};

/**
 * Whether a piece says only that someone took back a dose, naming nothing else: "she said no", "she refused
 * it", "didn't want it". "Held her lie sinner pill" names a thing of its own.
 */
const onlyRefuses = (text: string) =>
  tokenize(text.slice(kindCue(text)?.length ?? 0)).every(
    (t) => mayTakeBack(t.w) || REFUSERS.has(t.w) || OBJECT_LEADS.has(t.w) || STANDS_FOR.has(t.w),
  );

/**
 * Whether a take-back tells of a thing it names itself before "was not given" ("few rows a mide was not given"),
 * a name misheard maybe, so it isn't about a dose said after it; "it was not given", "her pill wasn't given" may be.
 */
const namesOwnThing = (text: string) => {
  const tokens = tokenize(text.slice(kindCue(text)?.length ?? 0));
  const at = tokens.findIndex((t) => t.w === "given" || t.w === "taken" || t.w === "administered");
  const no = tokens.findIndex((t) => isNegating(t.w));
  if (no < 1 || no > at) return false;
  let k = no - 1;
  while (k > 0 && PASSIVE_HELPERS.has(tokens[k]!.w)) k--;
  const w = withoutApostrophe(tokens[k]!.w);
  return (
    ![FILLER, STANDS_FOR, REFUSERS, OWN_DOSE_WORDS, PILL_WORDS].some((l) => l.has(w)) && !TABLET_WORDS.test(w)
  );
};

/** Words of a piece that only says the dose before it wasn't given: "Didn't.", "no, I didn't", "she never did". */
const DENIAL_WORDS = /^(?:no|wait|sorry|actually|i|we|she|he|they|did|do|take|it|that|didnt|never|not)$/;
const onlyDenies = (text: string) => {
  const words = tokenize(text).map((t) => withoutApostrophe(t.w));
  return (
    words.every((w) => DENIAL_WORDS.test(w)) &&
    words.some((w, k) => w === "didnt" || w === "never" || (w === "did" && words[k + 1] === "not"))
  );
};

/** The words that end a part by denying the dose it told ("Gave metformin. Didn't."), past its stop or comma; else none. */
const deniedAtEnd = (s: PartState, after: number) => {
  const from = s.tokens.findIndex((_, k) => k > after && /[.,;!]$/.test(s.tokens[k - 1]!.raw));
  if (
    from < 0 ||
    !onlyDenies(
      s.tokens
        .slice(from)
        .map((t) => t.raw)
        .join(" "),
    )
  )
    return [];
  return s.free.filter((k) => k >= from);
};

/** Words that make a giving only a maybe when they stand alone after it: "gave metformin maybe". */
const HEDGES = /^(?:maybe|perhaps|possibly|probably)$/;
/**
 * Whether a given dose (its medication's words `names`) ends on a hedge about the giving: "gave metformin maybe";
 * not "gave metformin maybe an hour ago", nor "at 8 maybe", which hedges the hour.
 */
const endsOnHedge = (tokens: readonly Token[], names: readonly number[]) => {
  const last = tokens.length - 1;
  return (
    HEDGES.test(tokens[last]?.w ?? "") &&
    (names.includes(last - 1) || Object.hasOwn(DOSE_VERBS, tokens[last - 1]?.w ?? ""))
  );
};

/**
 * Whether the piece at `k` gives the bare dose read as given just before it, read together ("metformin, she
 * refused but took it later"): a given dose of that medication.
 */
const givesBefore = (chunk: string, reads: ReadCandidate[], k: number, context: QuickEntryContext) => {
  const [before, piece] = [reads[k - 1], reads[k]!];
  const was = before && doseStatusOf(before.part) === "given" && best(before.part).actions[0];
  if (!was || was.type !== "logDose" || tokenize(before.text).some((t) => Object.hasOwn(DOSE_VERBS, t.w)))
    return false;
  const actions = best(parsePart(textOf(chunk, [before, piece], reads), context, before.before).part).actions;
  const top = actions[0];
  return (
    actions.length === 1 &&
    top?.type === "logDose" &&
    top.status === "given" &&
    top.medicationId === was.medicationId
  );
};

/**
 * A dose read as given, beside a note piece that takes it back ("metformin, she said no", "she didn't say
 * no to metformin and it was not given", "she didn't take it, the metformin"): read together, a refusal or
 * skip of the same medication stands for both. A dose with its own words for given is taken back only by a
 * piece after it with no giving word ("gave lisinopril, she said no"; not "she refused lunch, gave
 * metformin", "gave metformin, she said no, then took it"); a piece cued as anything but a dose ("n: she
 * refused it") or taking back something else (`takesBackDose`: "she refused lunch") takes nothing back.
 */
const takeBackBeside = (chunk: string, reads: ReadCandidate[], context: QuickEntryContext) => {
  for (let k = 0; k + 1 < reads.length; k++) {
    const [a, b] = [reads[k]!, reads[k + 1]!];
    const dose = doseStatusOf(a.part) === "given" ? a : doseStatusOf(b.part) === "given" ? b : null;
    const other = dose === a ? b : a;
    const was = dose && best(dose.part).actions[0];
    if (
      was?.type !== "logDose" ||
      best(other.part).kind !== "note" ||
      (other.cued && kindCue(other.text)?.kind !== "dose") ||
      !mayTakeBack(other.text) ||
      !takesBackDose(other.text)
    )
      continue;
    const owned = tokenize(dose!.text).some((t) => Object.hasOwn(DOSE_VERBS, t.w) || DONE_WORDS.has(t.w));
    // Its own words stand against a take-back before it, one that names a thing of its own ("held her lie
    // sinner pill"), or one a giving word goes on from ("she said no, then took it").
    const next = reads[k + 2];
    const gives = (r: ReadCandidate | undefined) =>
      !!r && best(r.part).kind === "note" && tokenize(r.text).some((t) => DOSE_VERBS[t.w] === "given");
    if (owned && (other === a || !(onlyRefuses(b.text) || onlyDenies(b.text)) || gives(b) || gives(next)))
      continue;
    // "Few rows a mide was not given at noon, metformin 2 tabs": the piece tells of a thing of its own.
    if (other === a && namesOwnThing(a.text)) continue;
    // A take-back that gives the bare dose before it after all, read with it, is that dose's
    // ("metformin, she refused but took it later, lisinopril"), not the bare name's after it.
    if (!owned && other === a && givesBefore(chunk, reads, k, context)) continue;
    const text = textOf(chunk, [a, b], reads);
    // A dose with its own words for given, taken back after it ("gave lisinopril, she said no"): read
    // without them, the dose readings stand; the others are the words as typed.
    const unsaid = (words: string) =>
      words.replace(/[\p{L}\p{N}'’]+/gu, (w) => {
        const t = tokenize(w)[0]?.w ?? "";
        return DOSE_VERBS[t] === "given" || DONE_WORDS.has(t) ? "" : w;
      });
    // "Gave metformin. Didn't.": not given, and nobody refused it.
    const denied = owned && onlyDenies(b.text);
    const read = denied
      ? parsePart(`didn't give ${unsaid(unmask(chunk.slice(a.start, a.end))).trim()}`, context, null)
      : owned
        ? parsePart(
            (unsaid(unmask(chunk.slice(a.start, a.end))) + unmask(chunk.slice(a.end, b.end))).trim(),
            context,
            null,
          )
        : parsePart(text, context, a.before);
    const together = owned
      ? {
          ...read,
          part: {
            text,
            readings: [
              ...read.part.readings.filter((r) => r.kind === "dose"),
              ...parsePart(text, context, a.before).part.readings.filter((r) => r.kind !== "dose"),
            ],
          },
        }
      : read;
    const actions = best(together.part).actions;
    const top = actions[0];
    if (
      actions.length !== 1 ||
      top?.type !== "logDose" ||
      top.status === "given" ||
      top.medicationId !== was.medicationId
    )
      continue;
    reads.splice(k, 2, { ...a, ...together, text, end: b.end, said: true, cued: a.cued || b.cued });
  }
};

/**
 * A piece offering a medication ("I offered the acetaminophen") and a piece after it that only refuses ("she
 * declined it"), both notes on their own: read together, a refusal of that medication stands for both.
 */
const offerTakenBack = (chunk: string, reads: ReadCandidate[], context: QuickEntryContext) => {
  for (let k = 0; k + 1 < reads.length; k++) {
    const [a, b] = [reads[k]!, reads[k + 1]!];
    if (
      a.cued ||
      b.cued ||
      best(a.part).kind !== "note" ||
      best(b.part).kind !== "note" ||
      !tokenize(a.text).some((t) => OFFERING.has(t.w)) ||
      !mayTakeBack(b.text) ||
      !onlyRefuses(b.text) ||
      !takesBackDose(b.text)
    )
      continue;
    const text = textOf(chunk, [a, b], reads);
    const read = parsePart(text, context, a.before);
    const actions = best(read.part).actions;
    if (actions.length !== 1 || actions[0]?.type !== "logDose" || actions[0].status === "given") continue;
    reads.splice(k, 2, { ...a, ...read, text, end: b.end, said: true });
  }
};

/**
 * A dose beside a note piece that gives it after all: one read as refused or skipped, the piece after it ("she
 * refused metformin and it was given later", "said no to metformin, then took it"), or a bare name the piece
 * refuses first, said before or after it ("lisinopril, she said no but took it", "she said no but took it,
 * lisinopril"). Read together, a given dose of the same medication stands for both. One still refused ("… and
 * it was not given") or naming something else stays as read.
 */
const givenAfter = (chunk: string, reads: ReadCandidate[], context: QuickEntryContext) => {
  for (let k = 0; k + 1 < reads.length; k++) {
    const [a, b] = [reads[k]!, reads[k + 1]!];
    const dose = best(a.part).kind === "dose" ? a : b;
    const note = dose === a ? b : a;
    const was = best(dose.part).actions[0];
    const bare = !tokenize(dose.text).some((t) => Object.hasOwn(DOSE_VERBS, t.w));
    if (
      was?.type !== "logDose" ||
      (was.status === "given" ? !bare || !mayTakeBack(note.text) : dose === b) ||
      best(note.part).kind !== "note" ||
      note.cued ||
      !tokenize(note.text).some((t) => DOSE_VERBS[t.w] === "given")
    )
      continue;
    const text = textOf(chunk, [a, b], reads);
    const read = parsePart(text, context, a.before);
    const actions = best(read.part).actions;
    const top = actions[0];
    if (
      actions.length !== 1 ||
      top?.type !== "logDose" ||
      top.status !== "given" ||
      top.medicationId !== was.medicationId
    )
      continue;
    reads.splice(k, 2, { ...a, ...read, text, end: b.end, said: true });
  }
};

/** Words that point back at a dose said before: "she coughed a good deal after it", "tolerated well". */
const BACK_TO_DOSE = new Set(["it", "them", "tolerated", "tolerating", "tolerates"]);
/** Words that open a reason: "because her legs were huge". */
const REASON_OPENERS = new Set(["because", "bc", "cause", "cuz", "since"]);

/**
 * Whether a piece tells of the dose before it, rather than of something else ("I found hives on his
 * stomach"): it points back at it ("after it", "tolerated well"), says how it went with a dose word ("only took
 * 3 tries") or opens with a reason ("because her legs were huge").
 */
const tellsOfDose = (tokens: readonly Token[]) =>
  REASON_OPENERS.has(tokens[0]?.w ?? "") ||
  tokens.some((t) => BACK_TO_DOSE.has(t.w) || Object.hasOwn(DOSE_VERBS, t.w));

/**
 * Whether a piece after a dose only tells of it ("she coughed a good deal after it"): a note with no
 * medication, amount, time or word of what became of a dose ("3 tablets", "7:10 AM", "it was not given").
 */
const onlyNote = (r: ReadCandidate, context: QuickEntryContext) => {
  const tokens = tokenize(r.text);
  return (
    best(r.part).kind === "note" &&
    // "only took 3 tries" tells of it; "it was not given", "try to give it later" say more of a dose.
    (!saysDose(r.text, context) || (!mayTakeBack(r.text) && !/\b(?:it|them|later)\b/i.test(r.text))) &&
    !saysTime(r.text) &&
    !findAmount(
      tokens,
      tokens.map((_, i) => i),
    ).length &&
    !mentionsMedication({ chunk: r.text }, context)
  );
};

/**
 * Whether only a comma and chat come between a piece and the one before it ("…, and I'll tell you, she
 * coughed", not "… + she coughed"), or once a dose's note has begun, an "and" ("only took 3 tries and a
 * cookie").
 */
const joinsTold = (chunk: string, reads: readonly ReadCandidate[], r: ReadCandidate, begun: boolean) => {
  const before = reads[reads.indexOf(r) - 1];
  const between = before ? unmask(chunk.slice(before.end, r.start)) : "";
  if (!before) return false;
  if (begun && /^\s*,?\s*and\s*$/i.test(between)) return true;
  // Chat between them was dropped: "…, and I'll tell you, she coughed".
  return /,\s*$/.test(between) && !/[+&]/.test(between) && !sayingText(between);
};

/** Who a log's piece is of, for the same dose said twice: its medication, status and time. */
const doseKey = (r: ReadCandidate) => {
  const a = best(r.part).actions[0];
  return a?.type === "logDose" ? JSON.stringify([a.medicationId, a.status, a.occurredAt]) : null;
};

/**
 * The pieces of a mixed chunk that make no part of their own beside its lifted doses: chat ("hey its me",
 * "I"), and the note pieces after a dose, past a comma, which its note takes in ("she took the lisinopril,
 * and I'll tell you, she coughed a good deal after it, poor thing").
 */
const besideDose = (
  chunk: string,
  reads: ReadCandidate[],
  lifted: ReadonlySet<ReadCandidate>,
  context: QuickEntryContext,
) => {
  const dropped = new Set<ReadCandidate>();
  if (!reads.some((r) => lifted.has(r) && doseKey(r) !== null)) return dropped;
  const rest = reads.filter((r) => !lifted.has(r));
  for (const r of rest) if (!r.cued && !sayingText(r.text)) dropped.add(r);
  // What's said after a dose, past a comma, tells of it: each such piece joins the note of the dose before it.
  const told = new Map<ReadCandidate, string[]>();
  let owner: ReadCandidate | null = null;
  for (const r of reads) {
    if (dropped.has(r)) continue;
    if (lifted.has(r)) owner = doseKey(r) === null ? null : r;
    else if (
      owner &&
      !r.cued &&
      joinsTold(chunk, reads, r, told.has(owner)) &&
      onlyNote(r, context) &&
      (told.has(owner) || tellsOfDose(tokenize(r.text)))
    ) {
      const and = /\band\s*$/i.test(unmask(chunk.slice(reads[reads.indexOf(r) - 1]!.end, r.start)));
      told.set(owner, [...(told.get(owner) ?? []), `${and ? " and " : ", "}${sayingText(r.text)}`]);
      dropped.add(r);
    } else owner = null;
  }
  for (const [dose, words] of told) {
    const action = best(dose.part).actions[0] as Extract<AssistantAction, { type: "logDose" }>;
    const note = truncate(`${action.note ?? ""}${words.join("")}`.replace(/^(?:, | and )/, ""), 500);
    const readings = dose.part.readings.map((r) => {
      const a = r.actions[0];
      return a?.type === "logDose" && a.medicationId === action.medicationId
        ? { ...r, actions: [{ ...a, note }] }
        : r;
    });
    dose.part = { ...dose.part, readings };
  }
  return dropped;
};

/**
 * A piece without the part of one it opens with when that only says the dose before it again: "half a Lasix,
 * just the half Metformin was given" gives no half of metformin.
 */
const withoutRestatedPart = (piece: Candidate, before: ReadCandidate | undefined): Candidate => {
  const action = before && best(before.part).actions[0];
  const said =
    /^(?:just|only)\s+the\s+(half|quarter|third)\s+(?!(?:of|a|an|tab\w*|pill\w*|cap\w*|dose)\b)/i.exec(
      piece.text,
    );
  if (!said || action?.type !== "logDose" || !action.amount?.toLowerCase().startsWith(said[1]!.toLowerCase()))
    return piece;
  return { ...piece, text: piece.text.slice(said[0].length), start: piece.start + said[0].length };
};

/** Whether the word at `i` only names a medication (`names`), its amount, whose it is or its joining. */
const isPlainDoseWord = (tokens: readonly Token[], i: number, names?: (word: string) => boolean) => {
  const { w } = tokens[i]!;
  return (
    !!names?.(w) ||
    isNumberish(tokens, i) ||
    AMOUNT_UNITS.test(w) ||
    AMOUNT_LEADS.has(w) ||
    OWNER_LEADS.has(w) ||
    /^(?:together|both|or|to|maybe)$/.test(w) ||
    (!!names && /^(?:few|couple|each)$/.test(w)) ||
    STUCK.test(w)
  );
};

/**
 * The doses told with one before "and", "with" or "plus" and a dose whose time ends the line, given then too:
 * "gave metformin and lisinopril at 8". Not one with a time or a verb of its own, nor "then lisinopril at 8",
 * nor one with more told of it, which may say when: "gave metformin now and lisinopril at 8"; every word of the first must be one known to say no time.
 * Commas alone join a list of three or more ("gave metformin, metoprolol, lisinopril at 8"); of two the first may be now.
 */
const shareTime = (chunk: string, reads: readonly ReadCandidate[], context: QuickEntryContext) => {
  const theirs = namesMedicationWord(context);
  // A medicine the group doesn't have, told in the same list, shares the time too (`ReadCandidate.lead`).
  const withOther = reads.some((r) => r.lead);
  const names = (word: string) => theirs(word) || (withOther && !!context.isMedicine?.(word));
  const timeOf = (r: ReadCandidate) => {
    const action = best(r.part).actions[0];
    return r.lead && action && "occurredAt" in action ? action.occurredAt : doseTimeOf(r.part);
  };
  const isGiven = (r: ReadCandidate) => !!r.lead || best(r.part).actions[0]?.type === "logDose";
  // "lisinopril was given and metformin at 8": the first is told whole before the second.
  const isTold = (r: ReadCandidate) => {
    const first = tokenize(r.text);
    const name = first.findIndex((t) => names(t.w));
    return first.some((t, i) =>
      i < name
        ? DOSE_VERBS[t.w] === undefined &&
          (!DOSE_FILLER.has(t.w) || /^(?:just|at|on|in|for|with)$/.test(t.w)) &&
          !isPlainDoseWord(first, i, names)
        : !isPlainDoseWord(first, i, names) || Object.hasOwn(DOSE_VERBS, t.w),
    );
  };
  const wentOtherwise = (one: ReadCandidate, other: ReadCandidate) => {
    const [a, b] = [one, other].map((r) => best(r.part).actions[0]);
    return a?.type === "logDose" && b?.type === "logDose" && a.status !== b.status;
  };
  const medicationOf = (r: ReadCandidate) => {
    const action = best(r.part).actions[0];
    return action?.type === "logDose" ? action.medicationId : null;
  };
  const betweenAt = (k: number) => chunk.slice(reads[k - 1]!.end, reads[k]!.start);
  /** Whether the dose at `k` ends three or more told with commas alone, from the one that opens the list. */
  const endsList = (k: number) => {
    let from = k;
    const told = new Set([medicationOf(reads[k]!)]);
    while (from > 0 && /^\s*,\s*$/.test(betweenAt(from))) {
      const one = reads[from - 1]!;
      // One with a verb of its own opens the list: "gave metformin, gave metoprolol, lisinopril at 8".
      const next = tokenize(reads[from]!.text);
      if (from < k && next.some((t) => Object.hasOwn(DOSE_VERBS, t.w))) break;
      if (!isGiven(one) || wentOtherwise(one, reads[k]!) || saysTime(one.text) || isTold(one)) return false;
      // The same one again at one time would be read as one dose.
      const medication = medicationOf(one);
      if (medication && told.has(medication)) return false;
      told.add(medication);
      from--;
    }
    // "currently giving metformin, …": what stands before the first may say when.
    return k - from >= 2 && (from === 0 || isGiven(reads[from - 1]!));
  };
  const shared = new Set<ReadCandidate>();
  for (let k = reads.length - 1; k > 0; k--) {
    const piece = reads[k]!;
    const before = reads[k - 1]!;
    if (!isGiven(piece) || !isGiven(before) || wentOtherwise(before, piece)) continue;
    const between = betweenAt(k);
    // In "metformin, metoprolol and lisinopril at 8" the comma joins one to a list that shares its time.
    const linked =
      piece.joins ||
      /^\s*,?\s*(?:and|&|\+)\s*$/i.test(between) ||
      (/^\s*,\s*$/.test(between) && (shared.has(piece) || endsList(k)));
    if (!linked || saysTime(before.text) || timeOf(before) !== context.now.toISOString()) continue;
    const tokens = tokenize(piece.text);
    const words = tokens.map((t) => t.w);
    const own = findTime(words);
    // Nor "at 8am for swelling since Monday", whose day is the reason's.
    // Only a medication with its amount and the time: "and skippd lisinopril last night" tells its own story.
    const plain = tokens.every((_, i) => !!own?.used.has(i) || isPlainDoseWord(tokens, i, names));
    // "currently giving metformin and lisinopril at 8": what stands before the first may say when, too.
    if (k > 1 && !isGiven(reads[k - 2]!)) continue;
    if (!plain || isTold(before)) continue;
    const at = timeOf(piece);
    // "and at 8 lisinopril" is lisinopril's alone.
    if (own ? Math.min(...own.used) <= words.findIndex(names) : !shared.has(piece)) continue;
    if (!at) continue;
    before.part = retimed(before.part, new Date(at), context);
    shared.add(before);
  }
};

/**
 * One tablet for "gave her a Tylenol", where the usual is several and no other number is told with the dose, up to
 * the next thing logged: "gave a tylenol x2", "gave a tylenol, she took two" keep the usual.
 */
const oneTablet = (chunk: string, reads: readonly ReadCandidate[], context: QuickEntryContext) => {
  for (const [k, entry] of reads.entries()) {
    const action = best(entry.part).actions[0];
    if (action?.type !== "logDose" || !isSeveralTablets(action.amount)) continue;
    const next = reads.slice(k + 1).find((o) => !/^(?:note|symptom)$/.test(best(o.part).kind));
    const tokens = tokenize(chunk.slice(entry.start, next?.start));
    const words = tokens.map((t) => t.w);
    const time = findTime(words)?.used;
    const names = namesMedicationWord(context);
    if (
      !words.some(
        (w, i) => /^an?$/.test(w) && names(words[i + 1] ?? "") && !/^(?:dose|round)/.test(words[i + 2] ?? ""),
      ) ||
      words.some((w, i) => !time?.has(i) && (/\d/.test(w) || isNumberish(tokens, i)))
    )
      continue;
    entry.part = {
      ...entry.part,
      readings: entry.part.readings.map((r) => ({
        ...r,
        actions: r.actions.map((a) =>
          a.type === "logDose" && isSeveralTablets(a.amount)
            ? { ...a, amount: countedAmount("1", 1, a.amount) }
            : a,
        ),
      })),
    };
  }
};

/** Words that count a medication without a number: "a few tylenol", "a couple of tylenol". */
const VAGUE_COUNT =
  /\b(few|several|couple|handful)\s+(?:more\s+)?(?:of\s+)?(?:(?:the|her|his|my|their)\s+)?$/i;
/** A dose told with another after it, asking its amount where only "a few" counts it: "a few tylenol with 1 lisinopril". */
const askVagueCount = (entry: ReadCandidate, context: QuickEntryContext) => {
  const [dose] = entry.part.readings;
  const action = dose?.actions[0];
  if (action?.type !== "logDose" || action.status !== "given" || dose!.asksAmount) return;
  const at = entry.text.split(/\s+/).findIndex(namesMedicationWord(context));
  const said = VAGUE_COUNT.exec(`${entry.text.split(/\s+/).slice(0, at).join(" ")} `)?.[1];
  if (at < 0 || !said) return;
  const usual = context.medications.find((m) => m.id === action.medicationId)?.dose;
  entry.part = {
    ...entry.part,
    readings: [
      ...askedAmount(dose!, said, usual, `“${said}” is no number.`),
      ...entry.part.readings.slice(1),
    ],
  };
};

/** What may follow a medicine's name and its amount in the few words that say it was given: when, or with what. */
const AFTER_OTHER =
  /^(?:with|at|for|after|before|in|this|last|today|tonight|yesterday|earlier|too|also|now)$/;

/** Words of what is left or on its way, not of what was given: "tylenol now out of stock". */
const OF_STOCK =
  /\b(?:out of|stock|(?:re)?order\w*|refill\w*|(?:ran|runs?|running)\s+(?:\w+\s+)?(?:out|low)|from the pharmacy|(?:ready|waiting|available)\s+(?:at|for|to)\s+(?:the\s+)?(?:pharmacy|be picked|pick-?\s?up)|(?:for|to)\s+pick-?\s?up|at the pharmacy\s.*pick(?:ed)?-?\s?up|at the pharmacy,?\s+(?:(?:and|is|still|already|just)\s+)*(?:waiting(?!\s+(?:room|area|in|on|while))|ready)\b|pharmacy (?:has|had|is|was|called|says|said))\b/i;
/** What was done before or after it says when it was given, whatever its words: "tylenol before running errands". */
const BEFORE_OR_AFTER = /\b(?:before|after)\b.*/is;

/**
 * Whether a piece only names a medicine the lists know and the group doesn't have, from the word `from`, with whose
 * it is, its amount and when: "lisinopril with breakfast", "2 tylenol at 9"; not "tylenol refill ordered".
 */
const namesOtherMedicine = (text: string, context: QuickEntryContext, from = 0) => {
  const { isMedicine } = context;
  const tokens = tokenize(text);
  if (!isMedicine || kindCue(text) || text.endsWith("?") || tokens.some((t) => isNegating(t.w))) return false;
  if (OF_STOCK.test(text.replace(BEFORE_OR_AFTER, ""))) return false;
  if (
    tokens.slice(from).some((t) => Object.hasOwn(DOSE_VERBS, t.w)) ||
    mentionsMedication({ chunk: text }, context)
  )
    return false;
  let at = from;
  while (at < tokens.length && isPlainDoseWord(tokens, at)) at++;
  const length = [3, 2, 1].find(
    (count) =>
      at + count <= tokens.length &&
      isMedicine(
        rawOf(
          tokens,
          Array.from({ length: count }, (_, k) => at + k),
        ),
      ),
  );
  if (!length) return false;
  at += length;
  const time = findTime(tokens.map((t) => t.w))?.used;
  while (at < tokens.length && (isPlainDoseWord(tokens, at) || time?.has(at))) at++;
  return at === tokens.length || AFTER_OTHER.test(tokens[at]!.w);
};

/** Where the words that say a dose of `text` end, before the medicine's name: "She took" of "She took her lisinopril". */
const doseLead = (text: string, isName: (word: string) => boolean) => {
  const tokens = tokenize(text);
  const name = tokens.findIndex((t) => isName(t.w));
  const verbs = tokens
    .slice(0, Math.max(name, 0))
    .flatMap((t, k) => (Object.hasOwn(DOSE_VERBS, t.w) || GETTING_WORDS.has(t.w) ? [k] : []));
  const verb = verbs.at(-1) ?? -1;
  const after = verb < 0 ? undefined : tokenStarts(text, tokens)?.[verb + 1];
  return after === undefined ? null : text.slice(0, after).trimEnd();
};

/**
 * Whether a dose is only one more of the list a verb before it opens: its name, amount and time, and it went as the
 * one with the verb. Not "not metformin", "need metformin" or "metformin is out" after "Gave metoprolol,".
 */
const isInListOf = (first: ReadCandidate, one: ReadCandidate, context: QuickEntryContext) => {
  const [was, is] = [first, one].map((r) => best(r.part).actions[0]);
  if (was?.type === "logDose" && is?.type === "logDose" && was.status !== is.status) return false;
  const tokens = tokenize(one.text);
  const time = findTime(tokens.map((t) => t.w))?.used;
  const names = namesMedicationWord(context);
  return tokens.every((t, i) => time?.has(i) || t.w === "and" || isPlainDoseWord(tokens, i, names));
};

/**
 * A piece that only adds a medicine the group doesn't have to one said before it, "lisinopril with breakfast" after
 * "She took her metoprolol and": a note that keeps the words both were said with, given when the first was unless it
 * says when itself. Else null.
 */
const addedMedicine = (
  reads: readonly ReadCandidate[],
  piece: Candidate,
  chunk: string,
  context: QuickEntryContext,
): (ReadPart & { lead: string }) | null => {
  const entry = reads.at(-1);
  if (!entry || !namesOtherMedicine(piece.text, context)) return null;
  // The words are the nearest's in the list that has any: "She took her metoprolol, metformin and lisinopril".
  let lead: string | null = null;
  const passed: ReadCandidate[] = [];
  for (let k = reads.length - 1, next = piece; !lead; next = reads[k]!, k--) {
    const one = reads[k];
    if (!one || one.cued || (!one.lead && best(one.part).actions[0]?.type !== "logDose")) return null;
    const between = unmask(chunk.slice(one.end, next.start));
    if (!/^\s*,\s*$/.test(between) && !LIST_JOIN.test(between)) return null;
    lead = one.lead ?? doseLead(one.text, namesMedicationWord(context));
    // One with a verb after its name was told in its own way.
    if (!lead && saysDose(one.text, context)) return null;
    if (!lead) passed.push(one);
    else if (!passed.every((other) => isInListOf(one, other, context))) return null;
  }
  if (!lead) return null;
  const read = parsePart(`${lead} ${piece.text}`, context, null, { keepNote: true });
  const note = best(entry.part).actions[0];
  const at = note && "occurredAt" in note ? note.occurredAt : null;
  const part = at && !saysTime(piece.text) ? retimed(read.part, new Date(at), context) : read.part;
  return { ...read, part, lead };
};

/** The dose verbs that tell what happened, never what to do: "take lisinopril and metoprolol" may be a plan. */
const TOLD =
  /^(?:gave|given|took|taken|administered|skipped|missed|held|withheld|omitted|refused|declined|rejected)$/;
/**
 * A piece that says a medicine the group doesn't have was given or not, one theirs may be added to: "She took
 * lisinopril" before "and metoprolol". The words that say so, and the dose state they give; else null.
 */
const otherMedicine = (piece: Candidate, context: QuickEntryContext) => {
  const tokens = tokenize(piece.text);
  const verb = tokens.findIndex((t) => TOLD.test(t.w));
  if (verb < 0 || !tokens.slice(0, verb).every((t) => COMPLETION_SUBJECTS.has(withoutApostrophe(t.w))))
    return null;
  if (!namesOtherMedicine(piece.text, context, verb + 1)) return null;
  return { lead: rawOf(tokens, [...tokens.keys()].slice(0, verb + 1)), dose: DOSE_VERBS[tokens[verb]!.w]! };
};

const readChunk = (
  { chunk, candidates }: { chunk: string; candidates: Candidate[] },
  context: QuickEntryContext,
  previousDose: DoseStatus | null,
): { parts: QuickEntryPart[]; dose: DoseStatus | null } => {
  const pieces = candidates.flatMap((c, k) =>
    segments(
      c,
      context,
      candidates.slice(0, k).some((before) => saysDose(before.text, context)),
    ),
  );
  const reads: ReadCandidate[] = [];
  let previous = previousDose;
  // A state carried into the chunk was said (or all split).
  let saidBefore = previousDose !== null;
  for (const [k, whole] of pieces.entries()) {
    const piece = withoutRestatedPart(whole, reads.at(-1));
    const added = addedMedicine(reads, piece, chunk, context);
    if (added) {
      // One of theirs named after it was given or not as the first was: the dose state stands.
      reads.push({ ...piece, ...added, said: false, cued: false, before: previous });
      continue;
    }
    const asked = reads.length ? askLeftPart(reads.at(-1)!, piece, chunk, context) : null;
    if (asked?.own) reads[reads.length - 1] = asked.entry;
    const entry = reads.at(-1);
    const joined =
      entry &&
      !asked?.own &&
      (joinDetail(entry, piece, chunk, context, k === pieces.length - 1) ??
        asked?.entry ??
        joinDoseDetail(entry, piece, chunk, context) ??
        joinReason(entry, piece, chunk, context));
    if (joined) {
      reads[reads.length - 1] = joined;
      previous = doseStatusOf(joined.part);
      saidBefore = joined.said;
      continue;
    }
    const other = pieces.length > 1 ? otherMedicine(piece, context) : null;
    if (other) {
      const read = parsePart(piece.text, context, null, { keepNote: true });
      reads.push({ ...piece, ...read, lead: other.lead, said: false, cued: false, before: previous });
      previous = other.dose;
      saidBefore = true;
      continue;
    }
    const read = withTimeBefore(entry, piece, chunk, parsePart(piece.text, context, previous), context);
    const status = doseStatusOf(read.part);
    const said =
      status !== null &&
      (saysDose(piece.text, context) ||
        // "she said no to lisinopril": a refusal in its own words too.
        (status === "refused" && /\bsa(?:id|ys?|ying) no to\b/i.test(piece.text)) ||
        !!best(read.part).detailed ||
        (saidBefore && previous !== null));
    reads.push({ ...piece, ...read, said, cued: kindCue(piece.text) !== null, before: previous });
    previous = status;
    saidBefore = said;
  }
  for (const [k, r] of reads.entries()) if (r.joins && k > 0) askVagueCount(reads[k - 1]!, context);
  oneTablet(chunk, reads, context);
  shareTime(chunk, reads, context);
  takeBackBeside(chunk, reads, context);
  offerTakenBack(chunk, reads, context);
  // A clear symptom in prose is read again from its own words and lifted out (`proseSymptom`); when only
  // symptoms lift and chat is around them, every note piece is chat around them ("ok quick one im in the
  // car park lol, moms got the chills").
  const rambling = reads.some((r) => !r.cued && best(r.part).kind === "note" && writerChat(r.text));
  const prose = new Set<ReadCandidate>();
  if (reads.length > 1)
    for (const r of reads) {
      const symptom = proseSymptom(r, rambling, context);
      if (symptom) {
        r.part = { ...r.part, readings: [symptom, ...r.part.readings.filter((x) => x.kind === "note")] };
        prose.add(r);
      } else if (rambling) r.part = withoutLeads(r.part, context);
    }
  ratingAfter(reads, context);
  givenAfter(chunk, reads, context);
  const last = reads.at(-1);
  if (!last) return { parts: [], dose: previousDose };
  if (reads.length > 1 && opensEvent(reads[0]!) && reads.slice(1).every(joinsEvent))
    return { parts: [eventPart(chunk, reads, reads, context)], dose: null };
  // Beside a dose, chat ("ok bye", "lol") is no piece of the line at all, nor is the same dose named again
  // with no word of its own ("I gave her that sticky syrup, the lactulose"; not "…, sorry metformin given").
  if (reads.some((r) => doseKey(r) !== null)) {
    const seen = new Set<string>();
    for (const r of [...reads]) {
      const key = doseKey(r);
      const chat = !r.cued && best(r.part).kind === "note" && !sayingText(r.text);
      if (chat || (key !== null && seen.has(key) && !saysDose(r.text, context)))
        reads.splice(reads.indexOf(r), 1);
      if (key !== null) seen.add(key);
    }
  }
  const allClear = reads.every((r) => r.cued || best(r.part).kind !== "note");
  if (reads.length === 1 || allClear)
    return { parts: reads.map((r) => r.part), dose: doseStatusOf(last.part) };

  // A symptom said as a sentence of its own is lifted too when only lifted pieces come after it: words
  // after it may take it back ("Tingling in the right arm, um, no, not really").
  const lifted = new Set<ReadCandidate>();
  for (const r of [...reads].reverse()) {
    const bare = r.sentence && best(r.part).actions[0]?.type === "logSymptom";
    if (takenBackAfter(reads, reads.indexOf(r))) continue;
    if (isLifted(r) || (bare && lifted.size === reads.length - 1 - reads.indexOf(r))) lifted.add(r);
  }
  for (const r of prose) if (reads.includes(r)) lifted.add(r);
  const dropped = besideDose(chunk, reads, lifted, context);
  const notes = reads.filter((r) => !r.cued && best(r.part).kind === "note");
  // Beside a dose too: what tells of the dose has joined its note (`besideDose`).
  const symptomOf = (r: ReadCandidate) => best(r.part).actions[0]?.type === "logSymptom";
  // Around a lifted symptom only chat is dropped; a piece of care stays a note ("she didnt eat lunch").
  if (
    rambling &&
    [...lifted].some(symptomOf) &&
    [...lifted].every((r) => symptomOf(r) || doseKey(r) !== null)
  )
    for (const r of notes) {
      if (lifted.has(r)) continue;
      // The writer's own words right after asking for the rating are that exchange too ("so we did the
      // whole 0 to 10 thing, he rolled his eyes at me obviously").
      const before = reads[reads.indexOf(r) - 1];
      const exchange =
        !!before &&
        dropped.has(before) &&
        ratingAsked(before.text) &&
        writerChat(r.text) &&
        !CARE_WORDS.test(r.text);
      if (chatPiece(r.text) || exchange) dropped.add(r);
    }
  // Each lifted part, and each group of the rest where its part goes.
  const slots: (QuickEntryPart | ReadCandidate[])[] = [];
  const firstRest = reads.find((r) => !lifted.has(r) && !dropped.has(r));
  const byEvents = !!firstRest && opensEvent(firstRest);
  let group: ReadCandidate[] | null = null;
  for (const r of reads) {
    if (dropped.has(r)) continue;
    if (lifted.has(r)) slots.push(r.part);
    else if (group && !(byEvents && opensEvent(r))) group.push(r);
    else slots.push((group = [r]));
  }
  const parts = slots.map((slot) =>
    !Array.isArray(slot)
      ? slot
      : byEvents
        ? eventPart(chunk, slot, reads, context)
        : parsePart(textOf(chunk, slot, reads), context, null, { keepNote: true }).part,
  );
  return { parts, dose: last.said ? doseStatusOf(last.part) : null };
};

/** A part that logs nothing of its own: its best reading is a note, and nothing cues a kind. */
const addsNothing = (part: QuickEntryPart) => best(part).kind === "note" && kindCue(part.text) === null;

/** A sentence about someone, its own statement: "She slept.", "Her tylenol was at 8." */
const OWN_SUBJECT = new RegExp(
  String.raw`^(?:${[...CLAUSE_SUBJECTS, "her", "his", "my", "their", "our"].join("|")})(?:['’]\p{L}+)?(?![\p{L}\p{N}])`,
  "iu",
);

/** … and one that opens with who it is about: "Mom slept well.", not "Mom too." or "Mom had two", how much it was. */
const OWN_PERSON = new RegExp(
  String.raw`^(?:${THEIR_PEOPLE.join("|")})\s+(?!(?:and|or|too|also|only|again)(?![\p{L}\p{N}]))` +
    String.raw`(?!.*(?<![\p{L}\p{N}])(?:\d|one|two|three|four|five|half)(?!\p{L}))\p{L}`,
  "iu",
);

/** What a part's best reading logs: its kind, the medication, pass, vitals or providers it names, its status and time. */
const entryOf = (part: QuickEntryPart) => {
  const { kind, actions } = best(part);
  const a = actions[0];
  const names =
    a?.type === "logDose"
      ? [a.medicationId, a.status]
      : a?.type === "givePass"
        ? [a.passId]
        : a?.type === "logVital"
          ? a.readings.map((r) => r.type)
          : a?.type === "addEvent"
            ? a.providerIds
            : [];
  const at = a && "occurredAt" in a ? a.occurredAt : null;
  return JSON.stringify([kind, names, at]);
};

/** The entries parts log, notes aside. */
const logsOf = (parts: readonly QuickEntryPart[]) => parts.filter((p) => !addsNothing(p)).map(entryOf);

/** The most words a sentence that tells more of a log has: "With food.", "Both feet.", "6.". */
const DETAIL_WORDS = 3;

/**
 * Whether a sentence that logs nothing of its own (`read`) may be read with
 * the run before it: after a run of notes (one story), or when it is a short
 * detail, neither a statement about someone ("She slept.") nor what became of
 * a dose ("Skipped it."), so tells more of the run's entry ("With food.",
 * "6."). A longer one is a note of its own.
 */
const mayJoin = (
  run: readonly QuickEntryPart[],
  sentence: Sentence,
  read: readonly QuickEntryPart[],
  context: QuickEntryContext,
) =>
  read.every(addsNothing) &&
  (run.every(addsNothing) ||
    (!OWN_SUBJECT.test(sentence.chunk) &&
      // After one not given it may be why: "Skipped metformin. Mom was asleep."
      !(OWN_PERSON.test(sentence.chunk) && run.length > 0 && doseStatusOf(run.at(-1)!) === "given") &&
      !saysDose(sentence.chunk, context) &&
      !(opensNegated(sentence) && mentionsMedication(sentence, context)) &&
      tokenize(sentence.chunk).length <= DETAIL_WORDS));

/** Whether a sentence opens with a negation: "Never got lisinopril.", "Not really.", "Nope". */
const opensNegated = (sentence: Sentence) => {
  const first = tokenize(sentence.chunk)[0]?.w ?? "";
  return isNegating(first) || first === "nope";
};

/** Whether a sentence names one of the medications anywhere: "Never got lisinopril.", "Not tylenol". */
const mentionsMedication = (sentence: Pick<Sentence, "chunk">, context: QuickEntryContext) => {
  const tokens = tokenize(sentence.chunk);
  return (
    matchMedications(
      context,
      tokens,
      tokens.map((_, i) => i),
    ).length > 0
  );
};

/**
 * Whether a sentence only says no ("No.", "Not really.", "Nope", "No, not yet.", "Didn't."): it logs
 * nothing and opens with a negation. "No" before other words says no to them ("No side effects."), a detail;
 * a sentence naming a medication says no to that one ("Never got lisinopril."), not to the run before.
 */
const takesBack = (sentence: Sentence, read: readonly QuickEntryPart[], context: QuickEntryContext) => {
  const tokens = tokenize(sentence.chunk);
  const [first = "", second] = tokens.map((t) => t.w);
  return (
    read.every(addsNothing) &&
    tokens.length <= DETAIL_WORDS &&
    !mentionsMedication(sentence, context) &&
    (onlyDenies(sentence.chunk) ||
      (opensNegated(sentence) && (first !== "no" || second === undefined || isNegating(second))))
  );
};

/**
 * Whether reading a run with a sentence that logs nothing (`whole`) keeps the
 * run's parts (`run`): as many, logging the same entries in order at the same
 * times, only told more.
 */
const keepsLogs = (whole: readonly QuickEntryPart[], run: readonly QuickEntryPart[]) => {
  const [a, b] = [logsOf(whole), logsOf(run)];
  return whole.length === run.length && a.length === b.length && a.every((e, i) => e === b[i]);
};

/** Words that say a sentence is the same again: "refused metformin; also lisinopril", "same for lisinopril". */
const SAME_AGAIN = /(?<![\p{L}\p{N}])(?:also|too|either|as well|same (?:for|with))(?![\p{L}\p{N}])/iu;

/**
 * A short sentence that opens with a list's conjunction goes on with the list before it: "And lisinopril.",
 * "& 2 tabs of lisinopril". One that goes on with a subject is a clause of its own: "and that's her lactulose
 * all finished".
 */
const LIST_GOES_ON =
  /^\s*(?:(?:and|plus|or|nor)(?![\p{L}\p{N}])|[&+])(?!\s+(?:that|this|it|i|she|he|they|we|you|then|so)(?:['’]\p{L}+)?(?![\p{L}\p{N}]))(?:\s+[^\s]+){1,5}\s*$/iu;

/**
 * The dose state a sentence (`chunk`) takes from the one before, past a
 * semicolon, a new line or a full stop: a given one; a skipped or refused one
 * only when the sentence says it's the same again ("also", "too") or goes on
 * with a list's conjunction ("refused metformin\nand lisinopril"). Else a
 * medication named after it ("mom refused lisinopril; metformin") reads as given.
 */
const passedOn = (dose: DoseStatus | null, chunk: string) =>
  dose === "given" || SAME_AGAIN.test(chunk) || LIST_GOES_ON.test(chunk) ? dose : null;

/** A sentence's time when it says only that ("At 6am.", "Around noon."): its spec, else null. */
const onlyTime = (sentence: Sentence) => {
  const words = tokenize(sentence.chunk).map((t) => t.w);
  const time = findTime(words);
  return time && words.every((w, i) => time.used.has(i) || FILLER.has(w)) ? time.spec : null;
};

/** When a part's best reading happened: its dose's or pass's time, else null. */
const doseTimeOf = (part: QuickEntryPart | undefined) => {
  const a = part && best(part).actions[0];
  return a?.type === "logDose" || a?.type === "givePass" ? a.occurredAt : null;
};

/** A dose part given at `at` instead, its other readings as they were; `text` as typed, when it grew. */
const retimed = (part: QuickEntryPart, at: Date, context: QuickEntryContext, text = part.text) => {
  const timed = (r: QuickEntryReading): QuickEntryReading => {
    const a = r.actions[0];
    if (!a || !("occurredAt" in a) || ("allDay" in a && a.allDay)) return r;
    const warnings = r.warnings.filter((w) => w.message !== FUTURE_DATE_MESSAGE);
    return {
      ...r,
      actions: [{ ...a, occurredAt: at.toISOString() }],
      warnings: [...futureWarning(at, context), ...warnings],
    };
  };
  // The dose readings as read; the others (the note, an event) read again from the whole text, at `at`.
  const doses = part.readings.filter((r) => r.kind === "dose");
  const others = parsePart(text, context, null).part.readings.filter((r) => r.kind !== "dose");
  return { text, readings: [...doses, ...others].map(timed) };
};

/**
 * A sentence's parts with those that only add a dose to the one before it
 * in its hard chunk, saying it's the same again ("Lisinopril too.", "Also
 * the donepezil."), leading it and saying neither a dose verb (but in a
 * detail joined after a comma: "Lisinopril too, she took it") nor a day of
 * their own, given when that dose was (`at`): at their own clock time on its
 * day when they say one ("Lisinopril too, 6am"), unless that is still ahead.
 */
const carryTime = (parts: readonly QuickEntryPart[], at: string, context: QuickEntryContext) => {
  const timeIn = (text: string) => findTime(tokenize(text).map((t) => t.w))?.spec ?? null;
  // Its own words, then the details that joined it after commas ("Lisinopril too, 6am, she took it").
  const adds = (p: QuickEntryPart) => {
    const [own = "", ...details] = p.text.split(COMMA);
    const detailsAdd = details.every((d) => {
      const detail = doseDetailOf(d);
      return detail && (!detail.time || dayless(detail.time));
    });
    return (
      best(p).actions[0]?.type === "logDose" &&
      !saysDose(own, context) &&
      (!saysTime(own) || dayless(timeIn(own))) &&
      detailsAdd
    );
  };
  const lead = parts.findIndex((p) => !adds(p));
  const count = lead < 0 ? parts.length : lead;
  // A clock time of its own ("Lisinopril too, 6am") is on the day carried; one given when the dose before it
  // in its sentence was ("Lisinopril too, 6am and acetaminophen too") is given when that dose now is.
  let before: { was: string; now: string } | null = null;
  return parts.map((p, i) => {
    if (i >= count) return p;
    const was = doseTimeOf(p)!;
    const day = saysTime(p.text) ? onDayOf(at, was, context) : before && was === before.was ? before.now : at;
    before = { was, now: day ?? was };
    return day ? retimed(p, new Date(day), context) : p;
  });
};

/**
 * A run's parts with a sentence that is only a time (`spec`) setting the
 * time of the doses ending it that had none said (given now, no time in
 * their words), the last one's text told more (`more`); null when the run
 * ends in no such dose.
 */
const refineTime = (
  run: readonly QuickEntryPart[],
  spec: TimeSpec,
  more: string,
  context: QuickEntryContext,
) => {
  const untimed = (p: QuickEntryPart) =>
    best(p).actions[0]?.type === "logDose" &&
    doseTimeOf(p) === context.now.toISOString() &&
    !saysTime(p.text);
  let from = run.length;
  while (from > 0 && untimed(run[from - 1]!)) from--;
  if (from === run.length) return null;
  const at = timeOf(spec, context).past.at;
  return run.map((p, i) =>
    i < from ? p : retimed(p, at, context, i === run.length - 1 ? p.text + more : p.text),
  );
};

/** A word naming one of the group's medications, or the start of one's name ("lisin"). */
const namesMedicationWord = (context: QuickEntryContext) => (word: string) =>
  matchMedications(context, [{ raw: word, w: word }], [0]).length > 0;

/** Who a line of care is about, as it opens: "Mom walked …", "This morning she walked …", "My wife walked …". */
const ABOUT_THEM = new RegExp(
  String.raw`^(?:(?:this|in|the|at|on|today|yesterday|tonight|earlier|later|last|night|morning|afternoon|evening|after|before|breakfast|lunch|dinner|ok|so|um|and|then|my|our|\d[\d:]*(?:[ap]m)?|[ap]m)[\s,]+)*(?:she|he|${THEIR_PEOPLE.join("|")})(?![\p{L}\p{N}'’])(?!\s+(?:and|or|&)\s)`,
  "iu",
);
/** Words that say a thing didn't happen, may, is somebody's word, or was of another time or person. */
const NOT_PLAINLY =
  /(?<![\p{L}\p{N}])(?:no|not|never|none|nor|without|\p{L}+n['’]?t|if|unless|whether|can|could|may|might|will|would|should|when(?:ever)?|always|usually|often|sometimes|says?|said|tells?|told|thinks?|thought|asked|reports?|reported|denie[sd]|worr\p{L}+|afraid|last\s+(?:week|month|year|time)|ago|used\s+to|i|i['’]\p{L}+|im|ive|me|my|we|we['’]\p{L}+|us|our)(?![\p{L}\p{N}])/iu;
/**
 * The symptom stems that don't say how somebody was after something: nouns ("pain", "fever"), an injury ("got hurt"),
 * the cold ("chilly") and crying ("sob").
 */
const NOT_HOW_ONE_WAS = new Set<string>([
  "pain",
  "ache",
  "headache",
  "migraine",
  "rash",
  "insomnia",
  "fever",
  "tremor",
  "heartburn",
  "reflux",
  "low mood",
  "diarrh",
  "threw up",
  "burning",
  "hurt",
  "chill",
  "sob",
] satisfies (typeof SYMPTOM_STEMS)[number][]);
/** The other stems as words for how somebody was: "dizz" as "dizzy", "fatigu" as "fatigued", "itch" as "itching". */
const HOW_ONE_WAS = SYMPTOM_STEMS.filter((stem) => !NOT_HOW_ONE_WAS.has(stem))
  .map((stem) => (stem === "lightheaded" ? "light[- ]?headed" : stem.replaceAll(" ", "\\s+")))
  .join("|");
/** How the person was after what a line tells: "… and was dizzy after", "…, then she felt a bit nauseous". */
const WAS_AFTER = new RegExp(
  "(?:\\s*,\\s*(?:(?:and|but)\\s+)?(?:then\\s+)?|\\s+(?:and|but)\\s+(?:then\\s+)?|\\s+then\\s+)((?:she|he)\\s+)?" +
    "(?:was|felt|got|looked|seemed)\\s+" +
    "(?:(?:a\\s+(?:bit|little)|very|really|so|pretty|quite|super|extremely|slightly|kind\\s+of|kinda)\\s+)?" +
    // "was confusing", "was exhausting": how the thing was.
    `((?!(?:confus|exhaust|depress|agitat)ing)(?:${HOW_ONE_WAS})(?:y|e?d|ous|ated|ing)?)` +
    "(?:\\s+(?:right\\s+)?after(?:wards?)?)?\\s*[.!]*$",
  "iu",
);

/** Somebody else a line names, whom "she" or "he" after it may mean: a relative, a helper, a name within a sentence. */
const SOMEBODY_ELSE =
  /(?<![\p{L}\p{N}])(?:sister|brother|friend|neighbou?r|son|daughter|aunt|uncle|cousin|niece|nephew|roommate|visitor|nurse|aide|caregiver|helper|therapist|doctor|dr|grand(?:son|daughter|child))(?![\p{L}\p{N}])/iu;
const NAMED_WITHIN = /\p{Ll}[,;]?\s+\p{Lu}\p{Ll}/u;
/**
 * A place by its name, where somebody went or was: "walked to Target", "sat in Central Park"; not "talked to Ann",
 * "waved at Ann", "confided in Ann", "went to Ann's".
 */
const AT_A_PLACE = new RegExp(
  "(?<=(?<![\\p{L}\\p{N}])(?:" +
    "(?:walk\\p{L}*|went|go|drove|ran|rode|flew|travell?ed|hiked|jogged|strolled|got|been|trip)\\s+(?:back\\s+|over\\s+|down\\s+|up\\s+)?(?:to|into|around|through)" +
    "|(?<!(?<![\\p{L}\\p{N}])(?:confid|believ|trust|faith|interest|disappoint|delight)\\p{L}*\\s+)in|(?<!(?<![\\p{L}\\p{N}])(?:" +
    "look|wav|yell|smil|shout|laugh|star|glanc|scream|snap|swear|swore|curs|growl|hiss|bark|lash|point|nod|grin|frown" +
    "|scowl|mad|angry|upset|furious|annoyed)\\p{L}*\\s+(?:back\\s+|out\\s+)?)at" +
    ")\\s+(?:the\\s+)?)\\p{Lu}[\\p{L}\\p{N}&-]*(?:\\s+\\p{Lu}[\\p{L}\\p{N}&-]*)*(?!['’]s?)(?![\\p{L}\\p{N}])",
  "gu",
);
/** First names many have that are no town's or shop's: "walked to Ann" went to a person. */
const FIRST_NAMES = new Set(
  (
    "ann anna anne annie mary maria marie linda susan sue barbara betty helen ruth carol nancy karen lisa sarah sara " +
    "emily emma laura julie julia kate katie kathy cathy amy jane joan alice ellen megan rachel maggie debbie diane " +
    "donna sharon judy sophie ana john james jim bob robert bill william mike michael dave david tom thomas steve " +
    "mark paul peter joe george dan daniel matt matthew chris kevin brian eric jeff greg tim andrew ben sam harry " +
    "charlie luke adam nick tony frank fred jose juan carlos luis"
  ).split(" "),
);
/** Whether a name stands within a line, that of somebody else: not the one it opens with, nor a place's. */
const namesSomebody = (rest: string, context: QuickEntryContext) => {
  const people = new Set(
    [
      context.recipient ?? "",
      ...(context.members ?? []).map(({ name }) => name),
      ...context.providers.map(({ name }) => name),
    ].flatMap((name) => name.toLowerCase().split(/\s+/)),
  );
  return NAMED_WITHIN.test(
    rest
      .replace(ABOUT_THEM, (opening) => opening.toLowerCase())
      .replace(AT_A_PLACE, (place) =>
        FIRST_NAMES.has(place.toLowerCase()) ||
        place.split(/\s+/).some((word) => people.has(word.toLowerCase()))
          ? place
          : "there",
      ),
  );
};

/**
 * A note that ends in how the person was, and the symptom apart from it: "She walked to the mailbox and was dizzy
 * after" is the walk's note and Dizziness, no rating. Only a clause that says nothing more, of them alone, of this
 * time; else the note stays whole.
 */
const symptomApart = (part: QuickEntryPart, context: QuickEntryContext): QuickEntryPart[] => {
  const note = best(part).actions[0];
  if (!addsNothing(part) || note?.type !== "addNote") return [part];
  const said = WAS_AFTER.exec(part.text);
  const rest = said && part.text.slice(0, said.index).trim();
  if (!rest || tokenize(rest).length < 2) return [part];
  // "My wife" is who it is about, not the writer.
  const plain = rest.replace(/^((?:.*,\s*)?)(?:my|our)\s+/iu, "$1");
  const last = rest.split(/(?<=[.!?;])\s+/).at(-1)!;
  if (!ABOUT_THEM.test(rest) || !ABOUT_THEM.test(last) || NOT_PLAINLY.test(plain)) return [part];
  if (said[1] && (SOMEBODY_ELSE.test(rest) || namesSomebody(rest, context))) return [part];
  const felt = parsePart(said[2]!, context, null).part.readings.find(
    (r) => r.actions[0]?.type === "logSymptom",
  );
  const symptom = felt?.actions[0];
  const walked = parsePart(rest, context, null, { keepNote: true }).part;
  if (symptom?.type !== "logSymptom" || !addsNothing(walked)) return [part];
  const clause = part.text.slice(said.index).replace(/^[\s,]*(?:(?:and|but|then)\s+)*/iu, "");
  const whole = parsePart(clause, context, null).part;
  const own = {
    ...felt!,
    actions: [{ ...symptom, occurredAt: note.occurredAt }],
  } satisfies QuickEntryReading;
  return [walked, { ...whole, readings: [own, ...whole.readings.filter((r) => r.kind === "note")] }];
};

/** Whether a word is one for something felt ("nausea", "dizzy"). */
const namesSymptomWord = (word: string) =>
  SYMPTOM_STEMS.some((stem) => !stem.includes(" ") && word.startsWith(stem));

/** Where a part may open with a kind cue: after a mark, "and", "then", "&" or "+". */
const CUE_OPENING = /(?:[,.;!?\n]|\band\b|\bthen\b|[&+])\s*/gi;

/** A line's spans, each cued (from its cue to where the cue's part ends) or not. */
type Span = { from: number; to: number; cue?: ActionKind };

/**
 * A line cut where kind cues begin. A note or event goes on to its hard chunk's end, lab results to the line's,
 * a todo to its comma, and any other cue's part ("d: …") to the next soft cut.
 */
const spansOf = (text: string): Span[] => {
  const spans: Span[] = [];
  let plain = 0;
  const opening = new RegExp(CUE_OPENING.source, "gi");
  for (let at: number | null = 0; at !== null && at < text.length;) {
    const cue = kindCue(text.slice(at))?.kind;
    if (cue) {
      const ends =
        cue === "labResults" ? /$/g : WHOLE_CUES.has(cue) ? /[;\n]/g : cue === "todo" ? /[,;\n]/g : opening;
      ends.lastIndex = at + kindCue(text.slice(at))!.length;
      const to = ends.exec(text)?.index ?? text.length;
      if (at > plain) spans.push({ from: plain, to: at });
      spans.push({ from: at, to, cue });
      plain = to;
    }
    opening.lastIndex = Math.max(at + 1, plain);
    const next = opening.exec(text);
    at = next ? next.index + next[0].length : null;
  }
  if (plain < text.length) spans.push({ from: plain, to: text.length });
  return spans;
};

/** Where what's typed after a line's `labs:` or `lab:` starts, null in a line with none. */
export const labPartStart = (text: string): number | null => {
  const from = spansOf(text).find((span) => span.cue === "labResults")?.from;
  return from === undefined ? null : from + kindCue(text.slice(from))!.length;
};

/**
 * The line with its self-corrections settled ("pain 3 no sorry 4": pain 4), or null when one
 * can't be placed. A line opening with a note or event cue, or adding a medication or provider,
 * keeps its words. Elsewhere a correction is settled only within the stretch between two cued
 * parts, never across one: a note's, event's or todo's words are its own ("pain 3, n: sorry 4"),
 * and a dose, symptom or vital part later in the line that corrects itself leaves the line a note.
 */
const settledLine = (text: string, context: QuickEntryContext) => {
  const cue = kindCue(text)?.kind;
  if (WHOLE_CUES.has(cue) || keepsNewItemLine(text.trim())) return text;
  const isMedication = namesMedicationWord(context);
  const said: string[] = [];
  const settled: string[] = [];
  for (const { from, to, cue: kind } of spansOf(text)) {
    const words = text.slice(from, to);
    const plain = !kind || (from === 0 && kind !== "todo");
    const ownWords = WHOLE_CUES.has(kind) || kind === "todo";
    const own = ownWords ? words : settleCorrections(words, isMedication, namesSymptomWord);
    if (own === null || (!plain && own !== words)) return null;
    // "pain 3, d: metformin 10 mg, sorry 5": a correction reaching into the part before is a guess.
    const k = said.length;
    const reaches =
      !ownWords &&
      k > 0 &&
      settleCorrections(said[k - 1]! + words, isMedication, namesSymptomWord) !== settled[k - 1]! + own;
    if (reaches) return null;
    said.push(words);
    settled.push(own);
  }
  return settled.join("");
};

/** The whole line as one note and nothing else. */
const notePart = (text: string, context: QuickEntryContext): QuickEntryPart => {
  const { part } = parsePart(text, context, null, { keepNote: true });
  return { ...part, readings: part.readings.filter((r) => r.kind === "note") };
};

/**
 * Read a quick-entry line, its self-corrections settled first (`settledLine`). Each hard chunk is read a sentence at a time, the
 * dose state carried from sentence to sentence (`passedOn`). A sentence that may join the run
 * before it (`mayJoin`) is read with it when that keeps what each logs
 * (`keepsLogs`): a story stays one note, and "Metformin given. With food."
 * one dose. A story's note goes on into a next sentence's leading note. A
 * sentence that only adds a dose ("Lisinopril too.") is given when the dose
 * before was (`carryTime`), and one that is only a time ("At 6am.") sets the
 * time of the dose before when it had none said (`refineTime`), else it is
 * a note. Else a sentence is its own.
 * A story's sentences are checked a pair at a time and the story read once
 * at its end, so a long one stays near linear (the line is read as typed).
 * Every part has at least one reading (a note); nothing is saved.
 */
export const parseQuickEntry = (typed: string, context: QuickEntryContext): QuickEntryResult => {
  const text = settledLine(typed, context);
  if (text === null) return { parts: [notePart(typed.trim(), context)] };
  const parts: QuickEntryPart[] = [];
  let previousDose: DoseStatus | null = null;
  const namesMedication = (rest: string) => {
    const tokens = tokenize(rest).slice(0, 4);
    return matchMedications(
      context,
      tokens,
      tokens.map((_, i) => i),
    ).some((m) => m.used.includes(0));
  };
  for (const { chunk, sentences } of chunksOf(text, namesMedication, context.medications)) {
    // Runs of sentences read as one: where each starts, the dose state before it, its parts. A story
    // still to be read whole has `story`: where its last sentence starts, where it ends, and how many
    // parts its first sentence read as (each pair must read as many, as the whole would).
    type Group = {
      from: number;
      dose: DoseStatus | null;
      parts: QuickEntryPart[];
      story?: { last: number; to: number; count: number };
    };
    const groups: Group[] = [];
    const readAt = (from: number, to: number, dose: DoseStatus | null) => {
      const joined = chunk.slice(from, to);
      return readChunk({ chunk: joined, candidates: candidates(joined) }, context, dose);
    };
    /** A story's parts, read whole once; its sentences' own notes should the whole log something. */
    const settle = (group: Group) => {
      if (!group.story) return group.parts;
      const whole = readAt(group.from, group.story.to, group.dose).parts;
      return whole.every(addsNothing) ? whole : group.parts;
    };
    for (const [k, s] of sentences.entries()) {
      if (!s.candidates.length) continue;
      const into = passedOn(previousDose, s.chunk);
      const alone = readChunk(s, context, into);
      const group = groups.at(-1);
      const end = s.at + s.chunk.length;
      // The dose before in this hard chunk (parted by a full stop, "!" or "?"), when its status carries on
      // and the sentence says it's the same again ("Lisinopril too."): it was given then too.
      const doseAt = into && group && SAME_AGAIN.test(s.chunk) && doseTimeOf(group.parts.at(-1));
      const read = doseAt ? { ...alone, parts: carryTime(alone.parts, doseAt, context) } : alone;
      const timeOnly = group && !group.story && read.parts.every(addsNothing) ? onlyTime(s) : null;
      if (group && timeOnly) {
        // "Gave metformin. At 6am.": the time of a dose that had none; else the sentence is a note.
        const before = sentences[k - 1]!;
        const more = unmask(chunk.slice(before.at + before.chunk.length, s.at)) + s.chunk;
        const timed = refineTime(group.parts, timeOnly, more, context);
        if (timed) {
          group.parts = timed;
          continue;
        }
      }
      if (group && !group.story && takesBack(s, read.parts, context)) {
        // "metformin done. Not really.": a short "no" takes back what the run said; read together.
        const whole = readAt(group.from, end, group.dose);
        group.parts = whole.parts;
        previousDose = whole.dose;
        continue;
      }
      if (group && group.parts.every(addsNothing) && read.parts.every(addsNothing)) {
        // A story going on: the sentence before and this one must still read as notes together.
        const last = group.story?.last ?? group.from;
        const pair = readAt(last, end, group.dose);
        const count = group.story?.count ?? group.parts.length;
        if (pair.parts.every(addsNothing) && pair.parts.length === count) {
          group.parts = [...group.parts, ...read.parts];
          group.story = { last: s.at, to: end, count };
          previousDose = pair.dose;
          continue;
        }
      } else if (group && !timeOnly && mayJoin(group.parts, s, read.parts, context)) {
        const joined = chunk.slice(group.from, s.at + s.chunk.length);
        const whole = readChunk({ chunk: joined, candidates: candidates(joined) }, context, group.dose);
        if (keepsLogs(whole.parts, group.parts)) {
          group.parts = whole.parts;
          previousDose = whole.dose;
          continue;
        }
      }
      const [first, ...logs] = read.parts;
      if (group?.parts.every(addsNothing) && first && addsNothing(first)) {
        // A story going on into a sentence that logs: one note, its logs as read alone.
        const text = unmask(chunk.slice(group.from, s.at)) + first.text;
        group.parts = [parsePart(text, context, null, { keepNote: true }).part, ...logs];
        delete group.story;
        previousDose = read.dose;
        continue;
      }
      groups.push({ from: s.at, dose: into, parts: read.parts });
      previousDose = read.dose;
    }
    parts.push(...groups.flatMap(settle));
  }
  const told = takenBackLater(parts, context).flatMap((part) => symptomApart(part, context));
  return { parts: withListedMedicine(mergeVitals(told), text, context) };
};

/** A line that is one listed medicine the group lacks and nothing more, offered as one to add: no log is read in it. */
const withListedMedicine = (parts: QuickEntryPart[], line: string, context: QuickEntryContext) => {
  const [part] = parts;
  if (!context.newMedicines || parts.length !== 1 || part!.text !== line.trim()) return parts;
  const quiet = ["note", "event", "todo"];
  if (part!.readings.some((r) => r.newItem || (!quiet.includes(r.kind) && r.confidence >= 0.5))) return parts;
  const listed = readListedMedicine(line, context.newMedicines);
  if (!listed) return parts;
  const readings = [...part!.readings, newItemReading(listed.draft, listed.confidence)];
  return [{ ...part!, readings: readings.sort((a, b) => b.confidence - a.confidence) }];
};

/**
 * Parts with a dose refused or skipped after the same medication's given dose ("Gave metformin and
 * lisinopril. She said no to the lisinopril") as one dose, the later one, at the given one's time. One
 * with a time of its own, or on another day, is a dose of its own ("… yesterday. She refused lisinopril").
 */
const takenBackLater = (parts: readonly QuickEntryPart[], context: QuickEntryContext) => {
  const out = [...parts];
  for (let i = 1; i < out.length; i++) {
    const later = best(out[i]!).actions[0];
    if (later?.type !== "logDose" || later.status === "given") continue;
    let j = i - 1;
    for (; j >= 0; j--) {
      const a = best(out[j]!).actions[0];
      if (a?.type === "logDose" && a.medicationId === later.medicationId) break;
    }
    const given = j >= 0 ? best(out[j]!).actions[0] : undefined;
    if (given?.type !== "logDose" || given.status !== "given") continue;
    // Only a plain refusal after a plain giving of the medication puts it right: any other word ("second
    // dose", "again", "another", "the evening one") may name a dose of its own, so both stay. The giving may
    // say when.
    const plain = (text: string, timed: boolean) => {
      const tokens = tokenize(text.slice(kindCue(text)?.length ?? 0));
      const time = timed ? findTime(tokens.map((t) => t.w))?.used : undefined;
      return tokens.every(
        (t, k) =>
          time?.has(k) ||
          ["at", "on"].includes(t.w) ||
          DONE_WORDS.has(t.w) ||
          mayTakeBack(t.w) ||
          REFUSERS.has(t.w) ||
          OBJECT_LEADS.has(t.w) ||
          STANDS_FOR.has(t.w) ||
          matchMedications(context, [t], [0]).some((m) => m.item.id === later.medicationId),
      );
    };
    // The refusal says it in its own words (not a carried state: "Refused metformin, lisinopril"); a note
    // before it may hold them ("Another metformin refused", "not hungry, gave lisinopril, another lisinopril
    // refused": the rest of a mixed line is one note at its first piece's place), so both stay.
    if (
      !plain(out[i]!.text, false) ||
      !tokenize(out[i]!.text).some((t) => mayTakeBack(t.w)) ||
      !plain(out[j]!.text, true) ||
      out.slice(0, i).some(addsNothing)
    )
      continue;
    if (given.occurredAt !== later.occurredAt) {
      const day = (at: string) => localDate(at, context.timeZone);
      if (saysTime(out[i]!.text) || day(given.occurredAt) !== day(later.occurredAt)) continue;
      out[i] = retimed(out[i]!, new Date(given.occurredAt), context);
    }
    out.splice(j, 1);
    i--;
  }
  return out;
};
