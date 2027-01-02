import type { QuickEntryContext } from "./quickEntry";

import { describe, expect, test } from "vitest";
import { parseQuickEntry } from "./quickEntry";

// A value taken back in speech with a plain "no", "wait", "hang on", "actually", "well" or "let me look again":
// the one said after it takes the place of the one of its kind before. Each line is made up.

const MET = "11111111-1111-4111-8111-111111111111";
const LIS = "22222222-2222-4222-8222-222222222222";
const TYL = "33333333-3333-4333-8333-333333333333";

const context: QuickEntryContext = {
  now: new Date("2026-11-19T22:00:00Z"),
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [
    { id: MET, name: "Metformin", strength: "500 mg", dose: "1 tablet" },
    { id: LIS, name: "Lisinopril", strength: "10 mg", dose: "1 tablet" },
    { id: TYL, name: "Tylenol", strength: "500 mg", dose: "1 tablet" },
  ],
  providers: [],
};

const clock = (at: Date | string) =>
  new Date(at).toLocaleTimeString("en-US", { timeZone: context.timeZone, timeStyle: "short" });

/** Each record of a line in a few words, in order. */
const said = (line: string) =>
  parseQuickEntry(line, context).parts.flatMap((part) =>
    part.readings[0]!.actions.map((action) => {
      switch (action.type) {
        case "logVital":
          return action.readings
            .map((one) =>
              one.type === "bloodPressure" ? `bp ${one.systolic}/${one.diastolic}` : `${one.type}`,
            )
            .join();
        case "logDose":
          return `dose ${[MET, LIS, TYL].indexOf(action.medicationId)} ${action.amount} ${clock(action.occurredAt)}`;
        case "logSymptom":
          return `${action.name} ${action.severity}`;
        case "addNote":
          return "note";
        default:
          return action.type;
      }
    }),
  );

describe("a value put right in speech", () => {
  test.each([
    ["Her blood pressure was 130 over 80, no, 138 over 80", "bp 138/80"],
    ["BP 130/80, no, 138/80", "bp 138/80"],
    ["bp 130/80 no sorry 138/82", "bp 138/82"],
    ["Blood pressure 130, no, 138 over 80", "bp 138/80"],
    ["Blood pressure 120 over 70. Hang on, 126 over 74.", "bp 126/74"],
    ["I gave her metformin, wait, it was the lisinopril", "dose 1 1 tablet 2:00 PM"],
    ["Gave two Tylenol, actually just one, at 1:15", "dose 2 one tablet 1:15 PM"],
    ["Blood pressure was about 130, no, 138 over 80", "bp 138/80"],
    ["Gave two Tylenol at 1:15, no, just one", "dose 2 one tablet 1:15 PM"],
    ["She had her metformin at 10, no, more like 11 this morning", "dose 0 1 tablet 11:00 AM"],
    ["Her pain is a 6, well, she says it's a 7 now", "Pain 7"],
    ["130, no, 138 over 80", "bp 138/80"],
    ["138 over 80", "bp 138/80"],
    // One dose, said again with how it went, in any order.
    ["Gave two Tylenol, wait, one Tylenol given", "dose 2 one tablet 2:00 PM"],
    ["Gave two Tylenol, wait, gave one Tylenol", "dose 2 one tablet 2:00 PM"],
    ["Gave her two Tylenol. Wait, I gave her one Tylenol.", "dose 2 one tablet 2:00 PM"],
    ["Gave two tablets of Tylenol, wait, gave one tablet of Tylenol", "dose 2 one tablet 2:00 PM"],
    ["Gave two Tylenol to mom for her headache, wait, gave one Tylenol to mom", "dose 2 one tablet 2:00 PM"],
    // The reason, whole or in part, in either one, is the same dose's.
    ["Gave two caplets of Tylenol, wait, gave one caplet of Tylenol", "dose 2 null 2:00 PM"],
    [
      "Gave two Tylenol, for her headache, wait, gave one Tylenol, for her headache",
      "dose 2 one tablet 2:00 PM",
    ],
    [
      "Gave two Tylenol for her headache and nausea, wait, gave one Tylenol for her headache and nausea",
      "dose 2 one tablet 2:00 PM,Nausea null",
    ],
    [
      "Gave two Tylenol, wait, gave one Tylenol and metformin",
      "dose 2 one tablet 2:00 PM,dose 0 1 tablet 2:00 PM",
    ],
    // Its form, whom it was for and why are no second dose, nor is another sentence's time.
    ...[
      "Gave two Tylenol tablets, wait, gave one Tylenol tablet",
      "Gave two Tylenol to mom, wait, gave one Tylenol",
      "Gave two Tylenol for her headache. Wait, gave one Tylenol.",
      "Gave two Tylenol tablets to mom for her headache, wait, gave one Tylenol",
    ].map((line): [string, string] => [line, "dose 2 one tablet 2:00 PM"]),
    ["Gave two Tylenol. Wait, gave one Tylenol. BP 130/80 at 9", "dose 2 one tablet 2:00 PM,bp 130/80"],
    [
      "Gave two Tylenol. Wait, gave one Tylenol. Gave metformin at 9",
      "dose 2 one tablet 2:00 PM,dose 0 1 tablet 9:00 AM",
    ],
    ["Gave metformin at 8. Wait, it was 9", "dose 0 1 tablet 9:00 AM"],
    ["Tylenol at three. Hang on. It was two thirty", "dose 2 1 tablet 2:30 AM"],
    ["Tylenol at three, no, two thirty", "dose 2 1 tablet 2:30 AM"],
    // "well" before a part of the day alone is chatter, and costs no dose.
    [
      "She had her metformin at 8 this morning and morning everyone, well afternoon",
      "dose 0 1 tablet 8:00 AM,note",
    ],
  ])("%s", (line, record) => {
    expect(said(line)).toEqual(record.split(","));
  });

  test.each(["at 9", ", at 9"])("a value put right from the sentence before has its own time (%s)", (at) => {
    const parts = parseQuickEntry(`BP 130/80. Wait, 138/82 ${at}`.replace(" ,", ","), context).parts;
    const actions = parts.flatMap((part) => part.readings[0]!.actions);
    expect(actions).toMatchObject([{ type: "logVital", readings: [{ systolic: 138, diastolic: 82 }] }]);
    expect(actions.map((one) => "occurredAt" in one && clock(one.occurredAt))).toEqual(["9:00 AM"]);
  });

  test("a temperature looked at again", () => {
    const [part] = parseQuickEntry("Temp was 99.1, let me look again, 100.1", context).parts;
    expect(part!.readings[0]!.actions).toMatchObject([
      { type: "logVital", readings: [{ type: "temperature", value: expect.closeTo(37.83, 1) as number }] },
    ]);
  });

  // Which of the two it puts right is a guess, and a wrong pressure is never offered ("130 over 138").
  test.each(["BP 130 over 80, no, 138", "BP 130 over 80, sorry, 85"])("%s stays a note", (line) => {
    expect(said(line)).toEqual(["note"]);
  });
});

/** Every vital a line reads, by what it is: the upper number, or the value. */
const vitals = (line: string) =>
  parseQuickEntry(line, context).parts.flatMap((part) =>
    part.readings[0]!.actions.flatMap((action) =>
      action.type === "logVital"
        ? action.readings.map((one) =>
            one.type === "bloodPressure"
              ? `bp ${one.systolic}/${one.diastolic}`
              : `${one.type} ${"value" in one ? one.value : ""}`,
          )
        : [],
    ),
  );

describe("a blood pressure put right leaves every other vital as said", () => {
  test.each([
    ["Blood pressure 130 over 80, pulse 72, no, 138 over 82", ["bp 138/82", "heartRate 72"]],
    ["BP 130 over 80, oxygen 97, sorry, 138 over 80", ["bp 138/80", "spo2 97"]],
    ["BP 130/80 pulse 72, sorry, 138/82", ["bp 138/82", "heartRate 72"]],
    ["BP 130/80. Pulse 72. Wait, 138/82", ["bp 138/82", "heartRate 72"]],
    ["BP 130/80. Pulse 72 bpm. Oxygen is 97. Hang on, 138 over 82", ["bp 138/82", "heartRate 72", "spo2 97"]],
    // Past a sentence of anything else, both stay to choose from.
    ["BP 130/80. Gave metformin. Pulse 72. Wait, 138/82", ["bp 130/80", "heartRate 72", "bp 138/82"]],
    ["BP 130/80 at 8. Pulse 72. Wait, 138/82 at 9", ["bp 130/80", "heartRate 72", "bp 138/82"]],
    ["BP 130/80 at 8. Wait, 138/82 at 9", ["bp 130/80", "bp 138/82"]],
    ["Gave metformin and BP 130/80 at 8. Wait, 138/82 at 9", ["bp 130/80", "bp 138/82"]],
    ["BP 130/80 at 8 in the morning. Wait, 138/82 at 8 at night", ["bp 130/80", "bp 138/82"]],
    ["BP 130/80 at 8 yesterday. Wait, 138/82 at 8 today", ["bp 130/80", "bp 138/82"]],
    ["BP 130/80 at 8. Wait, 138/82 at 8 pm", ["bp 130/80", "bp 138/82"]],
    // One time said two ways is one reading, and another entry's time is none of its own.
    ["BP 130/80 at 8 am. Wait, 138/82 at 8:00", ["bp 138/82"]],
    ["Pain 5 at 8, BP 130/80, wait, 138/82 at 9", ["bp 138/82"]],
    // A time or "percent" belongs to the other vital, and a later sentence's time to neither.
    ["BP 130/80. Oxygen 97 percent at 8. Wait, 138/82", ["bp 138/82", "spo2 97"]],
    ["BP 130/80. Pulse 72. Wait, 138/82. Gave metformin at 9", ["bp 138/82", "heartRate 72"]],
    ["Pulse 72. Wait, 138 over 82", ["heartRate 72", "bp 138/82"]],
    ["Oxygen 97, wait, 138 over 82", ["spo2 97", "bp 138/82"]],
  ])("%s", (line, said) => {
    expect(vitals(line)).toEqual(said);
  });
});

describe("a medicine with its own status after a pause costs no dose said before", () => {
  const doses = (line: string) =>
    parseQuickEntry(line, context).parts.flatMap((part) =>
      part.readings[0]!.actions.flatMap((action) =>
        action.type === "logDose"
          ? [`${[MET, LIS, TYL].indexOf(action.medicationId)} ${action.status} ${clock(action.occurredAt)}`]
          : [],
      ),
    );
  test.each([
    [
      "Gave lisinopril and metformin. Wait, lisinopril refused",
      ["1 given 2:00 PM", "0 given 2:00 PM", "1 refused 2:00 PM"],
    ],
    [
      "Gave metformin at 8 and lisinopril at 9. Wait, Tylenol given",
      ["0 given 8:00 AM", "1 given 9:00 AM", "2 given 2:00 PM"],
    ],
    ["Gave two Tylenol at 8. Hold on, one Tylenol given at 12", ["2 given 8:00 AM", "2 given 12:00 PM"]],
    ["Gave Tylenol at 8, wait, at 9 gave Tylenol", ["2 given 8:00 AM", "2 given 9:00 AM"]],
    ["Gave two Tylenol, wait, gave one more Tylenol", ["2 given 2:00 PM", "2 given 2:00 PM"]],
    ["Gave Tylenol, wait, gave Tylenol, another one", ["2 given 2:00 PM", "2 given 2:00 PM"]],
    // Told apart by a meal, or by what happened between.
    ...[
      "Gave Tylenol with breakfast. Wait, gave Tylenol with dinner",
      "Gave two Tylenol after lunch. Wait, gave one Tylenol after dinner",
      "At lunch gave two Tylenol, wait, gave one Tylenol",
      "Gave two Tylenol, wait, gave one Tylenol before bed",
      "Gave Tylenol, she threw it up, wait, gave Tylenol",
      "Gave Tylenol, wait, gave Tylenol because she threw it up",
      "Gave Tylenol, wait, gave Tylenol, she threw up the other dose",
    ].map((line): [string, string[]] => [line, ["2 given 2:00 PM", "2 given 2:00 PM"]]),
    ...[
      "Gave two tablets of Tylenol, wait, gave one more tablet of Tylenol",
      "Gave two tablets of Tylenol to mom, wait, gave one tablet of Tylenol to dad",
      "Gave two Tylenol, to mom, wait, gave one Tylenol, to dad",
      "Gave two Tylenol to her, wait, gave one Tylenol to her husband",
      "Gave mom two tablets of Tylenol, wait, gave dad one tablet of Tylenol",
      "Gave two Tylenol to mom, wait, gave one Tylenol tablet, um, to dad",
      "Gave two Tylenol to mom, wait, gave one Tylenol. To dad.",
      "Gave her husband two tablets of Tylenol, wait, gave her one tablet of Tylenol",
      "Gave two tablets of Tylenol to mom, wait, gave one tablet of Tylenol and gave it to dad",
    ].map((line): [string, string[]] => [line, ["2 given 2:00 PM", "2 given 2:00 PM"]]),
    ["Gave two Tylenol, wait, one Tylenol refused", ["2 given 2:00 PM", "2 refused 2:00 PM"]],
    // … and by a time in a sentence that only goes on about the new one.
    ["Gave two Tylenol. Wait, gave one Tylenol. At 9.", ["2 given 2:00 PM", "2 given 9:00 AM"]],
    ["Gave two Tylenol. Wait, gave one Tylenol. An hour ago", ["2 given 2:00 PM", "2 given 1:00 PM"]],
    ...["That was at 9", "After lunch.", "It was later", "She is fine. That was after lunch"].map(
      (more): [string, string[]] => [
        `Gave two Tylenol. Wait, gave one Tylenol. ${more}`,
        ["2 given 2:00 PM", "2 given 2:00 PM"],
      ],
    ),
    // … whoever is said to have given it.
    ...[
      "Mom took it at 9.",
      "Dad gave it at 9.",
      "The nurse gave it at 9.",
      "She had that one with her lunch.",
    ].map((more): [string, string[]] => [
      `Gave two Tylenol. Wait, gave one Tylenol. ${more}`,
      ["2 given 2:00 PM", "2 given 2:00 PM"],
    ]),
    // … not by the time of something else that is told.
    ...[
      "She had lunch this afternoon",
      "She had one cookie at noon",
      "She ate lunch at noon",
      "Lunch was at noon",
      "The doctor called at 9",
      "Doctor visit next week",
    ].map((more): [string, string[]] => [
      `Gave two Tylenol. Wait, gave one Tylenol. ${more}`,
      ["2 given 2:00 PM"],
    ]),
    // "too" with no other medicine before may be one more.
    ...["Tylenol taken too", "Tylenol, she took it too", "Tylenol, she also took it"].map(
      (again): [string, string[]] => [`Gave Tylenol. Wait, ${again}`, ["2 given 2:00 PM", "2 given 2:00 PM"]],
    ),
    // Told apart by whom it was for.
    ["Gave two Tylenol to mom, wait, gave one Tylenol to dad", ["2 given 2:00 PM", "2 given 2:00 PM"]],
    // How it went said past a comma.
    [
      "Gave lisinopril and metformin. Wait, lisinopril, she refused it",
      ["0 given 2:00 PM", "1 refused 2:00 PM"],
    ],
    // Past words that say nothing of it, a time or a strength; and where "no wait" is said of one of several.
    [
      "Gave lisinopril and metformin. Wait, lisinopril, at 9, she refused it",
      ["1 given 2:00 PM", "0 given 2:00 PM", "1 refused 9:00 AM"],
    ],
    [
      "Gave lisinopril and metformin. Wait, the lisinopril, 10 mg, she refused it",
      ["1 given 2:00 PM", "0 given 2:00 PM", "1 refused 2:00 PM"],
    ],
    ...[
      "Gave lisinopril and metformin. Wait, the lisinopril, um, she refused it",
      "Gave lisinopril and metformin. No wait, lisinopril, she refused it",
    ].map((line): [string, string[]] => [line, ["0 given 2:00 PM", "1 refused 2:00 PM"]]),
    ["Gave metformin, no wait, gave lisinopril", ["1 given 2:00 PM"]],
    [
      "Gave lisinopril and Tylenol, no wait, gave lisinopril and metformin",
      ["1 given 2:00 PM", "2 given 2:00 PM", "0 given 2:00 PM"],
    ],
    // An "and" after the comma may go on to how it went.
    ["Gave metformin. Wait, lisinopril, and she took it", ["0 given 2:00 PM", "1 given 2:00 PM"]],
    ["Gave metformin. Wait, lisinopril, and then she refused it", ["0 given 2:00 PM", "1 refused 2:00 PM"]],
    [
      "Gave lisinopril and metformin. Wait, lisinopril, and she refused it",
      ["0 given 2:00 PM", "1 refused 2:00 PM"],
    ],
    [
      "Gave lisinopril and metformin. Wait, lisinopril, at 9, and she refused it",
      ["1 given 2:00 PM", "0 given 2:00 PM", "1 refused 9:00 AM"],
    ],
    // One said given already and only confirmed is one dose; not where it was one more, or is taken back.
    [
      "Gave lisinopril and metformin. Wait, lisinopril, she took it too",
      ["1 given 2:00 PM", "0 given 2:00 PM"],
    ],
    [
      "Gave lisinopril and metformin. Wait, lisinopril, and she took it",
      ["1 given 2:00 PM", "0 given 2:00 PM"],
    ],
    ...[
      "Gave lisinopril and metformin. Wait, she already took lisinopril",
      "Gave lisinopril. Gave metformin. Wait, lisinopril, she took it too",
      "Gave lisinopril and metformin. Wait, lisinopril, yes, she took it",
      "Gave lisinopril and metformin. Wait, lisinopril, she took it too. BP 130/80",
      "Gave lisinopril and metformin. Wait, lisinopril, she took it too. She slept well",
      "Gave lisinopril and metformin. Wait, lisinopril, she took it too. She ate lunch",
      "Gave lisinopril and metformin. Wait, lisinopril, she took it too. She took a nap",
      "Gave lisinopril and metformin. Wait, I already gave lisinopril",
      "Gave lisinopril and metformin. Wait, she already had her lisinopril",
      "Gave lisinopril and metformin. Wait, I already had my lisinopril",
      // Something else, with a time or a refusal of its own.
      ...[
        "She took a nap at 9",
        "She ate lunch at 12",
        "She refused lunch",
        "She didn't eat lunch",
        "Mom was fussy",
        "Mom slept well",
        "She was nauseous and refused lunch",
        "Took her morning BP 130/80",
        "She had two headaches",
        "She was tired and refused to eat",
        "Nana slept well",
      ].map((more) => `Gave lisinopril and metformin. Wait, lisinopril, she took it. ${more}`),
    ].map((said): [string, string[]] => [said, ["1 given 2:00 PM", "0 given 2:00 PM"]]),
    [
      "Gave lisinopril and metformin. Wait, lisinopril, she took it too. Gave Tylenol",
      ["1 given 2:00 PM", "0 given 2:00 PM", "2 given 2:00 PM"],
    ],
    ...[
      "Twice",
      "Crushed in applesauce",
      "She had a dose",
      "Mom swallowed slowly",
      "She refused",
      "Two of them",
      "She took a nap at 9 and 2 at 10",
      "She had lunch at 12 then took at 1",
      "She took her lunch pills at 12",
      // A symptom or a vital beside how the dose went.
      "She was nauseous and refused",
      "Her pain was bad and she refused to",
      "She was nauseous and refused to eat or take",
      "Her pain was bad so she skipped",
      "BP was high so she took two",
      "She was dizzy so she didn't",
      "She was nauseous and declined",
      "She was nauseous and could not",
      "Her pain was bad, two tablets",
    ].map((more): [string, string[]] => [
      `Gave lisinopril and metformin. Wait, lisinopril, she took it. ${more}`,
      ["1 given 2:00 PM", "0 given 2:00 PM", "1 given 2:00 PM"],
    ]),
    // Nor what is said against it.
    ...[
      ["No she didn't", "skipped"],
      ["Actually she didn't", "skipped"],
      ["Refused", "given"],
      ["Wait, she refused", "refused"],
    ].map(([more, went]): [string, string[]] => [
      `Gave lisinopril and metformin. Wait, lisinopril, she took it too. ${more}`,
      ["1 given 2:00 PM", "0 given 2:00 PM", `1 ${went} 2:00 PM`],
    ]),
    ["Gave Tylenol. Wait, Tylenol, she took it", ["2 given 2:00 PM"]],
    ["Gave Tylenol. Wait, Tylenol, and she took it. She slept well", ["2 given 2:00 PM"]],
    ["Gave Tylenol. Wait, Tylenol, she took it. At 9", ["2 given 2:00 PM", "2 given 9:00 AM"]],
    [
      "Gave lisinopril at 8. Gave metformin. Wait, lisinopril, she took it too",
      ["1 given 8:00 AM", "0 given 2:00 PM", "1 given 2:00 PM"],
    ],
    // How it went, past an "and" with no comma or a yes, loses no other medicine.
    ...["lisinopril and she refused it", "lisinopril, yes, she refused it"].map((how): [string, string[]] => [
      `Gave lisinopril and metformin. Wait, ${how}`,
      ["0 given 2:00 PM", "1 refused 2:00 PM"],
    ]),
    ["Gave lisinopril and metformin. Wait, was lisinopril given?", ["1 given 2:00 PM", "0 given 2:00 PM"]],
    ...[
      "the whole dose",
      "the full dose",
      "her morning dose",
      "a full tablet",
      "the last one",
      "a shower",
    ].map((what): [string, string[]] => [
      `Gave lisinopril and metformin. Wait, lisinopril, and she took ${what}`,
      ["1 given 2:00 PM", "0 given 2:00 PM", "1 given 2:00 PM"],
    ]),
    // Not where more is said of it, which would go to the other medicine.
    [
      "Gave Tylenol and metformin. Wait, Tylenol taken, two of them",
      ["2 given 2:00 PM", "0 given 2:00 PM", "2 given 2:00 PM"],
    ],
    [
      "Gave Tylenol and metformin. Wait, Tylenol taken. Two of them",
      ["2 given 2:00 PM", "0 given 2:00 PM", "2 given 2:00 PM"],
    ],
    // Nor where the one before has a time of its own, or came back up.
    [
      "Gave Tylenol at 8 and metformin at 9. Hold on, Tylenol given",
      ["2 given 8:00 AM", "0 given 9:00 AM", "2 given 2:00 PM"],
    ],
    ["Gave Tylenol, she threw it up. Wait, Tylenol taken", ["2 given 2:00 PM", "2 given 2:00 PM"]],
    [
      "Gave lisinopril and metformin. Wait, lisinopril, she took it again",
      ["1 given 2:00 PM", "0 given 2:00 PM", "1 given 2:00 PM"],
    ],
    ["Gave metformin. Wait, lisinopril, she took it too", ["0 given 2:00 PM", "1 given 2:00 PM"]],
    ["Gave metformin. Wait, lisinopril, she didn't take it", ["0 given 2:00 PM", "1 refused 2:00 PM"]],
    ["Gave metformin, wait, it was the lisinopril, she took it with food", ["1 given 2:00 PM"]],
  ])("%s", (line, all) => {
    expect(doses(line)).toEqual(all);
  });

  test("a sentence about Mom is a note of its own after a dose given, and why one wasn't stays with it", () => {
    const notes = (line: string) =>
      parseQuickEntry(line, context).parts.map((part) => {
        const action = part.readings[0]!.actions[0]!;
        return action.type === "logDose" ? action.note : action.type;
      });
    expect(notes("Gave metformin. Mom slept well")).toEqual([null, "addNote"]);
    expect(notes("Gave metformin. Nana slept well")).toEqual([null, "addNote"]);
    expect(notes("Skipped metformin. Mom was asleep")).toEqual(["Mom was asleep"]);
    for (const amount of ["Mom had two", "Dad had 2"])
      expect(notes(`Gave metformin. ${amount}`)).toHaveLength(1);
  });

  test("yesterday's dose is not the one given now", () => {
    expect(doses("Gave Tylenol yesterday. Wait, Tylenol taken")).toHaveLength(2);
  });
});

describe("the same words that take nothing back", () => {
  test.each([
    ["Gave metformin, no pain", ["dose 0 1 tablet 2:00 PM", "No pain null"]],
    ["Pain 5, no, she didn't take it", ["Pain 5", "note"]],
    ["Pain 5, no, one of the kids visited", ["Pain 5", "note"]],
    ["She slept well, pain 3", ["note", "Pain 3"]],
    ["Pain 3, well, metformin at 9", ["Pain 3", "dose 0 1 tablet 9:00 AM"]],
    ["Gave Tylenol at 8, no, just one", ["dose 2 1 tablet 8:00 AM", "note"]],
    ["bp 130/80 at 8, 138/82 at 9", ["bp 130/80", "bp 138/82"]],
    ["Her weight is 130, no, bp 138 over 80", ["weight", "note", "bp 138/80"]],
    ["She ate 100 calories, no, 138 over 80", ["note", "bp 138/80"]],
    [
      "Gave metformin. Hold on, lisinopril given",
      ["dose 0 1 tablet 2:00 PM", "note", "dose 1 1 tablet 2:00 PM"],
    ],
    [
      "Gave metformin. Hold on, gave lisinopril",
      ["dose 0 1 tablet 2:00 PM", "note", "dose 1 1 tablet 2:00 PM"],
    ],
  ])("%s", (line, records) => {
    expect(said(line)).toEqual(records);
  });
});
