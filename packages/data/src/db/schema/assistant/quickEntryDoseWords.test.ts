import type { QuickEntryContext } from "./quickEntry";

import { describe, expect, test } from "vitest";
import { parseQuickEntry } from "./quickEntry";
import { doseWording } from "../../../domain/assistant/quickEntryDoseWords";

// Everyday dose wordings ("had", "got", "is in", "record a dose of", …), read only beside a known
// medication. The cast is made up. The clock is Thursday, Nov 19, 2026, 15:20 in Los Angeles.

const MET = "11111111-1111-4111-8111-111111111111";
const LIS = "22222222-2222-4222-8222-222222222222";
const FUR = "33333333-3333-4333-8333-333333333333";
const LAT = "44444444-4444-4444-8444-444444444444";
const LAC = "55555555-5555-4555-8555-555555555555";
const DON = "66666666-6666-4666-8666-666666666666";
const APAP = "77777777-7777-4777-8777-777777777777";

const context: QuickEntryContext = {
  now: new Date("2026-11-19T23:20:00Z"),
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [
    { id: MET, name: "Metformin", strength: "500 mg", dose: "1 tablet", directions: "With breakfast" },
    { id: LIS, name: "Lisinopril", strength: "10 mg", dose: "1 tablet" },
    { id: FUR, name: "Furosemide", strength: "40 mg", dose: "1 tablet", directions: "Lasix, for swelling" },
    { id: LAT, name: "Latanoprost", strength: "0.005%", dose: "1 drop", directions: "In each eye" },
    { id: LAC, name: "Lactulose", dose: "15 ml" },
    { id: DON, name: "Donepezil", strength: "5 mg" },
    {
      id: APAP,
      name: "Acetaminophen",
      strength: "500 mg",
      dose: "2 tablets",
      directions: "Tylenol, for pain",
    },
  ],
  providers: [{ id: "88888888-8888-4888-8888-888888888888", name: "Dr. Sandra Lee", type: "clinician" }],
};

/** Each part's best reading: a dose's medication, status, amount, local time and note; else its kind. */
const read = (line: string) =>
  parseQuickEntry(line, context).parts.map((part) => {
    const top = [...part.readings].sort((a, b) => b.confidence - a.confidence)[0]!;
    const action = top.actions[0];
    if (action?.type !== "logDose") return top.kind;
    const at = new Date(action.occurredAt).toLocaleString("en-US", {
      timeZone: "America/Los_Angeles",
      weekday: "short",
      hour: "numeric",
      minute: "2-digit",
    });
    return { id: action.medicationId, status: action.status, amount: action.amount, at, note: action.note };
  });

/** A given dose, now and with no note unless said; its amount only when said. */
const given = (id: string, more: { amount?: string; at?: string; note?: string } = {}) =>
  expect.objectContaining({ id, status: "given", at: "Thu 3:20 PM", note: null, ...more }) as unknown;

describe("an everyday wording beside a known medication is a given dose", () => {
  test.each([
    ["Mom had half a tablet of lasix.", given(FUR, { amount: "half a tablet" })],
    ["Mom had her metformin at seven thirty this morning.", given(MET, { at: "Thu 7:30 AM" })],
    ["she's had 10 ml of her lactulose", given(LAC, { amount: "10 ml" })],
    ["metformin she had", given(MET)],
    ["got her lisinopril at 9am", given(LIS, { at: "Thu 9:00 AM" })],
    ["lisinopril, she's got it", given(LIS)],
    ["She received 20 mg of donepezil", given(DON, { amount: "20 mg" })],
    ["lactulose received 2 hrs ago", given(LAC, { at: "Thu 1:20 PM" })],
    ["charted lactulose 15 ml", given(LAC, { amount: "15 ml" })],
    ["metformin charted at 8am", given(MET, { at: "Thu 8:00 AM" })],
    ["metformin went in with a snack", given(MET, { note: "with a snack" })],
    ["The latanoprost drops are in.", given(LAT)],
    ["lisinopril is in, 2 tablets", given(LIS, { amount: "2 tablets" })],
    ["Mom's Lasix is done.", given(FUR)],
    ["Please record a dose of donepezil.", given(DON)],
    ["That was my wife's lactulose.", given(LAC)],
    ["that's mom's tylenol", given(APAP)],
    // "'s in" is "is in", the tokenizer keeping "lisinopril's" one word.
    ["Lisinopril's in", given(LIS)],
    ["Lasix's done.", given(FUR)],
    // Every unit the amount reader knows, read the same beside a wording.
    ["got two inhalations of lisinopril", given(LIS, { amount: "two inhalations" })],
    ["got 2 mils of lactulose", given(LAC, { amount: "2 mils" })],
    ["had 2 gtts of latanoprost", given(LAT, { amount: "2 gtts" })],
  ])("%s", (line, dose) => {
    expect(read(line)).toEqual([dose]);
  });
});

describe("a negation before had or got skips the dose", () => {
  test.each([
    ["she hasn't had her metformin", MET],
    ["Mom hasn't got her lisinopril yet", LIS],
  ])("%s", (line, id) => {
    expect(read(line)).toEqual([expect.objectContaining({ id, status: "skipped" })]);
  });
});

describe("with no known medication, or something else said of it, no dose", () => {
  test.each([
    "had a good day",
    "had lunch",
    "is done with physio",
    "got home at 6",
    "had met with Dr Lee",
    "got her metformin refill",
    "received the lisinopril from the pharmacy",
    "had the latanoprost all ready last night",
    "should have had her metformin",
    "the lisinopril is in the cupboard",
    "I haven't charted the metformin",
    "don't record a dose of donepezil",
    // A common word that nearly spells a medication's name is never one: "lactose" isn't lactulose.
    "had lactose free milk",
    "she had some lactose",
    "got lactose free yogurt",
    "the lactose is done",
  ])("%s", (line) => {
    expect(read(line).some((r) => typeof r !== "string")).toBe(false);
  });

  test.each(["Dad's got a cough", "moms got the chills"])("%s stays a symptom", (line) => {
    expect(read(line)).toEqual(["symptom"]);
  });

  test("a wording says nothing without the medication's words", () => {
    expect(doseWording(["had", "her", "metformin"], [])).toBeUndefined();
  });
});

describe("had or got opens a dose of its own after a symptom said with no link", () => {
  test("a symptom, then had", () => {
    expect(read("Constipated she's had 2 tablets of lisinopril")).toEqual([
      "symptom",
      given(LIS, { amount: "2 tablets" }),
    ]);
  });

  test("a symptom linked to the dose stays one part", () => {
    expect(read("sore back so she had her tylenol")).toHaveLength(1);
  });
});

describe("beside a wording, a medication is named only by its whole name or a brand", () => {
  const everyday: QuickEntryContext = {
    ...context,
    medications: [
      { id: "aaaaaaaa-0001-4000-8000-000000000001", name: "Restoril", strength: "15 mg" },
      { id: "aaaaaaaa-0002-4000-8000-000000000002", name: "Colace", strength: "100 mg" },
      { id: "aaaaaaaa-0003-4000-8000-000000000003", name: "Wellbutrin", strength: "150 mg" },
      { id: "aaaaaaaa-0004-4000-8000-000000000004", name: "Crestor", strength: "10 mg" },
      { id: "aaaaaaaa-0005-4000-8000-000000000005", name: "Fish oil", strength: "1000 mg" },
      { id: "aaaaaaaa-0006-4000-8000-000000000006", name: "Milk of Magnesia", dose: "15 ml" },
    ],
  };
  const doses = (line: string) =>
    parseQuickEntry(line, everyday).parts.flatMap((part) => {
      const top = [...part.readings].sort((a, b) => b.confidence - a.confidence)[0]!;
      const action = top.actions[0];
      return action?.type === "logDose" ? [action.medicationId] : [];
    });

  // A common word that begins a name, or one word of a name of several, is never the medication.
  test.each([
    "she got some rest",
    "had a rest after lunch",
    "Mom had a cola",
    "she had a cola with lunch",
    "had a well deserved nap",
    "got the crest toothpaste",
    "had fish for dinner",
    "had milk",
  ])("%s", (line) => {
    expect(doses(line)).toEqual([]);
  });

  test.each([
    ["had her Restoril", "aaaaaaaa-0001-4000-8000-000000000001"],
    ["got the fish oil", "aaaaaaaa-0005-4000-8000-000000000005"],
    ["Colace is in", "aaaaaaaa-0002-4000-8000-000000000002"],
  ])("%s", (line, id) => {
    expect(doses(line)).toEqual([id]);
  });
});

describe("a name's 's is its is only for the wording, never in a question or before with", () => {
  test.each(["Lisinopril's in?", "Lasix's done with"])("%s", (line) => {
    expect(read(line).some((r) => typeof r !== "string")).toBe(false);
  });
});

describe("beside had or got, one word of a two-word name names it, unless the word is everyday alone", () => {
  const ER = "bbbbbbbb-0001-4000-8000-000000000001";
  const PM = "bbbbbbbb-0002-4000-8000-000000000002";
  const FISH = "bbbbbbbb-0003-4000-8000-000000000003";
  const MOM = "bbbbbbbb-0004-4000-8000-000000000004";
  const twoWords: QuickEntryContext = {
    ...context,
    medications: [
      { id: ER, name: "Metformin ER", strength: "500 mg" },
      { id: PM, name: "Tylenol PM", dose: "2 tablets" },
      { id: FISH, name: "Fish oil", strength: "1000 mg" },
      { id: MOM, name: "Milk of Magnesia", dose: "15 ml" },
    ],
  };
  const doses = (line: string) =>
    parseQuickEntry(line, twoWords).parts.flatMap((part) => {
      const top = [...part.readings].sort((a, b) => b.confidence - a.confidence)[0]!;
      const action = top.actions[0];
      if (action?.type !== "logDose") return [];
      const at = new Date(action.occurredAt).toLocaleString("en-US", {
        timeZone: "America/Los_Angeles",
        hour: "numeric",
        minute: "2-digit",
      });
      return [{ id: action.medicationId, status: action.status, at }];
    });

  test.each([
    ["Mom had her metformin", ER],
    ["had metformin", ER],
    ["had her metformin at 8", ER],
    ["had her tylenol", PM],
    ["had fish oil", FISH],
    ["got the fish oil", FISH],
    ["she had her milk of magnesia", MOM],
    ["had her metformin ER", ER],
  ])("%s", (line, id) => {
    expect(doses(line)).toEqual([expect.objectContaining({ id, status: "given" })]);
  });

  test("had her metformin at seven thirty this morning", () => {
    expect(doses("Mom had her metformin at seven thirty this morning")).toEqual([
      { id: ER, status: "given", at: "7:30 AM" },
    ]);
  });

  test.each(["had fish for dinner", "had milk", "had some oil", "she had the PM shift", "had her metf"])(
    "%s",
    (line) => {
      expect(doses(line)).toEqual([]);
    },
  );
});

describe("an everyday wording beside a known medication refuses or skips the dose", () => {
  const notGiven = (id: string, status: "refused" | "skipped", more: { at?: string; note?: string } = {}) =>
    expect.objectContaining({ id, status, at: "Thu 3:20 PM", note: null, ...more }) as unknown;

  test.each([
    ["My wife said no to the metformin.", notGiven(MET, "refused")],
    [
      "Pt is refusing furosemide due to frequent urination.",
      notGiven(FUR, "refused", { note: "due to frequent urination" }),
    ],
    ["The patient is refusing her furosemide.", notGiven(FUR, "refused")],
    ["She would not let me do the latanoprost on Monday", notGiven(LAT, "refused", { at: "Mon 3:20 PM" })],
    ["she wouldn't let me give her the metformin", notGiven(MET, "refused")],
    ["she turned down the acetaminophen", notGiven(APAP, "refused")],
    ["wouldnt touch that lactulose", notGiven(LAC, "refused")],
    ["I offered the acetaminophen and she declined it.", notGiven(APAP, "refused")],
    ["no to lactulose", notGiven(LAC, "refused")],
    ["Forgot lactulose.", notGiven(LAC, "skipped")],
    ["We left out the Lasix on Tuesday", notGiven(FUR, "skipped", { at: "Tue 3:20 PM" })],
    ["She did not get her latanoprost", notGiven(LAT, "skipped")],
    [
      "She went without her donepezil on Sunday because we had run out",
      notGiven(DON, "skipped", { at: "Sun 3:20 PM", note: "because we had run out" }),
    ],
    ["the donepezil just didn't happen", notGiven(DON, "skipped")],
    ["the lasix got left out", notGiven(FUR, "skipped")],
    ["Okay so no latanoprost for Mom", notGiven(LAT, "skipped")],
    [
      "No Lasix last night, fell asleep early.",
      notGiven(FUR, "skipped", { at: "Wed 10:00 PM", note: "fell asleep early" }),
    ],
  ])("%s", (line, dose) => {
    expect(read(line)).toEqual([dose]);
  });
});

describe("refusing or skipping words with no known medication, or negated, stay as today", () => {
  test.each([
    "no fever",
    "no pain today",
    "she said no to lunch",
    "forgot her glasses",
    "she turned down the walk",
    "we left out the laundry",
    "the visit didn't happen",
    "no lisinopril side effects",
    "didn't forget her metformin",
    "forgot metformin refill",
    "if she turns down the metformin call me",
    "I offered her lunch and she declined it",
  ])("%s", (line) => {
    expect(read(line).some((r) => typeof r !== "string")).toBe(false);
  });

  test.each([
    ["metformin not given", MET, "skipped"],
    ["Donepezil taken, no, she refused it", DON, "refused"],
  ])("%s", (line, id, status) => {
    expect(read(line)).toEqual([expect.objectContaining({ id, status })]);
  });
});
