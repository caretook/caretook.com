import type { QuickEntryContext } from "../../src/db/schema/assistant/quickEntry";

import { readdirSync, readFileSync } from "node:fs";
import { z } from "zod";
import { DOSE_STATUSES } from "../../src/db/schema/medications/medication";
import { VITAL_TYPES } from "../../src/db/schema/timeline/vitals";
import { localDate } from "../../src/domain/core/entryTiming";
import { localTime } from "../../src/domain/todos/todoRules";

// Jot's phrase lists: the made-up family every line is read for (the cast),
// the shape of a list, and loading them. An expected entry names people and
// things by their cast names, never ids. Everyone here is made up.

// ---------------------------------------------------------------------------
// The cast
// ---------------------------------------------------------------------------

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const TIME_ZONE = "America/Los_Angeles";
/** Thursday, Nov 19, 2026, 15:20 in Los Angeles. */
const NOW = new Date("2026-11-19T23:20:00Z");

export const CAST = {
  now: NOW,
  timeZone: TIME_ZONE,
  /** Now's day and clock time, as a list writes them. */
  today: localDate(NOW, TIME_ZONE),
  clock: localTime(NOW, TIME_ZONE).slice(0, 5),
  units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [
    { id: id(1), name: "Metformin", strength: "500 mg", dose: "1 tablet", directions: "With breakfast" },
    { id: id(2), name: "Lisinopril", strength: "10 mg", dose: "1 tablet", directions: null },
    {
      id: id(3),
      name: "Acetaminophen",
      strength: "500 mg",
      dose: "2 tablets",
      directions: "Tylenol, as needed for pain",
    },
    { id: id(4), name: "Atorvastatin", strength: "20 mg", dose: null, directions: "Lipitor, at bedtime" },
    { id: id(5), name: "Furosemide", strength: "40 mg", dose: "1 tablet", directions: "Lasix, for swelling" },
    { id: id(6), name: "Donepezil", strength: "5 mg", dose: null, directions: null },
    { id: id(7), name: "Lactulose", strength: null, dose: "15 ml", directions: "Syrup, after dinner" },
    { id: id(8), name: "Latanoprost", strength: "0.005%", dose: "1 drop", directions: "In each eye" },
  ],
  members: [
    { id: id(11), name: "Sam Rivera" },
    { id: id(12), name: "Jo Okafor" },
    { id: id(13), name: "Nina Patel" },
  ],
  providers: [
    { id: id(21), name: "Dr. Sandra Lee", type: "clinician" },
    { id: id(22), name: "Dr. Elena Alvarez", type: "clinician" },
    { id: id(23), name: "Riverside Dialysis", type: "practice", address: "12 River Rd" },
  ],
  passes: [
    { id: id(31), name: "Morning meds", time: "08:00", open: 2 },
    { id: id(32), name: "Noon meds", time: "12:00", open: 1 },
    { id: id(33), name: "Evening meds", time: "18:00", open: 2 },
    { id: id(34), name: "Bedtime meds", time: "21:00", open: 2 },
  ],
  symptoms: [
    "Pain",
    "Headache",
    "Nausea",
    "Dizziness",
    "Fatigue",
    "Shortness of breath",
    "Cough",
    "Swelling",
    "Confusion",
    "Trouble sleeping",
  ].map((name) => ({ name })),
} as const satisfies QuickEntryContext & Record<string, unknown>;

/** The cast as the parser is given it. */
export const CAST_CONTEXT: QuickEntryContext = {
  now: CAST.now,
  timeZone: CAST.timeZone,
  units: CAST.units,
  medications: CAST.medications,
  members: CAST.members,
  providers: CAST.providers,
  passes: CAST.passes,
  symptoms: CAST.symptoms,
};

/** The cast in plain words, for whoever writes a list. */
export const castBrief = () => {
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone: CAST.timeZone,
    dateStyle: "full",
    timeStyle: "short",
  }).format(CAST.now);
  const bullets = (lines: readonly string[]) => lines.map((line) => `- ${line}`).join("\n");
  return `It is now ${when}. The day is written ${CAST.today}, the time ${CAST.clock}.

The medications of the person being cared for:
${bullets(
  CAST.medications.map((m) =>
    [
      [m.name, m.strength].filter(Boolean).join(" "),
      m.dose ? `the usual amount is ${m.dose}` : "no usual amount is noted",
      ...(m.directions ? [`directions: "${m.directions}"`] : []),
    ].join("; "),
  ),
)}

The people who share the care: ${CAST.members.map((m) => m.name).join(", ")}.

The doctors and places of care: ${CAST.providers.map((p) => p.name).join(", ")}.

The daily medication rounds:
${bullets(CAST.passes.map((p) => `${p.name}, at ${p.time}`))}

Symptoms noted before, by these names: ${CAST.symptoms.map((s) => s.name).join(", ")}. Others can come up too.`;
};

// ---------------------------------------------------------------------------
// The format
// ---------------------------------------------------------------------------

/** When each part of a day starts and ends, in hours; a night ends the next morning. */
export const DAY_PARTS = {
  morning: [5, 12],
  afternoon: [12, 17],
  evening: [17, 21],
  night: [21, 29],
} as const;

const text = z.string().trim().min(1);
const day = z.iso.date();
const dayPart = z.enum(Object.keys(DAY_PARTS) as (keyof typeof DAY_PARTS)[]);
const namesOf = <const T extends readonly { name: string }[]>(rows: T) =>
  z.enum(rows.map((row) => row.name) as T[number]["name"][]);

const whenZSchema = z.union([
  z.literal("now"),
  z.strictObject({ day, at: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Give the time as HH:MM") }),
  z.strictObject({ day, part: dayPart }),
  z.strictObject({ day }),
]);
export type When = z.infer<typeof whenZSchema>;

export const entryZSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("dose"),
    medication: namesOf(CAST.medications),
    status: z.enum(DOSE_STATUSES),
    amount: text.optional(),
    note: text.optional(),
    time: whenZSchema,
  }),
  z.strictObject({
    kind: z.literal("symptom"),
    /** One right spelling, or several. */
    name: z.union([text, z.array(text).min(1)]),
    severity: z.int().min(0).max(10).optional(),
    note: text.optional(),
    time: whenZSchema,
  }),
  z.strictObject({
    kind: z.literal("todo"),
    title: text,
    for: namesOf(CAST.members).optional(),
    due: whenZSchema.optional(),
  }),
  z.strictObject({
    kind: z.literal("event"),
    title: text,
    place: text.optional(),
    provider: namesOf(CAST.providers).optional(),
    start: whenZSchema,
    end: whenZSchema.optional(),
  }),
  z.strictObject({ kind: z.literal("note"), text }),
  z.strictObject({
    kind: z.literal("vital"),
    /** By type, in the cast's units: `{ "bloodPressure": "130/85", "heartRate": "72" }`. */
    readings: z.partialRecord(z.enum(VITAL_TYPES), z.string()),
  }),
  z.strictObject({
    kind: z.literal("labs"),
    /** Each result as its entry shows it: "sodium 131 mmol/L, Low". */
    results: z.array(text).min(1),
    day,
  }),
  z.strictObject({ kind: z.literal("medTime"), which: namesOf(CAST.passes), time: whenZSchema }),
]);
export type Entry = z.infer<typeof entryZSchema>;

const sortedZSchema = z.discriminatedUnion("as", [
  z.strictObject({ as: z.literal("bug"), item: z.string().regex(/^B-\d+$/, "Name a backlog item: B-123") }),
  z.strictObject({ as: z.literal("exception"), why: text, accept: z.array(entryZSchema).min(1) }),
  z.strictObject({ as: z.literal("question"), ask: text }),
]);
/** How a failure was sorted: a known bug, a second reading that is fine too, or a question for a person. */
export type Sorted = z.infer<typeof sortedZSchema>;

const phraseZSchema = z
  .strictObject({
    /** Never changes: pinned combinations and reports name it. */
    id: text,
    line: text,
    persona: text.optional(),
    style: text.optional(),
    /** The fields the line says, as its list's grid names them. */
    cell: text.optional(),
    expected: z.array(entryZSchema).min(1),
    reviewed: z.literal(true).optional(),
    sorted: sortedZSchema.optional(),
  })
  .refine((p) => !p.reviewed || p.sorted?.as !== "question", {
    path: ["reviewed"],
    message: "A line sorted as a question can't be marked reviewed",
  });
export type Phrase = z.infer<typeof phraseZSchema>;

const listZSchema = z
  .strictObject({
    name: text,
    /** What its lines record; `known` holds reported misreadings of any kind. */
    kind: z.enum(["dose", "symptom", "known"]),
    voice: z.enum(["typed", "dictated"]),
    version: z.int().min(1),
    date: day,
    /** What its writer was told. */
    prompt: text,
    phrases: z.array(phraseZSchema).min(1),
  })
  .superRefine((list, ctx) => {
    if (list.kind === "known") return;
    list.phrases.forEach((phrase, i) => {
      for (const key of ["persona", "style", "cell"] as const)
        if (!phrase[key])
          ctx.addIssue({ code: "custom", path: ["phrases", i, key], message: `Give the ${key}` });
    });
  });
export type JotList = z.infer<typeof listZSchema>;

/** What can stand between two phrases of a voice. */
export const SEPARATORS = {
  typed: [", ", "; ", " and ", ". ", " + ", "\n"],
  dictated: [" and ", " then ", ", ", ". ", " "],
} as const satisfies Record<JotList["voice"], readonly string[]>;

/** A combination whose failure was sorted: its phrases by id, in order, and what stands between them. */
const pinnedZSchema = z.array(
  z
    .strictObject({
      phrases: z.array(text).min(2).max(4),
      separators: z.array(z.string()),
      sorted: sortedZSchema,
    })
    .refine((pin) => pin.separators.length === pin.phrases.length - 1, {
      path: ["separators"],
      message: "Give one separator between each two phrases",
    }),
);
/** A pinned combination with its phrases looked up. */
export type Pinned = {
  voice: JotList["voice"];
  phrases: Phrase[];
  separators: string[];
  sorted: Sorted;
};

/** The format in plain words, for whoever writes a list of doses or symptoms. */
export const formatBrief = () => `Write a JSON array of phrases. A phrase is:

{
  "id": "a short id, different for every phrase",
  "line": "what the person types or says",
  "persona": "who is speaking",
  "style": "how they put it",
  "cell": "which things the line says",
  "expected": [the entries a person would expect to see saved]
}

An entry is a dose or a symptom. Leave out what the line doesn't say.

Dose: { "kind": "dose", "medication": a name from the list above, spelled as there,
  "status": ${DOSE_STATUSES.map((s) => `"${s}"`).join(" or ")}, "amount": "2 tablets", "note": "anything else worth keeping", "time": a time }

Symptom: { "kind": "symptom", "name": "Headache", or ["Headache", "Head pain"] when several names are right,
  "severity": a whole number from 0 to 10, "note": "anything else worth keeping", "time": a time }

A time is one of these, and every entry has one:
- "now", when the line says no time;
- { "day": "${CAST.today}", "at": "08:00" }, a day and a 24-hour time;
- { "day": "${CAST.today}", "part": "morning" }, when only a part of the day is said: ${Object.entries(
  DAY_PARTS,
)
  .map(([part, [from, to]]) => `${part} is ${from}:00 to ${to % 24}:00`)
  .join(", ")}. A night belongs to the day it starts on;
- { "day": "${CAST.today}" }, when only a day is said.`;

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

/** A line without case, spaces and punctuation: what makes two lines the same one. */
const lineKey = (line: string) => line.toLocaleLowerCase("en-US").replace(/[\s\p{P}]+/gu, "");

/**
 * The lists in `files`, or an error naming everything wrong with them. An id
 * is used once in all the lists. A line is used once in a voice: the two
 * voices are measured apart, so both may say "gave metformin". A known
 * misreading can be one of punctuation alone ("to-do" with another dash), so
 * a `known` list's lines only have to differ as typed, among themselves.
 */
export const checkLists = (files: readonly { file: string; data: unknown }[]): JotList[] => {
  const problems: string[] = [];
  const lists: JotList[] = [];
  const ids = new Set<string>();
  const lines = new Map<string, string>();
  for (const { file, data } of files) {
    const parsed = listZSchema.safeParse(data);
    if (!parsed.success) {
      problems.push(`${file}: ${z.prettifyError(parsed.error)}`);
      continue;
    }
    const list = parsed.data;
    if (file !== `${list.name}.json`) problems.push(`${file}: its name is "${list.name}"`);
    for (const phrase of list.phrases) {
      if (ids.has(phrase.id)) problems.push(`${file}: the id ${phrase.id} is used twice`);
      ids.add(phrase.id);
      const key =
        list.kind === "known" ? `${list.name}:${phrase.line}` : `${list.voice}:${lineKey(phrase.line)}`;
      const same = lines.get(key);
      if (same) problems.push(`${file}: ${phrase.id} is the same line as ${same}`);
      else lines.set(key, phrase.id);
    }
    lists.push(list);
  }
  if (problems.length) throw new Error(problems.join("\n"));
  return lists;
};

/** The pinned combinations in `data`, or an error naming everything wrong with them. */
export const checkPinned = (data: unknown, lists: readonly JotList[]): Pinned[] => {
  const parsed = pinnedZSchema.safeParse(data);
  if (!parsed.success) throw new Error(`pinned.json: ${z.prettifyError(parsed.error)}`);
  const known = new Map(
    lists.flatMap((list) => list.phrases.map((phrase) => [phrase.id, { phrase, voice: list.voice }])),
  );
  const problems: string[] = [];
  const seen = new Set<string>();
  const pins = parsed.data.flatMap(({ phrases: ids, separators, sorted }): Pinned[] => {
    const name = ids.join(" + ");
    const found = ids.flatMap((id) => {
      const phrase = known.get(id);
      if (!phrase) problems.push(`${name}: no list has the id ${id}`);
      return phrase ? [phrase] : [];
    });
    const [first] = found;
    if (!first || found.length < ids.length) return [];
    const { voice } = first;
    if (found.some((f) => f.voice !== voice)) problems.push(`${name}: its phrases are of two voices`);
    for (const separator of separators)
      if (!(SEPARATORS[voice] as readonly string[]).includes(separator))
        problems.push(`${name}: ${JSON.stringify(separator)} isn't a ${voice} separator`);
    const key = JSON.stringify([ids, separators]);
    if (seen.has(key)) problems.push(`${name}: pinned twice`);
    seen.add(key);
    return [{ voice, phrases: found.map((f) => f.phrase), separators, sorted }];
  });
  if (problems.length) throw new Error(problems.map((problem) => `pinned.json: ${problem}`).join("\n"));
  return pins;
};

const readJson = (file: string, folder: URL): unknown => {
  try {
    return JSON.parse(readFileSync(new URL(file, folder), "utf8"));
  } catch (error) {
    throw new Error(`${file}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
};

/** Every list in `folder`. */
export const loadLists = (folder = new URL("./lists/", import.meta.url)): JotList[] =>
  checkLists(
    readdirSync(folder)
      .filter((file) => file.endsWith(".json"))
      .sort()
      .map((file) => ({ file, data: readJson(file, folder) })),
  );

/** The pinned combinations, their phrases looked up in `lists`: all of them, or an id would look unknown. */
export const loadPinned = (lists: readonly JotList[]): Pinned[] =>
  checkPinned(readJson("pinned.json", new URL("./", import.meta.url)), lists);
