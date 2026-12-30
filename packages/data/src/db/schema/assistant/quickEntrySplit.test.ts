import type { QuickEntryContext, QuickEntryReading } from "./quickEntry";

import { describe, expect, test } from "vitest";
import { parseQuickEntry, splitQuickEntry } from "./quickEntry";

// When a line splits at its soft separators (comma, "and", "then", "&", "+"):
// only when every piece reads clearly as its own log. A mixed line lifts its
// vitals, said doses and passes, symptoms with a severity, cued pieces and
// asked-for todos out, and keeps the rest together as one note. Semicolons
// and new lines always split; a sentence's end does unless the next sentence
// only adds to it. The clock is fixed in America/Los_Angeles.

const MET = "11111111-1111-4111-8111-111111111111";
const LIS = "22222222-2222-4222-8222-222222222222";
const APAP = "33333333-3333-4333-8333-333333333333";
const LEE = "55555555-5555-4555-8555-555555555555";
const EVENING = "88888888-8888-4888-8888-888888888888";

/** Thursday, Nov 19, 2026, 8:00 in Los Angeles (16:00 UTC). */
const NOW = new Date("2026-11-19T16:00:00Z");

const context = (over: Partial<QuickEntryContext> = {}): QuickEntryContext => ({
  now: NOW,
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [
    { id: MET, name: "Metformin", strength: "500 mg", dose: "1 tablet" },
    { id: LIS, name: "Lisinopril", strength: "10 mg", dose: "1 tablet" },
    {
      id: APAP,
      name: "Acetaminophen",
      strength: "500 mg",
      dose: "2 tablets",
      directions: "Tylenol, for pain",
    },
  ],
  providers: [{ id: LEE, name: "Dr. Sandra Lee", type: "clinician" }],
  ...over,
});

const parse = (line: string, over?: Partial<QuickEntryContext>) => parseQuickEntry(line, context(over)).parts;
const action = (r: QuickEntryReading) => r.actions[0]!;
/** Each part's best kind and text. */
const read = (line: string, over?: Partial<QuickEntryContext>) =>
  parse(line, over).map((p) => [p.readings[0]!.kind, p.text]);
/** A note part's whole note text, title and body. */
const noteText = (r: QuickEntryReading) => {
  const a = action(r);
  return a.type === "addNote" ? [a.title, a.text].filter(Boolean).join("") : null;
};

describe("prose stays one note", () => {
  test.each([
    "Called Dr Lee, left a message, no answer",
    "Had soup, crackers and tea for lunch",
    "After lunch, she took a nap",
    "Visited Mom, she was tired, but happy",
    "He ate and slept well and then watched tv",
    "soup & crackers for lunch",
    "1 + 1",
    "candy, sandwich",
    "dizzy, she ate well",
    "fell, resting",
    "gave a bath, tylenol",
  ])("%s", (line) => {
    const parts = parse(line);
    expect(parts).toHaveLength(1);
    const readings = parts[0]!.readings;
    expect(readings[0]!.kind).toBe("note");
    expect(noteText(readings[0]!)).toBe(line);
    // No dose or vital leads the other readings either.
    const others = readings.slice(1).map((r) => r.kind);
    const firstLog = others.findIndex((k) => k === "dose" || k === "vital");
    if (firstLog >= 0) expect(others.slice(firstLog).every((k) => k === "dose" || k === "vital")).toBe(true);
  });
});

describe("clear logs split", () => {
  test.each([
    [
      "bp 130/85 hr 72, gave metformin, pain 4 left knee",
      [
        ["vital", "bp 130/85 hr 72"],
        ["dose", "gave metformin"],
        ["symptom", "pain 4 left knee"],
      ],
    ],
    [
      "gave metformin and lisinopril",
      [
        ["dose", "gave metformin"],
        ["dose", "lisinopril"],
      ],
    ],
    [
      "gave metformin + lisinopril",
      [
        ["dose", "gave metformin"],
        ["dose", "lisinopril"],
      ],
    ],
    [
      "bp 130/85 & gave metformin",
      [
        ["vital", "bp 130/85"],
        ["dose", "gave metformin"],
      ],
    ],
    [
      "dizzy and nauseous",
      [
        ["symptom", "dizzy"],
        ["symptom", "nauseous"],
      ],
    ],
    [
      "todo call pharmacy, gave metformin",
      [
        ["todo", "call pharmacy"],
        ["dose", "gave metformin"],
      ],
    ],
    [
      "bp 120/80, pain 4 left knee, n: tired",
      [
        ["vital", "bp 120/80"],
        ["symptom", "pain 4 left knee"],
        ["note", "tired"],
      ],
    ],
  ])("%s", (line, parts) => {
    expect(read(line)).toEqual(parts);
  });

  test("a bare name after a said dose is a dose of it", () => {
    const [, second] = parse("gave metformin and lisinopril");
    expect(action(second!.readings[0]!)).toMatchObject({
      type: "logDose",
      medicationId: LIS,
      status: "given",
    });
  });
});

describe("a mixed line lifts its logs and keeps the rest one note", () => {
  test.each([
    [
      "bp 130/85, gave metformin, she ate well",
      [
        ["vital", "bp 130/85"],
        ["dose", "gave metformin"],
        ["note", "she ate well"],
      ],
    ],
    [
      "bp 130/85, dizzy, she ate well",
      [
        ["vital", "bp 130/85"],
        ["note", "dizzy, she ate well"],
      ],
    ],
    [
      "she ate well, gave metformin and then slept",
      [
        ["note", "she ate well, slept"],
        ["dose", "gave metformin"],
      ],
    ],
    [
      "she ate well, todo call pharmacy",
      [
        ["note", "she ate well"],
        ["todo", "call pharmacy"],
      ],
    ],
    [
      "pain 4 left knee, rested after lunch",
      [
        ["symptom", "pain 4 left knee"],
        ["note", "rested after lunch"],
      ],
    ],
    ["she was tired, rested after lunch", [["note", "she was tired, rested after lunch"]]],
  ])("%s", (line, parts) => {
    expect(read(line)).toEqual(parts);
  });

  test("a symptom with a severity keeps it", () => {
    const [symptom] = parse("pain 4 left knee, rested after lunch");
    expect(action(symptom!.readings[0]!)).toMatchObject({ type: "logSymptom", name: "Pain", severity: 4 });
  });

  test("a pass said in a mixed line is its own card", () => {
    const passes = [{ id: EVENING, name: "Evening", time: "20:00", due: true, open: 4 }];
    const parts = parse("bp 130/85, gave meds and she slept", { passes });
    expect(parts.map((p) => p.readings[0]!.kind)).toEqual(["vital", "dose", "note"]);
    expect(action(parts[1]!.readings[0]!)).toMatchObject({ type: "givePass", passId: EVENING });
    expect(parts[2]!.text).toBe("she slept");
  });

  test("an event in the rest is a chip on its note", () => {
    const parts = parse("she ate well, Dr Lee friday 2pm");
    expect(parts).toHaveLength(1);
    const [note, ...others] = parts[0]!.readings;
    expect(note!.kind).toBe("note");
    expect(noteText(note!)).toBe("she ate well, Dr Lee friday 2pm");
    expect(others.map((r) => r.kind)).toContain("event");
  });
});

describe("unsaid lists stay one note, with no dose", () => {
  test.each([
    ["Picked up metformin, lisinopril and milk", ["Picked up metformin, lisinopril and milk"]],
    ["Bought soap, metformin, lisinopril and milk", ["Bought soap, metformin, lisinopril and milk"]],
    ["metformin, lisinopril and milk", ["metformin, lisinopril and milk"]],
    ["Bought soap, metformin, milk; she slept", ["Bought soap, metformin, milk", "she slept"]],
  ])("%s", (line, notes) => {
    const parts = parse(line);
    expect(parts.map((p) => p.text)).toEqual(notes);
    for (const part of parts) {
      expect(part.readings[0]!.kind).toBe("note");
      expect(part.readings.some((r) => r.kind === "dose")).toBe(false);
    }
  });
});

describe("semicolons and new lines always split", () => {
  test.each([
    ["she ate well; slept", ["she ate well", "slept"]],
    ["she ate well\nslept", ["she ate well", "slept"]],
  ])("%s", (line, texts) => {
    expect(parse(line).map((p) => p.text)).toEqual(texts);
  });

  test("a bare name after a said dose's semicolon is a dose", () => {
    const parts = parse("gave metformin; lisinopril");
    expect(parts.map((p) => p.readings[0]!.kind)).toEqual(["dose", "dose"]);
    expect(action(parts[1]!.readings[0]!)).toMatchObject({
      type: "logDose",
      medicationId: LIS,
      status: "given",
    });
  });

  test("a chunk that ends in a note passes no dose on", () => {
    const parts = parse("she ate, gave metformin, slept; lisinopril");
    expect(parts.map((p) => [p.readings[0]!.kind, p.text])).toEqual([
      ["note", "she ate, slept"],
      ["dose", "gave metformin"],
      [parse("lisinopril")[0]!.readings[0]!.kind, "lisinopril"],
    ]);
    // Read as it is alone: nothing inherited.
    expect(parts[2]).toEqual(parse("lisinopril")[0]);
  });
});

test("a rest ahead is a note dated now, with no blocking warning", () => {
  const parts = parse("dinner tomorrow, she ate well");
  expect(parts).toHaveLength(1);
  const note = parts[0]!.readings[0]!;
  expect(note.kind).toBe("note");
  expect(action(note)).toMatchObject({ type: "addNote", occurredAt: NOW.toISOString() });
  expect(note.warnings.filter((w) => w.blocking)).toEqual([]);
});

describe("a line that opens with an event is one event", () => {
  const KIM = "66666666-6666-4666-8666-666666666666";
  const providers = [
    { id: LEE, name: "Dr. Sandra Lee", type: "clinician" as const },
    { id: KIM, name: "Dr. Amy Kim", type: "clinician" as const },
  ];
  /** An event part's whole event text, title and body. */
  const eventText = (r: QuickEntryReading) => {
    const a = action(r);
    return a.type === "addEvent" ? [a.title, a.text].filter(Boolean).join(" ") : null;
  };

  test("a visit ahead keeps what to bring, and offers its note after the event", () => {
    const parts = parse("Dr Lee tomorrow 2pm, bring the insurance card");
    expect(parts).toHaveLength(1);
    const [event, ...others] = parts[0]!.readings;
    expect(event!.kind).toBe("event");
    expect(action(event!)).toMatchObject({
      type: "addEvent",
      occurredAt: "2026-11-20T22:00:00.000Z",
      allDay: false,
      providerIds: [LEE],
    });
    expect(eventText(event!)).toContain("bring the insurance card");
    expect(others[0]!.kind).toBe("note");
    expect(parts[0]!.text).toBe("Dr Lee tomorrow 2pm, bring the insurance card");
  });

  test.each(["Saw Dr Lee, she was tired", "Saw Dr Lee, all fine"])("%s", (line) => {
    const parts = parse(line);
    expect(parts).toHaveLength(1);
    const event = parts[0]!.readings[0]!;
    expect(event.kind).toBe("event");
    expect(action(event)).toMatchObject({ type: "addEvent", providerIds: [LEE] });
    expect(eventText(event)).toContain(line.split(", ")[1]);
  });

  test("a vital before it is lifted; the event keeps the rest", () => {
    const parts = parse("bp 130/85, Dr Lee friday 2pm, bring the card");
    expect(parts.map((p) => [p.readings[0]!.kind, p.text])).toEqual([
      ["vital", "bp 130/85"],
      ["event", "Dr Lee friday 2pm, bring the card"],
    ]);
    expect(eventText(parts[1]!.readings[0]!)).toContain("bring the card");
  });

  test.each([
    [
      "Saw Dr Lee, pain 4 left knee",
      [
        ["event", "Saw Dr Lee"],
        ["symptom", "pain 4 left knee"],
      ],
    ],
    [
      "Dr Lee friday 2pm, gave metformin",
      [
        ["event", "Dr Lee friday 2pm"],
        ["dose", "gave metformin"],
      ],
    ],
    [
      "Dr Lee friday 2pm, Dr Kim monday 3pm",
      [
        ["event", "Dr Lee friday 2pm"],
        ["event", "Dr Kim monday 3pm"],
      ],
    ],
    [
      "Dr Lee friday 2pm, bring the card, Dr Kim monday 3pm",
      [
        ["event", "Dr Lee friday 2pm, bring the card"],
        ["event", "Dr Kim monday 3pm"],
      ],
    ],
  ])("still splits: %s", (line, parts) => {
    expect(read(line, { providers })).toEqual(parts);
  });

  test("the next event begins its own, with its own provider", () => {
    const parts = parse("Dr Lee friday 2pm, bring the card, Dr Kim monday 3pm", { providers });
    expect(action(parts[0]!.readings[0]!)).toMatchObject({ providerIds: [LEE], text: "bring the card" });
    expect(action(parts[1]!.readings[0]!)).toMatchObject({ providerIds: [KIM] });
  });

  test("a visit with no provider stays a note", () => {
    expect(read("Visited Mom, she was tired")).toEqual([["note", "Visited Mom, she was tired"]]);
  });
});

describe("a full stop, ! or ? ends an entry", () => {
  /** Each dose part's medication, status and time. */
  const doses = (line: string) =>
    parse(line).flatMap((p) => {
      const a = action(p.readings[0]!);
      return a.type === "logDose" ? [[a.medicationId, a.status, a.occurredAt]] : [];
    });
  const now = NOW.toISOString();

  test.each([
    [
      "Metformin held. Gave lisinopril",
      [
        [MET, "skipped", now],
        [LIS, "given", now],
      ],
    ],
    [
      "Lisinopril given at 6am. Metformin given",
      [
        [LIS, "given", "2026-11-19T14:00:00.000Z"],
        [MET, "given", now],
      ],
    ],
    [
      "Gave metformin! Skipped lisinopril",
      [
        [MET, "given", now],
        [LIS, "skipped", now],
      ],
    ],
  ])("each sentence keeps its own status and time: %s", (line, expected) => {
    expect(doses(line)).toEqual(expected);
  });

  test.each([
    [
      "pain 4 left knee. Gave acetaminophen",
      [
        ["symptom", "pain 4 left knee"],
        ["dose", "Gave acetaminophen"],
      ],
    ],
    [
      "Did she eat? Gave metformin",
      [
        ["note", "Did she eat?"],
        ["dose", "Gave metformin"],
      ],
    ],
    [
      "temp 99.1. gave metformin",
      [
        ["vital", "temp 99.1"],
        ["dose", "gave metformin"],
      ],
    ],
    [
      "Saw Dr. Lee. Gave metformin",
      [
        ["event", "Saw Dr. Lee"],
        ["dose", "Gave metformin"],
      ],
    ],
    [
      "Gave metformin. She napped after.",
      [
        ["dose", "Gave metformin"],
        ["note", "She napped after."],
      ],
    ],
    [
      "Gave metformin. Skipped it.",
      [
        ["dose", "Gave metformin"],
        ["note", "Skipped it."],
      ],
    ],
    [
      "bp 120/80; n: skipped metformin. gave lisinopril",
      [
        ["vital", "bp 120/80"],
        ["note", "skipped metformin. gave lisinopril"],
      ],
    ],
    ["She ate well. Then she napped.", [["note", "She ate well. Then she napped."]]],
  ])("%s", (line, parts) => {
    expect(read(line)).toEqual(parts);
  });

  test.each([
    "Gave metformin at 6 a.m. with toast",
    "Mrs. Ruiz took metformin",
    "Gave approx. 2 acetaminophen",
    "Gave metformin 2 tabs. with toast",
    "Called J. Ruiz about the refill",
    "temp 99.1 at noon",
  ])("not a sentence's end: %s", (line) => {
    expect(splitQuickEntry(line)).toEqual([line]);
  });

  test("a sentence that only adds to the dose before stays with it", () => {
    const parts = parse("Gave metformin. With toast.");
    expect(parts).toHaveLength(1);
    expect(action(parts[0]!.readings[0]!)).toMatchObject({
      type: "logDose",
      medicationId: MET,
      status: "given",
    });
  });
});

describe("wave 129 review", () => {
  test("an amount of time with its 'and' still lets the line split at a new log", () => {
    const parts = parse("gave metformin an hour and a half ago bp 120/80");
    expect(parts.map((p) => p.readings[0]!.kind)).toEqual(["dose", "vital"]);
    const dose = action(parts[0]!.readings[0]!);
    expect(dose).toMatchObject({
      type: "logDose",
      medicationId: MET,
      status: "given",
      occurredAt: new Date("2026-11-19T14:30:00Z").toISOString(),
    });
    expect(action(parts[1]!.readings[0]!)).toMatchObject({ type: "logVital" });
  });

  test.each([
    ["bp 120/80, n: skipped metformin. gave lisinopril", "note", "skipped metformin. gave lisinopril"],
    ["bp 120/80 and n: skipped metformin. gave lisinopril", "note", "skipped metformin. gave lisinopril"],
    ["bp 120/80, e: fell in the hall. gave lisinopril", "event", "fell in the hall. gave lisinopril"],
  ])("%s keeps the cue's rest whole", (line, kind, text) => {
    expect(read(line)).toEqual([
      ["vital", "bp 120/80"],
      [kind, text],
    ]);
    expect(parse(line).flatMap((p) => p.readings[0]!.actions.map((a) => a.type))).not.toContain("logDose");
  });

  test("a long story of sentences parses in near-linear time", { timeout: 60_000 }, () => {
    const empty = { medications: [], providers: [], members: [] };
    const story = (sentences: number) => {
      const line = "She ate well. ".repeat(sentences);
      const started = process.threadCpuUsage();
      const parts = parse(line, empty);
      const { user, system } = process.threadCpuUsage(started);
      expect(parts.map((p) => p.readings[0]!.kind)).toEqual(["note"]);
      return user + system;
    };
    // By this thread's own CPU time: a machine busy with other work makes a parse wait, never cost more of it.
    // Its growth, not its seconds, which are the machine's: four times the sentences take about 4 times as long,
    // and would take 16 if each sentence read the story again. The best run of each, so a busy moment doesn't count.
    const short = Math.min(...Array.from({ length: 10 }, () => story(75)));
    let long = Infinity;
    for (let run = 0; run < 3 && long >= short * 10; run++) long = Math.min(long, story(300));
    expect(long / short).toBeLessThan(10);
  });

  describe("a full stop after a dose's unit", () => {
    const LAC = "99999999-9999-4999-8999-999999999999";
    const withLactulose = {
      medications: [
        ...context().medications,
        { id: LAC, name: "Lactulose", strength: "10 g/15 mL", dose: "15 mL" },
      ],
    };
    const doses = (line: string) =>
      parse(line, withLactulose).map((p) => {
        const a = action(p.readings[0]!);
        return a.type === "logDose" ? [a.medicationId, a.amount] : [p.readings[0]!.kind];
      });

    test.each(["Gave 5 ml. lactulose", "Gave 5 ml. Lactulose", "gave 5ml. lactulose"])(
      "%s is one dose of 5 ml",
      (line) => {
        expect(doses(line)).toEqual([[LAC, expect.stringMatching(/^5 ?ml$/i)]]);
      },
    );

    test.each([
      ["Gave 5 mg. She slept", ["Gave 5 mg", "She slept"]],
      ["gave lactulose 15ml. she slept", ["gave lactulose 15ml", "she slept"]],
    ])("%s: words other than a medication's name still end the sentence", (line, parts) => {
      expect(splitQuickEntry(line)).toEqual(parts);
    });

    test("a dose's amount ends its sentence before words that aren't a medication", () => {
      expect(doses("gave lactulose 15ml. she slept")).toEqual([[LAC, "15ml"], ["note"]]);
    });
  });

  test.each([
    "Is metformin done?",
    "Was metformin done?",
    "is the metformin done",
    "metformin done?",
    "Has metformin been done?",
    "Did metformin get done?",
  ])("%s asks, so it logs no dose", (line) => {
    expect(parse(line).flatMap((p) => p.readings[0]!.actions.map((a) => a.type))).not.toContain("logDose");
  });

  test("a Med time named after a day and its part keeps its name", () => {
    const MORNING = "77777777-7777-4777-8777-777777777777";
    const passes = [
      { id: MORNING, name: "Morning", time: "08:00", open: 2 },
      { id: EVENING, name: "Evening", time: "20:00", open: 0 },
    ];
    for (const line of ["gave yesterday evening pass", "gave yesterday evening passes"])
      expect(action(parse(line, { passes })[0]!.readings[0]!)).toMatchObject({
        type: "givePass",
        passId: EVENING,
      });
  });

  test("a question's '?' stays with it when a sentence follows", () => {
    const doses = parse("metformin done? gave lisinopril").flatMap((p) =>
      p.readings[0]!.actions.flatMap((a) => (a.type === "logDose" ? [a.medicationId] : [])),
    );
    expect(doses).toEqual([LIS]);
  });

  test.each(["metformin done tonight", "metformin done tomorrow"])("%s is a plan, no dose", (line) => {
    expect(parse(line).flatMap((p) => p.readings[0]!.actions.map((a) => a.type))).not.toContain("logDose");
  });

  test.each(["Will give metformin. Lisinopril too.", "I'll give metformin. Then lisinopril."])(
    "%s is a plan: no metformin dose",
    (line) => {
      const meds = parse(line).flatMap((p) =>
        p.readings[0]!.actions.flatMap((a) => (a.type === "logDose" ? [a.medicationId] : [])),
      );
      expect(meds).not.toContain(MET);
    },
  );

  test.each(["metformin done. Not really.", "metformin done. No.", "Metformin done. Nope"])(
    "%s takes the dose back",
    (line) => {
      expect(parse(line).flatMap((p) => p.readings[0]!.actions.map((a) => a.type))).not.toContain("logDose");
    },
  );
});

describe("wave 129 review, round 5", () => {
  const doses = (line: string) =>
    parse(line).flatMap((p) =>
      p.readings[0]!.actions.flatMap((a) => (a.type === "logDose" ? [[a.medicationId, a.status]] : [])),
    );

  test.each([
    ["gave metformin a hundred and twenty minutes ago", "2026-11-19T14:00:00.000Z"],
    ["gave metformin one hundred and five minutes ago", "2026-11-19T14:15:00.000Z"],
  ])("%s: a spelled count's 'and' before a time unit stays in the amount of time", (line, at) => {
    const parts = parse(line);
    expect(parts).toHaveLength(1);
    expect(action(parts[0]!.readings[0]!)).toMatchObject({
      type: "logDose",
      medicationId: MET,
      status: "given",
      occurredAt: at,
    });
  });

  test.each(["Metformin done. No side effects.", "Metformin done. No issues.", "Metformin done. No nausea."])(
    "%s: a 'no' about something else keeps the dose and its detail",
    (line) => {
      expect(doses(line)).toEqual([[MET, "given"]]);
      const said = parse(line)
        .flatMap((p) => p.readings[0]!.actions.map((a) => JSON.stringify(a)))
        .join(" ");
      expect(said).toMatch(/No (?:side effects|issues|nausea)/i);
    },
  );

  test.each(["Metformin done. No, not yet.", "Metformin done. Didn't."])("%s takes the dose back", (line) => {
    expect(doses(line)).toEqual([]);
  });

  test.each(["Need refills: 1. metformin 2. lisinopril", "1. metformin 2. lisinopril"])(
    "%s: a list's numbers are markers, not sentence ends or amounts",
    (line) => {
      expect(doses(line)).toEqual([]);
      expect(parse(line)).toHaveLength(1);
    },
  );

  test.each(["Will gave metformin", "Will administered metformin", "Will took metformin"])(
    "%s: 'will' before a past-tense verb is a name, not a plan",
    (line) => {
      expect(doses(line)).toEqual([[MET, "given"]]);
    },
  );

  test("'will' before a base-form verb is still a plan", () => {
    expect(doses("Will give metformin")).toEqual([]);
  });
});

describe("a skipped or refused dose carries only where the words say so", () => {
  const doses = (line: string) =>
    parse(line).flatMap((p) =>
      p.readings[0]!.actions.flatMap((a) => (a.type === "logDose" ? [[a.medicationId, a.status]] : [])),
    );

  test.each([
    // Past a semicolon, a new line or a full stop, the next medication reads as given.
    ["mom refused lisinopril; It was 2 tabs of metformin for mom", [LIS, "refused"], [MET, "given"]],
    ["Metformin was not given because she did not eat; Lisinopril is in", [MET, "skipped"], [LIS, "given"]],
    ["metformin held\nlisinopril", [MET, "skipped"], [LIS, "given"]],
    ["Metformin missed. Lisinopril", [MET, "skipped"], [LIS, "given"]],
    // Unless the next says it's the same again.
    ["refused metformin; also lisinopril", [MET, "refused"], [LIS, "refused"]],
    // Or it goes on with a list's conjunction.
    ["refused metformin\nand lisinopril", [MET, "refused"], [LIS, "refused"]],
    ["Refused metformin. And lisinopril.", [MET, "refused"], [LIS, "refused"]],
    ["held metformin\n& lisinopril", [MET, "skipped"], [LIS, "skipped"]],
    ["held metformin; plus lisinopril", [MET, "skipped"], [LIS, "skipped"]],
    // A clause after the conjunction is its own: no refused lisinopril.
    ["Refused metformin. and that's her lisinopril all finished", [MET, "refused"]],
    // Within a chunk, a list under one verb carries; a piece with its own words for given doesn't.
    ["refused lisinopril and metformin", [LIS, "refused"], [MET, "refused"]],
    ["held metformin + mom had her lisinopril this morning", [MET, "skipped"], [LIS, "given"]],
    ["held metformin, lisinopril is in", [MET, "skipped"], [LIS, "given"]],
    // A given one never carries over a sentence's own refusal, hold or "no", said before or after the name.
    ["Metformin, done. She said no to the lisinopril", [MET, "given"], [LIS, "refused"]],
    ["Gave metformin. The lisinopril she said no to", [MET, "given"], [LIS, "refused"]],
    ["Gave metformin. She didn't want the lisinopril", [MET, "given"], [LIS, "refused"]],
    ["Gave metformin. Held the lisinopril", [MET, "given"], [LIS, "skipped"]],
    // Not wanting something else refuses no medication.
    ["d: she didn't want breakfast but took metformin", [MET, "given"]],
    ["She didn't want breakfast but took metformin", [MET, "given"]],
    // A refusal said not to happen, or taken back by a giving verb, refuses nothing.
    ["d: she didn't say no to metformin but she eventually took it", [MET, "given"]],
    ["Not that she didn't want the metformin"],
    ["She said no to the metformin but took it later", [MET, "given"]],
    ["She said no to metformin but was given it later", [MET, "given"]],
    ["d: she didn't want metformin but her daughter gave it", [MET, "given"]],
    // A giving verb that is itself negated takes nothing back.
    ["d: she didn't want metformin but didn't take it", [MET, "refused"]],
    ["d: she said no to metformin and it was not given", [MET, "refused"]],
    ["She said no to the metformin and never took it", [MET, "refused"]],
    ["She didn't want the metformin and it wasn't taken", [MET, "refused"]],
    ["she didn't want metformin, nobody gave it", [MET, "refused"]],
    ["She said no to metformin so we didn't give it", [MET, "refused"]],
    ["Gave lisinopril. She said no to metformin and it was not given", [LIS, "given"], [MET, "refused"]],
    // A piece beside a bare name that takes it back refuses or skips it, said before or after.
    ["d: she didn't say no to metformin and it was not given", [MET, "skipped"]],
    ["Gave lisinopril. She didn't say no to metformin and never took it", [LIS, "given"], [MET, "skipped"]],
    ["d: metformin, she said no", [MET, "refused"]],
    ["Gave lisinopril and metformin, she said no", [LIS, "given"], [MET, "refused"]],
    // A turn against it ("but", "though") between the name and its refusal still refuses it.
    ["Gave lisinopril, metformin but she said no", [LIS, "given"], [MET, "refused"]],
    ["Gave lisinopril, metformin but then she said no", [LIS, "given"], [MET, "refused"]],
    ["Gave lisinopril, metformin though she said no", [LIS, "given"], [MET, "refused"]],
    ["Gave lisinopril, metformin, she said no though", [LIS, "given"], [MET, "refused"]],
    ["Gave lisinopril, metformin but she didn't want it", [LIS, "given"], [MET, "refused"]],
    ["Gave lisinopril, metformin but then she declined", [LIS, "given"], [MET, "refused"]],
    // Not a refusal of something else, nor one said not to happen.
    ["Gave lisinopril, metformin but the walk she said no to", [LIS, "given"], [MET, "given"]],
    ["Gave lisinopril, metformin but she didn't say no", [LIS, "given"], [MET, "given"]],
    // A giving said after the refusal that isn't of the dose leaves it unsaid, never given.
    ["Metformin she said no, the walk was given"],
    ["Metformin but she said no, the walk was given"],
    ["d: metformin, didn't want it", [MET, "refused"]],
    ["d: she didn't take it, the metformin", [MET, "refused"]],
    // Or a dose with its own giving words, taken back after it: one dose, refused.
    ["Gave lisinopril, she said no, metformin", [LIS, "refused"], [MET, "given"]],
    // A later refusal of a dose already given puts it right, on its day; another day's is a dose of its own.
    ["Gave metformin and lisinopril. She said no to the lisinopril", [MET, "given"], [LIS, "refused"]],
    [
      "Gave metformin and lisinopril yesterday. She refused the lisinopril",
      [MET, "given"],
      [LIS, "given"],
      [LIS, "refused"],
    ],
    // So is one naming a dose of its own ("second dose"): only a plain refusal of the medication puts it right.
    ["Gave metformin at 6am. Refused second dose of metformin.", [MET, "given"], [MET, "refused"]],
    // One with its own words for given keeps them.
    ["She refused lunch, gave metformin", [MET, "given"]],
    ["Gave metformin. So no lisinopril for Mom", [MET, "given"], [LIS, "skipped"]],
    ["Gave metformin. Lisinopril too", [MET, "given"], [LIS, "given"]],
  ])("%s", (line, ...expected) => {
    expect(doses(line)).toEqual(expected);
  });
});

describe("the day and time carried between sentences", () => {
  const DON = "44444444-4444-4444-8444-444444444444";
  const withDonepezil = {
    medications: [
      ...context().medications,
      { id: DON, name: "Donepezil", strength: "5 mg", dose: "1 tablet" },
    ],
  };
  /** Each part's kind, with a dose's medication and time. */
  const entries = (line: string) =>
    parse(line, withDonepezil).map((p) => {
      const a = action(p.readings[0]!);
      return a.type === "logDose" ? [a.medicationId, a.occurredAt] : [p.readings[0]!.kind];
    });
  const monday = "2026-11-16T16:00:00.000Z";
  const yesterdayEvening = "2026-11-19T03:00:00.000Z";
  const sixAm = "2026-11-19T14:00:00.000Z";
  const now = NOW.toISOString();

  test.each([
    [
      "gave metformin on Mon. Lisinopril too",
      [
        [MET, monday],
        [LIS, monday],
      ],
    ],
    [
      "Gave metformin yesterday evening. Also the donepezil.",
      [
        [MET, yesterdayEvening],
        [DON, yesterdayEvening],
      ],
    ],
    [
      "Gave metformin on Monday. Lisinopril at 6am.",
      [
        [MET, monday],
        [LIS, sixAm],
      ],
    ],
    [
      "Gave metformin yesterday evening. Gave lisinopril.",
      [
        [MET, yesterdayEvening],
        [LIS, now],
      ],
    ],
  ])("a sentence that only adds a dose is given when the dose before was: %s", (line, expected) => {
    expect(entries(line)).toEqual(expected);
  });

  test.each([
    [
      "Gave metformin yesterday evening; lisinopril too",
      [
        [MET, yesterdayEvening],
        [LIS, now],
      ],
    ],
    [
      "Gave metformin yesterday evening\nlisinopril",
      [
        [MET, yesterdayEvening],
        [LIS, now],
      ],
    ],
    [
      "donepezil yesterday evening. 1 lisinopril",
      [
        [DON, yesterdayEvening],
        [LIS, now],
      ],
    ],
  ])(
    "past a semicolon or new line, or without 'too' or 'also', each dose keeps its own time: %s",
    (line, expected) => {
      expect(entries(line)).toEqual(expected);
    },
  );

  test.each([
    ["Gave metformin. At 6am.", [[MET, sixAm]]],
    [
      "Gave metformin and lisinopril. At 6am.",
      [
        [MET, sixAm],
        [LIS, sixAm],
      ],
    ],
    ["Gave metformin at 8am. At 6am.", [[MET, now], ["note"]]],
  ])("a sentence that is only a time sets the time of a dose that had none: %s", (line, expected) => {
    expect(entries(line)).toEqual(expected);
  });

  test.each([
    [
      "gave metformin on Mon, lisinopril too",
      [
        [MET, monday],
        [LIS, monday],
      ],
    ],
    [
      "gave metformin yesterday evening and lisinopril",
      [
        [MET, yesterdayEvening],
        [LIS, yesterdayEvening],
      ],
    ],
    // A piece with its own time or dose verb keeps its own; "then" or a bare comma carries nothing.
    [
      "gave metformin on Monday and lisinopril at 6am",
      [
        [MET, monday],
        [LIS, sixAm],
      ],
    ],
    [
      "gave metformin on Monday and gave lisinopril",
      [
        [MET, monday],
        [LIS, now],
      ],
    ],
    [
      "gave metformin on Monday then lisinopril",
      [
        [MET, monday],
        [LIS, now],
      ],
    ],
    [
      "gave metformin on Monday, lisinopril",
      [
        [MET, monday],
        [LIS, now],
      ],
    ],
  ])(
    "within a sentence, a piece that only adds a dose is given when the dose before was: %s",
    (line, expected) => {
      expect(entries(line)).toEqual(expected);
    },
  );

  test.each([
    ["Gave metformin. At 6am.", 0, sixAm],
    ["gave metformin on Mon. Lisinopril too", 1, monday],
    ["gave metformin on Mon, lisinopril too", 1, monday],
  ])("%s: the dose's note alternative has its whole text and time", (line, index, at) => {
    const part = parse(line, withDonepezil)[index]!;
    const note = part.readings.find((r) => r.kind === "note")!;
    expect(noteText(note)).toBe(part.text);
    expect(action(note)).toMatchObject({ occurredAt: at });
  });

  test("'N hundred hours' after a verb a span of time follows is how long, not when", () => {
    const [part] = parse("slept five hundred hours");
    expect(action(part!.readings[0]!)).toMatchObject({ type: "addNote", occurredAt: now });
  });
});

describe("a dose's amount, time and status past a comma", () => {
  const DON = "44444444-4444-4444-8444-444444444444";
  const withDonepezil = {
    medications: [
      ...context().medications,
      { id: DON, name: "Donepezil", strength: "5 mg", dose: "1 tablet" },
    ],
  };
  /** Each part's kind, with a dose's medication, status, amount, note and time. */
  const entries = (line: string) =>
    parse(line, withDonepezil).map((p) => {
      const a = action(p.readings[0]!);
      return a.type === "logDose"
        ? [a.medicationId, a.status, a.amount, a.note, a.occurredAt]
        : [p.readings[0]!.kind];
    });
  const now = NOW.toISOString();
  const sevenTenAm = "2026-11-19T15:10:00.000Z";
  const sixAm = "2026-11-19T14:00:00.000Z";
  const yesterdaySixThirtyPm = "2026-11-19T02:30:00.000Z";
  const yesterday = "2026-11-18T16:00:00.000Z";

  test.each([
    ["Donepezil given, ten milligrams.", [[DON, "given", "10 mg", null, now]]],
    ["Lisinopril refused, 7:10 AM.", [[LIS, "refused", "1 tablet", null, sevenTenAm]]],
    ["Metformin, she took it.", [[MET, "given", "1 tablet", null, now]]],
    ["Metformin, pt declined", [[MET, "refused", "1 tablet", null, now]]],
    ["Lisinopril, yesterday, 6:30 PM", [[LIS, "given", "1 tablet", null, yesterdaySixThirtyPm]]],
    [
      "refused metformin, lisinopril, 6am",
      [
        [MET, "refused", "1 tablet", null, now],
        [LIS, "refused", "1 tablet", null, sixAm],
      ],
    ],
    // Two medications, a detail each: each keeps its own.
    [
      "Metformin given, 2 tablets, lisinopril refused, 6am",
      [
        [MET, "given", "2 tablets", null, now],
        [LIS, "refused", "1 tablet", null, sixAm],
      ],
    ],
    // A detail the dose already said is a note of its own.
    ["Metformin given at 6am, 7:10 AM", [[MET, "given", "1 tablet", null, sixAm], ["note"]]],
    // Two counts: which one was given is asked (B-4029).
    ["gave 2 metformin, 3 tablets", [[MET, "given", null, "3 tablets", now]]],
    // A count before the name is one even when it equals the saved strength.
    ["gave 10 lisinopril, 3 tablets", [[LIS, "given", null, "3 tablets", now]]],
    // A number after the name at its strength is no count: the amount joins.
    ["gave lisinopril 10, 3 tablets", [[LIS, "given", "3 tablets", null, now]]],
    // A clock time joins the day the dose was given on.
    [
      "gave metformin yesterday and lisinopril too, 6am",
      [
        [MET, "given", "1 tablet", null, yesterday],
        [LIS, "given", "1 tablet", null, "2026-11-18T14:00:00.000Z"],
      ],
    ],
    [
      "Gave metformin yesterday. Lisinopril too, 6am",
      [
        [MET, "given", "1 tablet", null, yesterday],
        [LIS, "given", "1 tablet", null, "2026-11-18T14:00:00.000Z"],
      ],
    ],
    [
      "Refused metformin yesterday. Lisinopril too, she took it",
      [
        [MET, "refused", "1 tablet", null, yesterday],
        [LIS, "given", "1 tablet", null, yesterday],
      ],
    ],
    // A dose given when the one before it in its sentence was takes that one's clock on the day carried;
    // one with its own time keeps its own.
    [
      "gave metformin yesterday. Lisinopril too, 6am and acetaminophen too",
      [
        [MET, "given", "1 tablet", null, yesterday],
        [LIS, "given", "1 tablet", null, "2026-11-18T14:00:00.000Z"],
        [APAP, "given", "2 tablets", null, "2026-11-18T14:00:00.000Z"],
      ],
    ],
    [
      "gave metformin yesterday. Lisinopril too, 6am and acetaminophen too, 7am",
      [
        [MET, "given", "1 tablet", null, yesterday],
        [LIS, "given", "1 tablet", null, "2026-11-18T14:00:00.000Z"],
        [APAP, "given", "2 tablets", null, "2026-11-18T15:00:00.000Z"],
      ],
    ],
    // A thousands comma parts no detail: the day still carries.
    [
      "gave lisinopril yesterday. Metformin 1,000 mg too",
      [
        [LIS, "given", "1 tablet", null, yesterday],
        [MET, "given", "1,000 mg", null, yesterday],
      ],
    ],
    // A detail with its own day replaces it.
    [
      "gave metformin yesterday and lisinopril too, today at 6am",
      [
        [MET, "given", "1 tablet", null, yesterday],
        [LIS, "given", "1 tablet", null, sixAm],
      ],
    ],
    // A dose given when the one before was keeps that time past an amount.
    [
      "gave metformin yesterday and lisinopril too, 2 tablets",
      [
        [MET, "given", "1 tablet", null, yesterday],
        [LIS, "given", "2 tablets", null, yesterday],
      ],
    ],
    // A detail before any dose changes nothing.
    ["7:10 AM, metformin given", [["note"], [MET, "given", "1 tablet", null, now]]],
  ])("%s", (line, expected) => {
    expect(entries(line)).toEqual(expected);
  });
});

describe("a rated symptom taken back past a comma", () => {
  // A piece that only negates the rated symptom before it takes it back: the
  // dose is still logged, the symptom is not. A negation of something else
  // leaves the symptom logged.
  test.each([
    ["took metformin Headache 6, did not occur", true],
    ["took metformin headache 6, didn't happen", true],
    ["took metformin Headache 6, never mind", true],
    ["took metformin Headache 6, could not eat", false],
    ["took metformin Headache 6, the walk did not happen", false],
    ["took metformin Headache 6, not resolved", false],
    ["took metformin headache 6, not absent", false],
    ["took metformin pain 6, not none", false],
    ["took metformin nausea 3, not denied", false],
  ])("%s", (line, takenBack) => {
    const parts = parse(line);
    expect(parts.filter((p) => p.readings[0]!.kind === "dose").map((p) => p.text)).toEqual([
      "took metformin",
    ]);
    expect(parts.some((p) => p.readings[0]!.kind === "symptom")).toBe(!takenBack);
  });
});

describe("a brand name beside another medication", () => {
  // "Tylenol" names Acetaminophen through its directions: beside another
  // medication's name the line splits as it does with "acetaminophen", each
  // dose with its own status, and a "no" before it is its own, not the next
  // verb's.
  const doses = (line: string) =>
    parse(line).map((p) => {
      const a = action(p.readings[0]!);
      return a.type === "logDose" ? [a.medicationId, a.status] : [p.readings[0]!.kind];
    });
  test.each([
    [
      "refused metformin given tylenol and lisinopril",
      [
        [MET, "refused"],
        [APAP, "given"],
        [LIS, "given"],
      ],
    ],
    [
      "refused metformin given TYLENOL and lisinopril",
      [
        [MET, "refused"],
        [APAP, "given"],
        [LIS, "given"],
      ],
    ],
    [
      "Tylenol given metformin refused",
      [
        [APAP, "given"],
        [MET, "refused"],
      ],
    ],
    ["no tylenol 2 tabs gave metformin", [["note"], [MET, "given"]]],
    ["no tylenol but metformin was given", [["note"], [MET, "given"]]],
  ])("%s", (line, expected) => {
    expect(doses(line)).toEqual(expected);
    expect(doses(line.replace(/tylenol/i, "acetaminophen"))).toEqual(expected);
  });
});

describe("a sentence saying a dose was never got", () => {
  // It says no to its own medication, not to the doses before it: each keeps its own status.
  const doses = (line: string) =>
    parse(line).map((p) => {
      const a = action(p.readings[0]!);
      return a.type === "logDose" ? [a.medicationId, a.status] : [p.readings[0]!.kind];
    });
  test.each([
    [
      "Gave metformin. Never got lisinopril",
      [
        [MET, "given"],
        [LIS, "skipped"],
      ],
    ],
    [
      "Metformin given. Didn't get lisinopril.",
      [
        [MET, "given"],
        [LIS, "skipped"],
      ],
    ],
    [
      "Gave metformin and acetaminophen! Never got lisinopril",
      [
        [MET, "given"],
        [APAP, "given"],
        [LIS, "skipped"],
      ],
    ],
    ["Gave metformin. Never got tylenol", [[MET, "given"], ["note"]]],
  ])("%s", (line, expected) => {
    expect(doses(line)).toEqual(expected);
  });
});

describe("a refusal and a given said of one dose settle by what was said last", () => {
  /** Each part's kind, with a dose's medication and status. */
  const entries = (line: string) =>
    parse(line).map((p) => {
      const a = action(p.readings[0]!);
      return a.type === "logDose" ? [a.medicationId, a.status] : [p.readings[0]!.kind];
    });

  test.each([
    // A refusal taken back later in the line, whichever its words, in one piece or past "and" or a comma.
    ["she refused metformin but took it later", [[MET, "given"]]],
    ["she declined metformin but took it later", [[MET, "given"]]],
    ["she wouldn't take metformin but took it later", [[MET, "given"]]],
    ["she said no to metformin and it was given later", [[MET, "given"]]],
    ["she refused metformin and it was given later", [[MET, "given"]]],
    ["she refused the metformin, then took it", [[MET, "given"]]],
    ["lisinopril, she said no but took it", [[LIS, "given"]]],
    ["she said no but took it, lisinopril", [[LIS, "given"]]],
    // A reason for the refusal doesn't stop a giving said after it.
    ["She said no to metformin because of nausea but took it later", [[MET, "given"]]],
    ["refused metformin due to nausea but took it later", [[MET, "given"]]],
    ["declined metformin since she felt sick, then took it", [[MET, "given"]]],
    // A passive giving, with helpers and when between: "it has been given", "it was eventually given".
    ["She said no to metformin but it has been given", [[MET, "given"]]],
    ["She said no to metformin but it was eventually given", [[MET, "given"]]],
    ["She said no to metformin but it has now been given", [[MET, "given"]]],
    ["she declined metformin but it was finally given", [[MET, "given"]]],
    // A giving inside a reason or condition, taken elsewhere or not yet done gives nothing.
    ["held metformin because it was given late", [[MET, "skipped"]]],
    ["refused metformin but took it back to the pharmacy", [[MET, "refused"]]],
    ["refused metformin, try to give it later", [[MET, "refused"], ["note"]]],
    // A giving said as when, before the hold or refusal, never takes it back.
    ["Held metformin after it was given at 6am", [[MET, "skipped"]]],
    ["held metformin once it was given", [[MET, "skipped"]]],
    ["held metformin when it was given", [[MET, "skipped"]]],
    ["held metformin following it being given", [[MET, "skipped"]]],
    ["held metformin before it was given", [[MET, "skipped"]]],
    ["skipped metformin after it was given at 6am", [[MET, "skipped"]]],
    ["refused metformin after it was given", [[MET, "refused"]]],
    ["she said no to metformin when it was given", [[MET, "refused"]]],
    ["she refused metformin once it was given", [[MET, "refused"]]],
    ["refused metformin once given", [[MET, "refused"]]],
    ["held metformin after she took it at 6am", [[MET, "skipped"]]],
    ["held metformin after the dose was given", [[MET, "skipped"]]],
    ["held metformin when mom gave it", [[MET, "skipped"]]],
    ["held metformin after she said she took it", [[MET, "skipped"]]],
    // A time said before a giving of its own still takes back.
    ["she said no to metformin but after lunch she took it", [[MET, "given"]]],
    ["she said no to metformin but after lunch took it", [[MET, "given"]]],
    ["she refused metformin but after dinner it was given", [[MET, "given"]]],
    ["she said no to metformin but after a while she took it", [[MET, "given"]]],
    ["she said no to metformin but when she woke up she took it", [[MET, "given"]]],
    ["held metformin but took it after lunch", [[MET, "given"]]],
    // Still refused when the giving is negated.
    ["she refused metformin and it was not given", [[MET, "refused"], ["note"]]],
    ["She said no to metformin but it has never been given", [[MET, "refused"]]],
    ["She said no to metformin but it has not been given", [[MET, "refused"]]],
    ["She said no to metformin but it was eventually not given", [[MET, "refused"]]],
    ["She said no to metformin but it should have been given", [[MET, "refused"]]],
    ["She said no to metformin but it was supposed to be given", [[MET, "refused"]]],
    ["She said no to metformin but it was eventually given back", [[MET, "refused"]]],
    // "did take it" takes back; a plan, a question or a negation doesn't.
    ["She said no to metformin but she did take it", [[MET, "given"]]],
    ["she refused metformin but did take it", [[MET, "given"]]],
    ["she said no to metformin but she did eventually take it", [[MET, "given"]]],
    ["she said no to metformin but I did give it", [[MET, "given"]]],
    ["she said no to metformin but she will take it", [[MET, "refused"]]],
    ["she said no to metformin but she should take it", [[MET, "refused"]]],
    ["she said no to metformin but she might take it", [[MET, "refused"]]],
    ["she said no to metformin but she didn't take it", [[MET, "refused"]]],
    ["she said no to metformin but she did not take it", [[MET, "refused"]]],
    ["she said no to metformin but did she take it", [[MET, "refused"]]],
    ["she refused metformin but did take it back", [[MET, "refused"]]],
    // A giving said as maybe, ought or hoped, in its own clause, takes back nothing.
    ["Refused metformin but she might have taken it", [[MET, "refused"]]],
    ["Refused metformin but she should have taken it", [[MET, "refused"]]],
    ["Refused metformin but she should've taken it", [[MET, "refused"]]],
    ["She held metformin but she may have taken it", [[MET, "skipped"]]],
    ["Declined metformin but she could have taken it", [[MET, "refused"]]],
    ["She said no to metformin but she must have taken it", [[MET, "refused"]]],
    ["Refused metformin but she ought to have taken it", [[MET, "refused"]]],
    ["Refused metformin but hopefully she took it", [[MET, "refused"]]],
    ["Refused metformin but I hope she took it", [[MET, "refused"]]],
    ["Declined metformin but maybe it was given", [[MET, "refused"]]],
    ["She held metformin but she probably took it", [[MET, "skipped"]]],
    ["She said no to metformin but perhaps she took it", [[MET, "refused"]]],
    ["Refused metformin but possibly it was given", [[MET, "refused"]]],
    // One said in an earlier clause doesn't stop a giving of its own.
    ["She refused metformin maybe because of nausea but took it later", [[MET, "given"]]],
    // A giving after one medication's refusal takes back no other's said before it.
    ["lisinopril refused she said no to metformin but took it later", [[LIS, "refused"]]],
    ["skipped lisinopril she said no to metformin but took it later", [[LIS, "skipped"]]],
    ["refused lisinopril she said no to metformin but took it later", [[LIS, "refused"]]],
    ["lisinopril skipped she said no to metformin but took it later", [[LIS, "skipped"]]],
    ["declined lisinopril she said no to metformin but took it later", [[LIS, "refused"]]],
    ["lisinopril refused she said no to metformin but then took it", [[LIS, "refused"], ["note"]]],
    ["lisinopril refused she said no to metformin because of nausea but took it later", [[LIS, "refused"]]],
    ["lisinopril she said no to metformin but took it later", [[LIS, "refused"]]],
    ["lisinopril she didn't want metformin but took it later", [[LIS, "refused"]]],
    ["lisinopril refused metformin but took it later", [[LIS, "refused"]]],
    ["lisinopril refused she said no to metformin but it has been given", [[LIS, "refused"]]],
    // Its own refusal said again still takes back.
    ["metformin refused she said no to metformin but took it later", [[MET, "given"]]],
    // A dose given before the refusal stays given.
    ["gave lisinopril she said no to metformin but took it later", [[LIS, "given"]]],
    [
      "lisinopril refused she declined metformin but took it later",
      [
        [LIS, "refused"],
        [MET, "given"],
      ],
    ],
    // A refusal after the dose given takes it back.
    ["gave metformin 10 mg refused, I mean 5 mg", [[MET, "refused"]]],
    ["gave metformin but she refused it", [[MET, "refused"]]],
    // Not a refusal of something else.
    ["gave metformin but she refused lunch", [[MET, "given"]]],
    // A refusal of one medication and a giving of another are each their own.
    [
      "she said no to metformin but took lisinopril",
      [
        [MET, "refused"],
        [LIS, "given"],
      ],
    ],
  ])("%s", (line, expected) => {
    expect(entries(line)).toEqual(expected);
  });
});

describe("a clear symptom inside a rambling line is its own entry, the chat around it dropped", () => {
  /** Each part's best kind, and a symptom's name, severity and note. */
  const symptoms = (line: string, over?: Partial<QuickEntryContext>) =>
    parse(line, over).map((p) => {
      const a = action(p.readings[0]!);
      return a.type === "logSymptom" ? [a.name, a.severity, a.note] : [p.readings[0]!.kind];
    });

  test.each([
    ["ok quick one im in the car park lol, moms got the chills", [["Chills", null, null]]],
    [
      "Okay so I'm about to run out the door, I have like two minutes, but um, Dad's got a cough, so I'm just putting that in here.",
      [["Cough", null, null]],
    ],
    // A rating's own words ("0 to 10") name no symptom and rate nothing.
    [
      "so we did the whole 0 to 10 thing, he rolled his eyes at me obviously, headache's a 4",
      [["Headache", 4, null]],
    ],
    // Care the writer gave stays a note before it; only the chat is dropped.
    [
      "So I'm helping Mom with her socks, and I've got a work call coming up, but anyway both her ankles are swollen, just so everybody knows.",
      [["note"], ["Swelling", null, "both ankles"]],
    ],
    // A rating in a piece after its symptom's is its severity; a place after it, its note.
    [
      "sorry typing w one hand here, shes dizzy and i asked her for a number and she goes 5",
      [["Dizziness", 5, null]],
    ],
    [
      "gotta run but b4 i forget, mom is getting cramps, its in her calves, ok bye",
      [["Cramps", null, "calves"]],
    ],
  ])("%s", (line, expected) => {
    expect(symptoms(line)).toEqual(expected);
  });

  test.each([
    // Prose with no clear symptom stays one note; a thing called a pain is no symptom.
    ["Mom was in good spirits, we watched a film", [["note"]]],
    ["Parking is a pain, I was late, she slept", [["note"]]],
    ["she was tired, rested after lunch", [["note"]]],
    // A line opening with an event stays an event; a forced note stays whole.
    ["Dr Lee friday 2pm, she has a headache, I will bring the card", [["event"]]],
    ["n: ok quick one, moms got the chills", [["note"]]],
    // Care words beside it are no chat: they stay a note.
    ["the client is dizzy, I called the ER", [["Dizziness", null, null], ["note"]]],
  ])("stays as it was: %s", (line, expected) => {
    expect(symptoms(line)).toEqual(expected);
  });

  // Only chat is dropped: a piece of care beside the symptom stays a note, without the chat.
  test.each([
    ["ok quick one, moms got the chills, she didnt eat lunch", "Chills", "she didnt eat lunch"],
    ["sorry its late, she has a cough, BP was high this morning", "Cough", "BP was high this morning"],
    ["just checking in, she has a rash, she refused her shower", "Rash", "she refused her shower"],
    ["sorry all, she is tired, skipped dinner", "Fatigue", "skipped dinner"],
    // Care the writer gave, told in the first person, is no chat.
    ["she has a cough, we called her neurologist", "Cough", "we called her neurologist"],
    ["just checking in, she has a rash, I put cream on it", "Rash", "I put cream on it"],
    [
      "ok quick one, moms got the chills, I gave her soup and she ate it",
      "Chills",
      "I gave her soup and she ate it",
    ],
    [
      "sorry its late, dad has a headache, we were out of tylenol so i ran to the store",
      "Headache",
      "we were out of tylenol so i ran to the store",
    ],
    // Care missed or written down is no chat about the logging; chat in the same piece leaves the care.
    ["she has a cough, I forgot her inhaler", "Cough", "I forgot her inhaler"],
    ["mom has a headache, I wrote her BP down", "Headache", "I wrote her BP down"],
  ])("keeps the care beside it: %s", (line, name, note) => {
    const parts = parse(line);
    expect(parts.map((p) => p.readings[0]!.kind)).toEqual(["symptom", "note"]);
    expect(symptoms(line)[0]).toEqual([name, null, null]);
    expect(noteText(parts[1]!.readings[0]!)).toBe(note);
  });

  test.each([
    ["sorry its late gave her ice, dad has a headache", "Headache", "gave her ice"],
    [
      "she has a cough, just letting you know we called the neurologist",
      "Cough",
      "we called the neurologist",
    ],
  ])("keeps the care beside chat in its piece: %s", (line, name, care) => {
    const parts = parse(line);
    const symptom = parts.findIndex((p) => p.readings[0]!.kind === "symptom");
    expect(parts.map((p) => p.readings[0]!.kind).sort()).toEqual(["note", "symptom"]);
    expect(symptoms(line)[symptom]).toEqual([name, null, null]);
    expect(noteText(parts[1 - symptom]!.readings[0]!)).toContain(care);
  });

  test("a group's own spelling of a symptom's word is kept over the usual name", () => {
    const own = { symptoms: [{ name: "Dizzy" }] } as Partial<QuickEntryContext>;
    expect(symptoms("ok quick one, she's dizzy", own)).toEqual([["Dizzy", null, null]]);
    expect(symptoms("ok quick one, she's dizzy")).toEqual([["Dizziness", null, null]]);
  });
});

describe("food and drink", () => {
  /** What each part's best reading logs: a food's portion, a drink's mL, a symptom's name. */
  const foods = (line: string) =>
    parse(line).map((p) => {
      const a = action(p.readings[0]!);
      if (a.type === "logSymptom") return a.name;
      if (a.type !== "logNutrition") return p.readings[0]!.kind;
      return a.item === "food" ? [a.portion, a.title] : [Math.round(a.volume), a.title];
    });

  test.each([
    ["had a quarter of breakfast", "quarter", "breakfast"],
    ["had most of supper", "threeQuarters", "supper"],
    ["had her lunch", "all", "lunch"],
    ["had half lunch with her meds", "half", "lunch"],
  ])("%s is a food", (line, portion, title) => {
    expect(foods(line)).toEqual([[portion, title]]);
  });

  test.each(["drank 8 oz water and ate half lunch", "drank 8 oz water ate half lunch"])(
    "%s is a drink and a food",
    (line) => {
      expect(foods(line)).toEqual([
        [237, "water"],
        ["half", "lunch"],
      ]);
    },
  );

  test("a food said after a dose is its own part", () => {
    expect(read("gave metformin ate half lunch")).toEqual([
      ["dose", "gave metformin"],
      ["nutrition", "ate half lunch"],
    ]);
  });

  test.each(["had tylenol", "had lunch had tylenol"])(
    "%s: had with a known medication stays a dose",
    (line) => {
      const lead = parse(line).map((p) => p.readings[0]!);
      expect(lead.map((r) => r.kind)).not.toContain("nutrition");
      expect(lead.map(action)).toContainEqual(
        expect.objectContaining({ type: "logDose", medicationId: APAP }),
      );
    },
  );

  test.each([
    "had all her meds",
    "had most of her meds",
    "had half of her pills",
    "had half of her drops",
    "had a quarter tab",
  ])("%s: had with a medication word is no food", (line) => {
    expect(parse(line).flatMap((p) => p.readings.map((r) => r.kind))).not.toContain("nutrition");
  });

  test("eating nothing keeps the symptom beside it", () => {
    expect(foods("ate nothing, nauseous")).toEqual([["none", null], "Nausea"]);
  });
});
