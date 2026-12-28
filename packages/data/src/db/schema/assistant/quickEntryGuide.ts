import type { DoseStatus } from "../medications/medication";
import type { Measure, VitalType } from "../timeline/vitals";
import type { ActionKind } from "./assistantActions";
import type { QuickEntryContext, QuickEntryKind } from "./quickEntry";
import type { QuickEntryPage } from "../../../domain/assistant/quickEntryGoTo";
import type { VocabularyRole } from "../../../domain/assistant/quickEntryVocabulary";

import { NEW_TAB_PHRASES, QUICK_ENTRY_PAGES } from "../../../domain/assistant/quickEntryGoTo";
import { UNIT_WORDS, VITAL_WORDS } from "../../../domain/assistant/quickEntryVitalWords";
import { NUTRITION_UNITS } from "../../../domain/assistant/quickEntryNutritionWords";
import { QUICK_ENTRY_VOCABULARY } from "../../../domain/assistant/quickEntryVocabulary";
import { UNIT_OPTIONS, VITAL_TYPES, VITALS } from "../timeline/vitals";
import { DOSE_VERBS, PREFIXES, SYMPTOM_STEMS } from "./quickEntry";

// What quick entry understands, for people: example lines by kind (the cheat
// sheet) and every word it knows (the words). The words are computed from the
// parser's own tables and the titles are records over its kinds, roles, stems
// and pages, so one added there fails typecheck or a test until it is here.
// No page holds its own list. Pure and client-safe; English only.

// ---------------------------------------------------------------------------
// The cheat sheet
// ---------------------------------------------------------------------------

export type GuideExample = {
  /** What to type. */
  line: string;
  /** What it does, in a few words. */
  says: string;
  /** The kind each of its parts leads with, or that the whole line is a command. */
  reads: readonly QuickEntryKind[] | "command";
};

export type GuideSection = { id: string; title: string; examples: readonly GuideExample[] };

/** The examples by kind, in the order they show. */
const KIND_SECTIONS: Record<QuickEntryKind, Omit<GuideSection, "id">> = {
  vital: {
    title: "Vitals",
    examples: [
      { line: "bp 130/85 hr 72", says: "Blood pressure and heart rate", reads: ["vital"] },
      { line: "temp 37.4 C", says: "A temperature, in the unit you type", reads: ["vital"] },
      { line: "sugar 142 before breakfast", says: "Blood sugar, with a note", reads: ["vital"] },
      { line: "o2 96%", says: "Oxygen", reads: ["vital"] },
      { line: "weight 154 lb", says: "Weight", reads: ["vital"] },
    ],
  },
  nutrition: {
    title: "Nutrition",
    examples: [
      { line: "ate half lunch", says: "Food, and how much was eaten", reads: ["nutrition"] },
      { line: "drank 8 oz water", says: "A drink, in the unit you type", reads: ["nutrition"] },
      { line: "ate all of dinner 600 kcal", says: "Food with its calories", reads: ["nutrition"] },
    ],
  },
  symptom: {
    title: "Symptoms",
    examples: [
      { line: "pain 4 left knee", says: "A symptom, how bad from 0 to 10, and where", reads: ["symptom"] },
      { line: "headache yesterday 8pm", says: "A symptom that happened earlier", reads: ["symptom"] },
    ],
  },
  dose: {
    title: "Medications",
    examples: [
      { line: "gave metformin", says: "A dose given now", reads: ["dose"] },
      { line: "gave tylenol at 2pm", says: "A dose given earlier", reads: ["dose"] },
      { line: "skipped metformin", says: "A dose skipped", reads: ["dose"] },
      { line: "refused metformin", says: "A dose refused", reads: ["dose"] },
      { line: "gave evening meds", says: "Everything still to give in that med time", reads: ["dose"] },
    ],
  },
  note: {
    title: "Notes",
    examples: [
      { line: "slept well", says: "Anything else you type is a note", reads: ["note"] },
      {
        line: "n: slept well, ate half of breakfast",
        says: "Always one note, commas and all",
        reads: ["note"],
      },
    ],
  },
  event: {
    title: "Events",
    examples: [
      { line: "Dr Lee Friday 2pm", says: "A visit with a contact", reads: ["event"] },
      { line: "e: PT Tuesday 10am", says: "Always an event", reads: ["event"] },
    ],
  },
  todo: {
    title: "To-dos",
    examples: [
      { line: "to-do call pharmacy tomorrow", says: "A to-do with a due day", reads: ["todo"] },
      { line: "to-do water plants every Monday", says: "A to-do that repeats", reads: ["todo"] },
      {
        line: "to-do pick up meds for Sam tomorrow",
        says: "A to-do for someone in the group",
        reads: ["todo"],
      },
    ],
  },
  labResults: {
    title: "Lab results",
    examples: [
      {
        line: "labs: sodium 131, potassium 4.1",
        says: "One entry with each result, today unless you say when",
        reads: ["labResults"],
      },
      {
        line: "labs: a1c 7.1 %, vitamin D 28 low yesterday",
        says: "With a unit, and high or low, where you type them",
        reads: ["labResults"],
      },
    ],
  },
  medication: {
    title: "New medications",
    examples: [
      {
        line: "new med lisinopril 10 mg tablet",
        says: "Opens a new medication, filled in",
        reads: ["medication"],
      },
    ],
  },
  provider: {
    title: "New contacts",
    examples: [
      {
        line: "add contact Dr Kim cardiology 555-0100",
        says: "Opens a new contact, filled in",
        reads: ["provider"],
      },
    ],
  },
};

export const QUICK_ENTRY_CHEAT_SHEET: readonly GuideSection[] = [
  ...Object.entries(KIND_SECTIONS).map(([id, section]) => ({ id, ...section })),
  {
    id: "times",
    title: "Times",
    examples: [
      { line: "bp 130/85 this morning", says: "Say when, and it goes at that time", reads: ["vital"] },
    ],
  },
  {
    id: "several",
    title: "Several at once",
    examples: [
      {
        line: "gave metformin at 8am, bp 130/85, slept well",
        says: "Each clear log splits off; the rest stays one note",
        reads: ["dose", "vital", "note"],
      },
      { line: "bp 130/85 & gave metformin", says: "“&”, “and” and “+” split too", reads: ["vital", "dose"] },
      {
        line: "bp 130/85 gave metformin pain 4",
        says: "No comma needed between logs",
        reads: ["vital", "dose", "symptom"],
      },
      { line: "had soup, crackers and tea", says: "Commas in a note keep it whole", reads: ["note"] },
    ],
  },
  {
    id: "commands",
    title: "Commands",
    examples: [
      { line: "go to meds", says: "Opens a page", reads: "command" },
      { line: "go to last tuesday", says: "Opens the timeline on a day", reads: "command" },
      { line: "planner in a new tab", says: "Opens a page in a new tab", reads: "command" },
      {
        line: "help",
        says: 'Opens this page, and so does "what can I say" or "what can you do"',
        reads: "command",
      },
    ],
  },
];

/** The fictional names the examples use, for the test that reads every line; nothing else needs it. */
export const QUICK_ENTRY_GUIDE_CONTEXT: Omit<QuickEntryContext, "now"> = {
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [
    { id: "11111111-1111-4111-8111-111111111111", name: "Metformin", strength: "500 mg", dose: "1 tablet" },
    { id: "22222222-2222-4222-8222-222222222222", name: "Tylenol", strength: "500 mg", dose: "1 tablet" },
  ],
  providers: [{ id: "33333333-3333-4333-8333-333333333333", name: "Dr. Sandra Lee", type: "clinician" }],
  passes: [{ id: "44444444-4444-4444-8444-444444444444", name: "Evening", time: "20:00", open: 2 }],
  members: [{ id: "55555555-5555-4555-8555-555555555555", name: "Sam Rivera" }],
};

// ---------------------------------------------------------------------------
// The words
// ---------------------------------------------------------------------------

export type GuideWordGroup = { id: string; title: string; words: readonly string[] };

/** `Object.entries`, its keys typed, for the records below (each names every key). */
const entriesOf = <K extends string, V>(record: Record<K, V>) => Object.entries(record) as [K, V][];

const PREFIX_TITLES: Record<ActionKind, string> = {
  vital: "Starts a vital",
  nutrition: "Starts a food or drink",
  symptom: "Starts a symptom",
  dose: "Starts a dose",
  note: "Starts a note",
  event: "Starts an event",
  todo: "Starts a to-do",
  labResults: "Starts lab results",
};

const MEASURE_TITLES: Record<Measure, string> = {
  temperature: "Temperature units",
  weight: "Weight units",
  glucose: "Blood sugar units",
  volume: "Volume units",
  energy: "Energy units",
};

const DOSE_TITLES: Record<DoseStatus, string> = {
  given: "A dose given",
  skipped: "A dose skipped",
  refused: "A dose refused",
};

/** The parser's symptom words are stems ("dizz"): each as a whole word to show. */
const SYMPTOM_STEM_WORDS: Record<(typeof SYMPTOM_STEMS)[number], string> = {
  pain: "pain",
  ache: "aches",
  achy: "achy",
  aching: "aching",
  sore: "sore",
  hurt: "hurts",
  dizz: "dizzy",
  lightheaded: "lightheaded",
  faint: "faint",
  nause: "nausea",
  vomit: "vomiting",
  "threw up": "threw up",
  headache: "headache",
  migraine: "migraine",
  cough: "cough",
  tired: "tired",
  fatigu: "fatigue",
  exhaust: "exhausted",
  weak: "weak",
  confus: "confused",
  disoriented: "disoriented",
  anxi: "anxious",
  agitat: "agitated",
  restless: "restless",
  constipat: "constipated",
  diarrh: "diarrhea",
  itch: "itchy",
  rash: "rash",
  swell: "swelling",
  swollen: "swollen",
  chill: "chills",
  cramp: "cramps",
  bloat: "bloated",
  insomnia: "insomnia",
  numb: "numb",
  tingl: "tingling",
  wheez: "wheezing",
  breathless: "breathless",
  "short of breath": "short of breath",
  sob: "sob",
  fever: "fever",
  feverish: "feverish",
  sweat: "sweating",
  shak: "shaky",
  tremor: "tremor",
  heartburn: "heartburn",
  reflux: "reflux",
  depress: "depressed",
  "low mood": "low mood",
  sad: "sad",
  tearful: "tearful",
  hallucinat: "hallucinating",
  drows: "drowsy",
  sleepy: "sleepy",
  lethargic: "lethargic",
  groggy: "groggy",
  unwell: "unwell",
  sick: "sick",
  stiff: "stiff",
  burning: "burning",
  bleed: "bleeding",
  bruis: "bruise",
};

const ROLE_TITLES: Record<VocabularyRole, string> = {
  symptomIncident: "Incidents logged as symptoms",
  noteIncident: "Incidents kept as notes",
  visitVerb: "A visit that happened",
  contactVerb: "Getting in touch with someone",
  appointmentWord: "An event ahead",
  requestVerb: "Something to do, at the start",
  requestLead: "A request, at the start",
  reportWord: "Telling what happened",
  newMedication: "Adding a medication",
  newProvider: "Adding a contact",
  repeatWord: "A to-do that repeats",
};

const PAGE_TITLES: Record<QuickEntryPage, string> = {
  timeline: "Go to the timeline",
  todos: "Go to to-dos",
  planner: "Go to the planner",
  medications: "Go to medications",
  medicationSchedule: "Go to the medication schedule",
  providers: "Go to contacts",
  carePeriods: "Go to care periods",
  profile: "Go to the profile",
  allergies: "Go to allergies",
  settings: "Go to settings",
  members: "Go to members",
  tags: "Go to tags",
  search: "Go to search",
  cheatSheet: "Go to the cheat sheet",
  words: "Go to the words",
};

/** A letter is a prefix only with its colon ("n:"), and so is "labs:"; another kind word needs none. */
const prefixText = (prefix: string) =>
  prefix.length === 1 || PREFIXES[prefix] === "labResults" ? `${prefix}:` : prefix;

const measures = Object.keys(UNIT_OPTIONS) as Measure[];

/** Whether a unit word measures `key`: its measure, or a vital with fixed units. */
const isUnitOf = (word: string, key: Measure | VitalType) => {
  const unit = UNIT_WORDS[word]!;
  return "fixed" in unit ? unit.fixed.some((type) => type === key) : unit.measure === key;
};
/** A measure's unit words: the vitals' and a food's or drink's, each once. */
const unitsOf = (key: Measure | VitalType) => [
  ...new Set([
    ...Object.keys(UNIT_WORDS).filter((word) => isUnitOf(word, key)),
    ...Object.entries(NUTRITION_UNITS)
      .filter(([, unit]) => unit.measure === key)
      .map(([word]) => word),
  ]),
];

/** Every word quick entry knows, by what it does. Times and repeats have no word table: they are examples. */
export const QUICK_ENTRY_WORDS: readonly GuideWordGroup[] = [
  ...entriesOf(PREFIX_TITLES).map(([kind, title]) => ({
    id: `prefix-${kind}`,
    title,
    words: entriesOf(PREFIXES)
      .filter(([, of]) => of === kind)
      .map(([prefix]) => prefixText(prefix)),
  })),
  ...VITAL_TYPES.map((type) => ({
    id: `vital-${type}`,
    title: VITALS[type].label,
    words: VITAL_WORDS.filter(([, of]) => of === type).map(([words]) => words.join(" ")),
  })),
  // A measure with no unit words has no group.
  ...measures
    .filter((measure) => unitsOf(measure).length > 0)
    .map((measure) => ({
      id: `unit-${measure}`,
      title: MEASURE_TITLES[measure],
      words: unitsOf(measure),
    })),
  // Vitals in one fixed unit; temperature's degrees are with its measure.
  ...VITAL_TYPES.filter((type) => !measures.some((m) => m === type) && unitsOf(type).length > 0).map(
    (type) => ({ id: `unit-${type}`, title: `${VITALS[type].label} units`, words: unitsOf(type) }),
  ),
  ...entriesOf(DOSE_TITLES).map(([status, title]) => ({
    id: `dose-${status}`,
    title,
    words: Object.keys(DOSE_VERBS).filter((verb) => DOSE_VERBS[verb] === status),
  })),
  { id: "symptoms", title: "Symptoms", words: SYMPTOM_STEMS.map((stem) => SYMPTOM_STEM_WORDS[stem]) },
  ...entriesOf(ROLE_TITLES).map(([role, title]) => ({
    id: `role-${role}`,
    title,
    words: QUICK_ENTRY_VOCABULARY.filter((row) => row.role === role).map((row) => row.phrase),
  })),
  ...entriesOf(PAGE_TITLES).map(([page, title]) => ({
    id: `page-${page}`,
    title,
    words: QUICK_ENTRY_PAGES.filter((row) => row.page === page).map((row) => row.phrase),
  })),
  { id: "newTab", title: "In a new tab", words: NEW_TAB_PHRASES.map((row) => row.phrase) },
];
