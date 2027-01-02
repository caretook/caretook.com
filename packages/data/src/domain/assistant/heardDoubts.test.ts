import type { QuickEntryContext } from "../../db/schema/assistant/quickEntry";

import { describe, expect, test } from "vitest";
import { heardDoubts, MOST_OFFERED } from "./heardDoubts";
import { parseQuickEntry } from "../../db/schema/assistant/quickEntry";

// What a heard line is doubted for. The group and every line are made up.
// The clock is fixed late in the evening in America/Los_Angeles, so a time
// said in a line has passed.

const MET = "11111111-1111-4111-8111-111111111111";
const LIS = "22222222-2222-4222-8222-222222222222";
const DON = "33333333-3333-4333-8333-333333333333";
const FUR = "44444444-4444-4444-8444-444444444444";
const LEE = "55555555-5555-4555-8555-555555555555";
const LAS = "66666666-6666-4666-8666-666666666666";
const LIP = "77777777-7777-4777-8777-777777777777";
const EVENING = "88888888-8888-4888-8888-888888888888";

const context = (over: Partial<QuickEntryContext> = {}): QuickEntryContext => ({
  now: new Date("2026-11-20T06:30:00Z"),
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [
    { id: MET, name: "Metformin", strength: "500 mg", dose: "1 tablet" },
    { id: LIS, name: "Lisinopril", strength: "10 mg", dose: "1 tablet" },
    { id: DON, name: "Donepezil", strength: "5 mg", dose: "1 tablet" },
    { id: FUR, name: "Furosemide", strength: "40 mg", dose: "1 tablet" },
  ],
  providers: [{ id: LEE, name: "Dr. Sandra Lee", type: "clinician" }],
  passes: [{ id: EVENING, name: "Evening meds", time: "20:00", open: 2 }],
  ...over,
});

const doubts = (line: string, over?: Partial<QuickEntryContext>) => {
  const group = context(over);
  return heardDoubts(line, (one) => parseQuickEntry(one, group).parts, group);
};
const brands = {
  medications: [
    { id: LAS, name: "Lasix", strength: "40 mg", dose: "1 tablet" },
    { id: LIP, name: "Lipitor", strength: "20 mg", dose: "1 tablet" },
  ],
};

describe("another medicine", () => {
  test("a name a few letters off is asked about, with its place in the text", () => {
    const line = "Gave metforman at 8";
    expect(doubts(line)).toEqual([
      { kind: "otherMedicine", heard: "metforman", start: 5, end: 14, names: ["Metformin"] },
    ]);
  });

  test.each([
    ["Took her met for men", "met for men", "Metformin"],
    ["Don't puzzle at 9 PM", "Don't puzzle", "Donepezil"],
  ])("ordinary words that sound like a medicine are asked about: %s", (line, heard, name) => {
    const [doubt, ...rest] = doubts(line);
    expect(doubt).toMatchObject({ kind: "otherMedicine", heard, names: [name] });
    expect(line.slice((doubt as { start: number }).start, (doubt as { end: number }).end)).toBe(heard);
    expect(rest).toEqual([]);
  });

  test("a short name is asked about only when the sounds match whole", () => {
    expect(doubts("she likes it better", brands)).toEqual([]);
    expect(doubts("gave her lay six this morning", brands)).toMatchObject([
      { kind: "otherMedicine", heard: "lay six", names: ["Lasix"] },
    ]);
  });

  test("a line that names a group medicine asks about no other by a sound that is only close", () => {
    expect(doubts("Gave metformin and don't puzzle")).toEqual([]);
  });

  test("a name already in the line is not asked about again", () => {
    expect(doubts("Gave lisinopril's evening dose, met for men too")).toMatchObject([
      { kind: "otherMedicine", names: ["Metformin"] },
    ]);
    expect(doubts("Gave metformin, met for men")).toEqual([]);
  });

  test("small words alone are never a medicine misheard", () => {
    expect(doubts("He became lightheaded when he stood up from the recliner")).toEqual([]);
  });

  test("a symptom line asks nothing", () => {
    expect(doubts("headache 6")).toEqual([]);
    expect(doubts("She felt dizzy after lunch")).toEqual([]);
  });

  test("a look-alike medicine is asked about, with the group's medicine that starts alike", () => {
    expect(doubts("Gave Lispro at 8")).toEqual([
      { kind: "otherMedicine", heard: "Lispro", start: 5, end: 11, names: ["Lisinopril"] },
    ]);
    // With nothing alike in the group, it is said to be none of the group's, and no other is offered for it.
    expect(doubts("Gave Lispro at 8", brands)).toEqual([
      { kind: "otherMedicine", heard: "Lispro", start: 5, end: 11, names: [] },
    ]);
  });

  test.each([
    ["Gave her Tylenol at eight", "Tylenol"],
    ["Took 500 mg of Vitamin C", "Vitamin C"],
    ["Tylenol, 2 tablets at 8", "Tylenol"],
    ["Gave her 2 tablets, Tylenol", "Tylenol"],
    ["Tylenol, gave her 2 tablets", "Tylenol"],
  ])(
    "a medicine the app knows and the group doesn't have is said to be none of theirs: %s",
    (line, heard) => {
      const group = context();
      const whose = (name: string) => (["Tylenol", "Vitamin C"].includes(name) ? "other" : undefined);
      const start = line.indexOf(heard);
      expect(heardDoubts(line, (one) => parseQuickEntry(one, group).parts, group, 0, whose)).toEqual([
        { kind: "otherMedicine", heard, start, end: start + heard.length, names: [] },
      ]);
    },
  );
});

describe("a medicine the app knows", () => {
  const known = ["Tylenol", "Iron", "Simvastatin", "Methotrexate", "Lovastatin"];
  const heard = (line: string, over?: Partial<QuickEntryContext>) => {
    const isMedicine = (name: string) => known.includes(name.charAt(0).toUpperCase() + name.slice(1));
    const group = context({ ...over, isMedicine });
    const theirs = group.medications.map((one) => one.name.toLowerCase());
    const whose = (name: string) =>
      theirs.includes(name.toLowerCase()) ? "ours" : isMedicine(name) ? "other" : undefined;
    return heardDoubts(line, (one) => parseQuickEntry(one, group).parts, group, 0, whose);
  };

  test("gets no other for it that is only spelled or sounds near", () => {
    const near = { medications: [{ id: LIP, name: "Atorvastatin" }, context().medications[0]!] };
    expect(heard("Gave her simvastatin at 8", near)).toMatchObject([{ heard: "simvastatin", names: [] }]);
    expect(heard("Gave her methotrexate at 8", near)).toMatchObject([{ heard: "methotrexate", names: [] }]);
  });

  test.each([
    ["She took her metformin and tylenol with breakfast", "tylenol"],
    ["She took tylenol and metformin", "tylenol"],
    ["Gave metformin with tylenol", "tylenol"],
    ["Gave metformin with her tylenol at 8", "tylenol"],
    ["Gave metformin with a dose of tylenol", "tylenol"],
    ["Gave metformin with her morning tylenol", "tylenol"],
  ])("is said to be none of theirs beside one of theirs: %s", (line, name) => {
    const start = line.indexOf(name);
    expect(heard(line)).toEqual([
      { kind: "otherMedicine", heard: name, start, end: start + name.length, names: [] },
    ]);
  });

  test.each(["Gave her 2 tablets for iron", "She took a walk, Tylenol later", "Gave metformin for her iron"])(
    "is not spoken of where it is only an aside, and no other is offered: %s",
    (line) => {
      expect(heard(line)).toEqual([]);
    },
  );
});

test.each(["Gave her methotrexate at 8", "Gave metformin at 8"])(
  "one the app knows, which may be theirs under a name no list has, is not asked about: %s",
  (line) => {
    const group = context({
      medications: [
        { id: LIP, name: "Metformn" },
        { id: LIP, name: "Paracetamol" },
      ],
    });
    const whose = (name: string) =>
      ["methotrexate", "metformin"].includes(name.toLowerCase()) ? "known" : undefined;
    expect(
      heardDoubts(line, (one) => parseQuickEntry(one, group).parts, group, 0, whose).filter(
        ({ kind }) => kind === "otherMedicine",
      ),
    ).toEqual([]);
  },
);

test.each(["Gave her Lanoxin at eight", "Gave Losartan 50 mg", "Lanoxin, gave 2 tablets"])(
  "one of the group's by its other name is no one else's, a look-alike too: %s",
  (line) => {
    const group = context(brands);
    const whose = (name: string) => (/^(?:lanoxin|losartan)$/i.test(name) ? "ours" : undefined);
    expect(heardDoubts(line, (one) => parseQuickEntry(one, group).parts, group, 0, whose)).toEqual([]);
  },
);

describe("a dose with no medicine", () => {
  test("offers the group's medicines", () => {
    // The medicine whose strength was said comes first.
    expect(doubts("Gave 10 mg at 8")).toEqual([
      { kind: "noMedicine", at: 15, names: ["Lisinopril", "Metformin", "Donepezil", "Furosemide"] },
    ]);
    // A reading said with its unit is no dose.
    expect(doubts("Glucose is 126 mg/dL")).toEqual([]);
    // A dose said in the same breath as a reading is still asked about.
    expect(doubts("Gave 10 mg at 8, pulse 72")).toMatchObject([{ kind: "noMedicine" }]);
    expect(doubts("Took 500 mg, sugar 110")).toMatchObject([{ kind: "noMedicine" }]);
    expect(doubts("Blood pressure 120/80 gave 10 mg")).toMatchObject([{ kind: "noMedicine" }]);
    // The name goes into the dose's own line, not a later entry's.
    expect(doubts("Gave 500 mg at 8 \ntodo: buy groceries")).toMatchObject([{ kind: "noMedicine", at: 16 }]);
    // A medicine named in another line says nothing of this dose: each line is doubted by itself.
    expect(doubts("Gave metformin at 8\nGave 10 mg at 12")).toEqual([
      { kind: "noMedicine", at: 36, names: ["Lisinopril", "Metformin", "Donepezil", "Furosemide"] },
    ]);
    expect(doubts("Gave metforman at 8\nGave 500 mg at\nGave lisinopril at 9")).toMatchObject([
      { kind: "otherMedicine", heard: "metforman", start: 5, end: 14 },
      { kind: "noMedicine", at: 34 },
      // The middle line's end, cut off, is still said though a line follows.
      { kind: "cutOff" },
    ]);
    // Lines typed before the first take aren't doubted, and an earlier take's cut-off end is still said, once.
    const group = context();
    const read = (one: string) => parseQuickEntry(one, group).parts;
    const typed = "Gave metforman at 7\n";
    expect(
      heardDoubts(`${typed}Gave 500 mg at\nGave lisinopril at`, read, group, typed.length),
    ).toMatchObject([{ kind: "noMedicine", at: typed.length + 14 }, { kind: "cutOff" }]);
    // A few are offered at most.
    const many = Array.from({ length: MOST_OFFERED + 2 }, (_, i) => ({
      id: `${i}9999999-9999-4999-8999-999999999999`,
      name: `Medicine${i}`,
    }));
    expect(doubts("Gave 2 tablets", { medications: many })).toMatchObject([
      { kind: "noMedicine", names: many.slice(0, MOST_OFFERED).map((one) => one.name) },
    ]);
  });

  test.each([
    "Gave her Zyrbolo at eight",
    "Gave Zyrbolo 10 mg",
    "Zyrbolo, 2 tablets at 8",
    "Gave her 2 tablets, Zyrbolo",
    "Took 2 tablets of Zyrbolo",
    "She skipped her morning Zyrbolo",
    "She took a walk",
    "Took her temperature",
    "She refused lunch",
    "Gave her 2 tablets, um, Zyrbolo",
    "Gave her 2 tablets, the Zyrbolo",
    "Gave her 2 tablets, I think it was Zyrbolo",
  ])("offers no other medicine where the line names something: %s", (line) => {
    expect(doubts(line)).toEqual([]);
  });

  test.each([
    "Gave 2 tablets",
    "She had 2 tablets at 8",
    "Gave her 10 mg orally Tuesday",
    "Gave her 2 tablets about half past eight",
    "Gave Mom 2 pills",
    "She took 10 mg with breakfast",
    "Gave her 10 mg at eight thirty for her headache",
    "She had a headache so I gave 10 mg",
    "Gave 10 mg at 8 and she slept",
    "Gave 2 tablets, thanks",
    "Gave 10 mg at 8, slept well",
    "Gave 2 tablets, ate lunch",
    "Gave 2 tablets, no problems",
    "Gave Dorothy 2 tablets",
    "Gave 2 tablets, Dorothy rested",
  ])("offers the group's medicines where the line names none: %s", (line) => {
    expect(doubts(line, { recipient: "Dorothy Madeup" })).toMatchObject([{ kind: "noMedicine" }]);
  });

  test.each(["Gave metformin 500 mg at 8", "Gave evening meds"])(
    "asks nothing of a read dose: %s",
    (line) => {
      expect(doubts(line)).toEqual([]);
    },
  );

  test.each([
    "Glucose is 126 milligrams per deciliter",
    "Her sugar was 126 mg per dL",
    "Blood sugar 126mg/dL",
    "126 milligrams per deciliter",
    "Her sugar was 126 milligrams a decilitre",
  ])("a sugar reading's unit, said or written, is no dose: %s", (line) => {
    expect(doubts(line)).toEqual([]);
  });

  test("a dose said beside a sugar reading in words is still asked about", () => {
    expect(doubts("Sugar 126 milligrams per deciliter, gave 10 mg")).toMatchObject([{ kind: "noMedicine" }]);
  });

  test("is not asked beside a question that already names a medicine", () => {
    expect(doubts("Gave metforman 500 mg").map((doubt) => doubt.kind)).toEqual(["otherMedicine"]);
  });
});

describe("a half after a reading", () => {
  test.each([
    ["She weighs 172 and a half", "172 and a half", "172.5"],
    ["She weighs 172, and a half", "172, and a half", "172.5"],
    ["She weighs 172 1/2", "172 1/2", "172.5"],
    ["She weighs 172½ today", "172½", "172.5"],
    ["She weighs 172 and 1/2 pounds", "172 and 1/2", "172.5"],
    ["She weighs 172 pounds and a half", "172 pounds and a half", "172.5 pounds"],
    ["Her temp is 99 1/2 at 8", "99 1/2", "99.5"],
    ["She weighs 172 and a half fasting", "172 and a half", "172.5"],
    ["She weighs 172 and a half and ate lunch", "172 and a half", "172.5"],
    ["Slept 7 and a half hours", "7 and a half", "7.5"],
  ])("is asked about, with the number it makes: %s", (line, heard, name) => {
    const start = line.indexOf(heard);
    expect(doubts(line)).toEqual([{ kind: "half", heard, start, end: start + heard.length, names: [name] }]);
  });

  test("one is asked about though the line has the same reading, whole, already", () => {
    expect(doubts("Weight 172.5 this morning, weight 172 and a half tonight")).toMatchObject([
      { kind: "half" },
    ]);
  });

  test("each is asked about in its own place", () => {
    const line = "Gave metformin at 8\nWeight 172 and a half, temp 99 and a half";
    expect(doubts(line)).toMatchObject([
      { kind: "half", start: line.indexOf("172"), names: ["172.5"] },
      { kind: "half", start: line.indexOf("99"), names: ["99.5"] },
    ]);
  });

  test.each([
    // A dose's half, a time's, a date's and a note's: the reading beside it is whole.
    "Weight 172 and a half tablet of metformin",
    "Pulse 72, 1/2 tablet metformin",
    "Pulse 72 an hour and a half ago",
    "Weight 172 2 and a half hours ago",
    "Weight 172 1/2/26",
    "Walked 2 and a half miles",
    // A half of something named is that thing's.
    "Weight 172, and a half cup of water",
    "Weight 172 and a half sandwich",
    "Weight 172 and half of her lunch",
    "She weighs 172.5",
  ])("is not asked about where no reading lost it: %s", (line) => {
    expect(doubts(line)).toEqual([]);
  });
});

describe("a cut-off ending", () => {
  test("a line ending on a word that can't end it is marked", () => {
    expect(doubts("Gave metformin at")).toEqual([{ kind: "cutOff" }]);
    // A reading that lost its decimals.
    expect(doubts("Her temperature is 101 point")).toEqual([{ kind: "cutOff" }]);
  });

  test("a line ending on a time is not", () => {
    expect(doubts("Gave metformin at 8")).toEqual([]);
  });
});

test.each([
  "Gave lisinopril 10 mg at 8:15",
  "Called Dr. Lee about the refill",
  "Quiet morning, read the paper",
])("a right line gives no doubt: %s", (line) => {
  expect(doubts(line)).toEqual([]);
});
