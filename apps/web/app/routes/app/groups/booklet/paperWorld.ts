import type { Fixture } from "../../../../../test/fixtures";

import {
  allergy,
  at,
  condition,
  contactShare,
  entryTodo,
  fx,
  hoursAgo,
  medicationPass,
  newId,
  pgJson,
  recipientDetails,
  recipientHome,
  recipientHomeAddress,
  TEST_USER,
  todo,
} from "../../../../../test/fixtures";

// Made-up groups to print the whole booklet from: a short one, whose every page has room to spare, one as a
// family keeps it, and a long one, whose every list runs past a sheet.

export type PaperGroup = "short" | "family" | "long";

/** How many of each thing a group has. */
const COUNTS = {
  short: { medications: 2, allergies: 1, conditions: 1, labs: 3, people: 1, places: 2, events: 2, todos: 3 },
  family: {
    medications: 16,
    allergies: 4,
    conditions: 4,
    labs: 24,
    people: 3,
    places: 8,
    events: 6,
    todos: 7,
  },
  long: {
    medications: 40,
    allergies: 12,
    conditions: 10,
    labs: 60,
    people: 12,
    places: 44,
    events: 24,
    todos: 24,
  },
} as const satisfies Record<PaperGroup, Record<string, number>>;

const MEDICATIONS = [
  ["Lisinopril", "10 mg", "Blood pressure", null, ["morning"]],
  ["Metformin", "500 mg", "Diabetes", "Take with food", ["morning", "evening"]],
  ["Furosemide", "20 mg", "Swelling", null, ["morning"]],
  ["Carvedilol", "6.25 mg", "Heart failure", "Take with food", ["morning", "evening"]],
  ["Atorvastatin", "20 mg", "Cholesterol", null, ["bedtime"]],
  ["Ondansetron", "4 mg", "Nausea", null, "asNeeded"],
  ["Spironolactone", "25 mg", "Heart failure", null, ["morning"]],
  ["Levothyroxine", "50 mcg", "Thyroid", "Take on an empty stomach", ["morning"]],
  ["Sertraline", "25 mg", "Mood", null, ["morning"]],
  ["Acetaminophen", "500 mg", "Knee pain", null, "asNeeded"],
  ["Artificial tears", null, "Dry eyes", null, "interval"],
  ["Senna", "8.6 mg", "Constipation", null, ["bedtime"]],
  ["Loratadine", "10 mg", "Allergies", null, ["morning"]],
  ["Vitamin D3", "1000 IU", null, null, ["morning"]],
  ["Calcium carbonate", "600 mg", null, "Take with dinner", ["evening"]],
  ["Magnesium oxide", "250 mg", null, null, ["bedtime"]],
] as const;

const LABS = [
  ["Albumin", 4.1, "g/dL", 3.5, 5],
  ["BNP", 410, "pg/mL", undefined, 100],
  ["Calcium", 9.4, "mg/dL", 8.6, 10.2],
  ["Creatinine", 1.3, "mg/dL", 0.6, 1.1],
  ["eGFR", 48, "mL/min/1.73 m²", 60, undefined],
  ["Hemoglobin A1c", 7.2, "%", undefined, 5.6],
  ["Potassium", 4.6, "mmol/L", 3.5, 5.1],
  ["Thyroid stimulating hormone (TSH)", 2.1, "mIU/L", 0.4, 4],
] as const;

const ALLERGIES = [
  ["Penicillin", "hives", "severe"],
  ["Sulfa", "rash", "mild"],
  ["Latex", null, "severe"],
  ["Peanuts", null, "unknown"],
] as const;
const CONDITIONS = [
  ["Heart failure", 2019, null],
  ["Type 2 diabetes", 2008, "diet and metformin"],
  ["High blood pressure", 2001, null],
  ["Osteoarthritis", null, "knees"],
] as const;
const PLACES = {
  clinician: ["Dr. Mira Lark", "Dr. Ben Ortiz"],
  practice: ["Hillside Family Practice"],
  pharmacy: ["Birch Street Pharmacy"],
  lab: ["Harbor Lab Services"],
} as const;
const PEOPLE = ["Sam Okafor", "Rita Okafor", "Nora Example", "Omar Quinn", "Gwen Moss"] as const;
const EVENTS = [
  "Cardiology follow-up",
  "Physical therapy",
  "Home nurse visit",
  "Blood draw",
  "Dinner at June's",
];
const TODOS = [
  "Call the pharmacy about the Lisinopril refill",
  "Book the eye exam",
  "Pick up compression socks",
  "Send the insurance form to the clinic's office",
];

const NOTE =
  "Hard of hearing in her left ear: speak on her right side.\nShe uses a walker indoors and a wheelchair for longer trips.\nHer glasses are on the bedside table.";
const MEALS =
  "Breakfast at 8 with her morning pills: oatmeal or toast, and tea with milk.\nLunch around 12:30, a small plate. Dinner by 6.\nLow salt. She needs reminding to drink water through the afternoon.";
const SLEEP =
  "In bed by 9:30 after her bedtime pills. Up once or twice in the night.\nLeave the hall light on and the walker beside the bed.";

const ID = (kind: number, n: number) =>
  `5b0c${String(kind).padStart(4, "0")}-5a6b-4c7d-8e9f-0a1b2c3d${String(n).padStart(4, "0")}`;
/** The `n`th of a list that starts over, its name told apart once it does. */
const pick = <T>(list: readonly T[], n: number): [T, string] => [
  list[n % list.length] as T,
  n < list.length ? "" : ` ${Math.floor(n / list.length) + 1}`,
];
const times = <T>(count: number, make: (n: number) => T) => Array.from({ length: count }, (_, n) => make(n));
/** A moment this many hours on. */
export const fromNow = (hours: number) => at(new Date(Date.now() + hours * 3_600_000));

/** The group's rows. `over` changes a count: the medication list's own rule is tried at several. */
export const paperWorld = (
  size: PaperGroup,
  over: Partial<Record<keyof (typeof COUNTS)["long"], number>> = {},
): Fixture[] => {
  const count = { ...COUNTS[size], ...over };
  const long = (text: string) => (size === "long" ? times(7, () => text).join("\n") : text);
  const passes = {
    morning: medicationPass({ name: "Morning", time: "08:00", sortOrder: 0 }),
    evening: medicationPass({ name: "Evening", time: "18:00", sortOrder: 1 }),
    bedtime: medicationPass({ name: "Bedtime", time: "21:30", sortOrder: 2 }),
  };
  const places = times(count.places, (n) => {
    const type = (["clinician", "practice", "pharmacy", "lab"] as const)[n % 4] ?? "clinician";
    const [name, more] = pick(PLACES[type], Math.floor(n / 4));
    return fx.provider({
      id: ID(1, n),
      type,
      name: `${name}${more}`,
      specialty: type === "clinician" ? "Family medicine" : null,
      address: "48 Harbor Way, Suite 2\nSpringfield, OR 97477",
      isPrimary: n < 4 || size === "long" ? 1 : 0,
      phones: [
        { label: "Office", number: `555-01${String(n).padStart(2, "0")}` },
        { label: "After hours", number: `555-02${String(n).padStart(2, "0")}` },
      ],
    });
  });
  const mine = newId();
  const people = times(count.people, (n) => {
    const [name, more] = pick(PEOPLE, n);
    const userId = ID(2, n);
    const memberId = ID(3, n);
    return [
      fx.user({ id: userId, name: `${name}${more}` }),
      fx.member({
        id: memberId,
        userId,
        role: n === 1 ? "viewer" : "caretaker",
        relationship: "Neighbor",
        emergencyRank: n + 2,
      }),
      contactShare({
        memberId,
        userId,
        phones: [
          { label: "Mobile", number: `555-03${String(n).padStart(2, "0")}` },
          { label: "Work", number: `555-04${String(n).padStart(2, "0")}` },
        ],
      }),
    ];
  }).flat();
  const medications = times(count.medications, (n) => {
    const [[name, strength, reason, directions, when], more] = pick(MEDICATIONS, n);
    return fx.medication({
      id: ID(4, n),
      name: `${name}${more}`,
      strength,
      reason,
      directions,
      type: n % 16 < 9 ? "prescription" : n % 16 < 13 ? "otc" : "supplement",
      prescriberId: n % 16 < 9 ? ID(1, 0) : null,
      pharmacyId: count.places > 2 ? ID(1, 2) : null,
      schedule:
        when === "asNeeded"
          ? { type: "asNeeded", maxPerDay: 4, minMinutes: 360 }
          : when === "interval"
            ? { type: "interval", everyMinutes: 240, from: "given", startsAt: hoursAgo(24) }
            : { type: "scheduled", slots: when.map((pass) => ({ passId: passes[pass].id })) },
    });
  });
  const stopped = fx.medication({
    name: "Amlodipine",
    strength: "5 mg",
    status: "discontinued",
    stoppedOn: hoursAgo(24 * 20).slice(0, 10),
    stopReason: "sideEffects",
    stopNote: "ankle swelling",
  });
  const events = times(count.events, (n) =>
    fx.event({
      id: ID(5, n),
      title: pick(EVENTS, n).join(""),
      occurredAt: fromNow(24 + n * (312 / count.events)),
      place: "48 Harbor Way, Springfield",
      text:
        n === 0
          ? long("Ankles puffy most evenings, better with her feet up.\n• Bring the blood pressure log")
          : undefined,
    }),
  );
  const questions = times(size === "long" ? 30 : 2, (n) =>
    todo({ id: ID(6, n), title: `Should she weigh herself every morning? (${n + 1})` }),
  );
  const first = events[0];

  return [
    fx.group(),
    fx.recipient({
      dateOfBirth: "1940-06-02",
      codeStatus: "dnr",
      bloodType: "A+",
      primaryLanguage: "English",
      pronouns: "she/her",
      notes: long(NOTE),
      routineMeals: long(MEALS),
      routineMobility: long(
        "Walker indoors, wheelchair past the front gate.\nStand on her left side on the stairs.",
      ),
      routineSleep: long(SLEEP),
      likes: long("Crosswords, the radio on low, roses, and calls from her grandchildren on Sundays."),
      dislikes: long("Being rushed, a loud television, and cold rooms."),
    }),
    recipientDetails({
      phones: [{ label: "Home", number: "555-0501" }],
      insurance: [
        {
          id: ID(7, 0),
          rank: "primary",
          insurer: "Harbor Mutual",
          planName: "Plan G",
          memberId: "HM-204-118",
        },
      ],
    }),
    recipientHome({ id: ID(7, 1) }),
    recipientHomeAddress({ homeId: ID(7, 1) }),
    fx.member({
      id: mine,
      userId: TEST_USER.id,
      role: "owner",
      relationship: "Grandson",
      emergencyRank: 1,
      isPrimaryContact: 1,
    }),
    contactShare({ memberId: mine, userId: TEST_USER.id, phones: [{ label: "Mobile", number: "555-0601" }] }),
    ...people,
    ...places,
    ...Object.values(passes),
    ...medications,
    ...(size === "short" ? [] : [stopped]),
    ...times(count.allergies, (n) => {
      const [[substance, reaction, severity], more] = pick(ALLERGIES, n);
      return allergy({ substance: `${substance}${more}`, reaction, severity });
    }),
    ...times(count.conditions, (n) => {
      const [[name, sinceYear, note], more] = pick(CONDITIONS, n);
      return condition({ name: `${name}${more}`, sinceYear, note });
    }),
    fx.labResults({
      occurredAt: hoursAgo(24 * 20),
      details: pgJson({
        results: times(count.labs, (n) => {
          const [[name, value, unit, low, high], more] = pick(LABS, n);
          return { name: `${name}${more}`, value, unit, low, high };
        }),
      }),
    }),
    ...events,
    ...(first ? [fx.link(first.id, ID(1, 0))] : []),
    ...questions,
    ...(first ? questions.map((q) => entryTodo(first.id, q.id)) : []),
    ...times(count.todos, (n) =>
      todo({ id: ID(8, n), title: pick(TODOS, n).join(""), assigneeName: n % 2 ? "Sam" : null }),
    ),
  ];
};
