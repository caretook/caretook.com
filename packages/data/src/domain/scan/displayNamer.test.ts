import { describe, expect, it } from "vitest";
import { VITALS, vitalDetailsZSchema } from "../../db/schema/timeline/vitals";
import {
  DISPLAY_RANGES,
  DISPLAY_TEMPERATURES,
  DISPLAY_WEIGHTS,
  type DisplayField,
  displayKind,
  kindAnswersAgree,
  thirdListOwed,
  displayReadings,
  nameAnswer,
  nameDisplay,
} from "./displayNamer";

// Every reading here is made up.

describe("one answer's numbers", () => {
  it("names a cuff's three numbers, a line each, in screen order", () => {
    expect(nameAnswer("cuff", "120\n80\n72").values).toEqual({ systolic: 120, diastolic: 80, heartRate: 72 });
    expect(nameAnswer("oximeter", "97\n64").values).toEqual({ spo2: 97, heartRate: 64 });
    // A space inside a number is closed.
    expect(nameAnswer("cuff", "12 0\n80\n72").values).toEqual({
      systolic: 120,
      diastolic: 80,
      heartRate: 72,
    });
  });

  it("lets a word printed beside a number name it before any order", () => {
    // Out of screen order, and a memory number and a clock among them.
    expect(nameAnswer("cuff", "72 PUL\n10:42\n120 SYS\nM 04\n80 DIA").values).toEqual({
      systolic: 120,
      diastolic: 80,
      heartRate: 72,
    });
    // One label only: the rest is named from the rows no label claimed.
    expect(nameAnswer("cuff", "120 SYS\n80\n72").values).toEqual({
      systolic: 120,
      diastolic: 80,
      heartRate: 72,
    });
    expect(nameAnswer("oximeter", "64 /min\n97 %").values).toEqual({ spo2: 97, heartRate: 64 });
    // The 2 of a written "SpO2" joins the row's digits, so that row names nothing: left to the person, as proven.
    expect(nameAnswer("oximeter", "97 %SpO2\n64 bpm").values).toEqual({ heartRate: 64 });
  });

  it("leaves out a clock, a date, a memory row and a row the photo cut off", () => {
    expect(nameAnswer("cuff", "10:42\n12/24\n120\n80\n72\nM 04").values).toEqual({
      systolic: 120,
      diastolic: 80,
      heartRate: 72,
    });
    expect(nameAnswer("cuff", "120\n80\ncut off").values).toEqual({ systolic: 120, diastolic: 80 });
    // A memory number with no mark, between the readings: the rows above it stand.
    expect(nameAnswer("cuff", "120\n80\n04\n72").values).toEqual({ systolic: 120, diastolic: 80 });
  });

  it("names nothing when the bottom pressure is not lower than the top", () => {
    expect(nameAnswer("cuff", "80 SYS\n120 DIA\n72").values).toEqual({});
    // By order, the naming stops at the bottom pressure.
    expect(nameAnswer("cuff", "120\n130\n72").values).toEqual({ systolic: 120 });
  });

  it("stops the naming at a number outside its range", () => {
    expect(nameAnswer("cuff", "12\n80\n72").values).toEqual({});
    expect(nameAnswer("cuff", "120\n80\n12").values).toEqual({ systolic: 120, diastolic: 80 });
    expect(nameAnswer("cuff", "120\n30\n72").values).toEqual({ systolic: 120 });
    expect(nameAnswer("oximeter", "64\n97").values).toEqual({});
    expect(nameAnswer("oximeter", "101\n64").values).toEqual({});
  });

  it("cuts a digit a line only when exactly one cut fits", () => {
    expect(nameAnswer("cuff", "1\n2\n0\n8\n0\n7\n2")).toEqual({
      values: { systolic: 120, diastolic: 80, heartRate: 72 },
      several: [],
    });
    expect(nameAnswer("oximeter", "9\n7\n6\n4").values).toEqual({ spo2: 97, heartRate: 64 });
    // A digit short: nothing stands.
    expect(nameAnswer("cuff", "1\n2\n8\n0\n7\n2").values).toEqual({});
  });

  it("drops one extra beside a cuff's whole reading, only when exactly one reading then fits", () => {
    const whole = { systolic: 120, diastolic: 80, heartRate: 72 };
    // One digit after the pulse, at the very end.
    expect(nameAnswer("cuff", "1\n2\n0\n8\n0\n7\n2\n1").values).toEqual(whole);
    // A zero and a digit between the bottom pressure and the pulse.
    expect(nameAnswer("cuff", "1\n2\n0\n8\n0\n0\n3\n7\n2").values).toEqual(whole);
    // A reading that fits as it stands is never cut down.
    expect(nameAnswer("cuff", "1\n2\n0\n8\n0\n1\n0\n5").values).toEqual({ ...whole, heartRate: 105 });
    // Two extras, or an extra that leaves two readings fitting: the pulse stays the person's.
    expect(nameAnswer("cuff", "1\n2\n0\n8\n0\n7\n2\n1\n4").values).toEqual({ systolic: 120, diastolic: 80 });
    expect(nameAnswer("cuff", "1\n2\n0\n8\n0\n1\n0\n5\n5")).toEqual({
      values: {},
      several: ["systolic", "diastolic", "heartRate"],
    });
    // No pulse on the screen, and a zero-led number after the pressures: the pulse is rightly empty.
    expect(nameAnswer("cuff", "1\n2\n0\n8\n0\n0\n1\n2").values).toEqual({ systolic: 120, diastolic: 80 });
    // An oximeter's extra is not guessed at.
    expect(nameAnswer("oximeter", "9\n7\n6\n4\n1").values).toEqual({});
  });

  it("takes no decimal number for a cuff's or an oximeter's reading", () => {
    expect(nameAnswer("oximeter", "97\n4.5\n64").values).toEqual({ spo2: 97, heartRate: 64 });
    expect(nameAnswer("oximeter", "97\n.5\n64").values).toEqual({ spo2: 97, heartRate: 64 });
    expect(nameAnswer("oximeter", "9\n7\n.\n5\n6\n4").values).toEqual({ spo2: 97, heartRate: 64 });
    // A point after a number is no decimal.
    expect(nameAnswer("oximeter", "97.\n64.").values).toEqual({ spo2: 97, heartRate: 64 });
    // A digit before the point too: what is extra is not known, and nothing is cut away.
    expect(nameAnswer("oximeter", "9\n7\n4\n.\n5\n6\n4").values).toEqual({});
    expect(nameAnswer("cuff", "1\n2\n0\n8\n0\n.\n5\n7\n2\n1").values).toEqual({
      systolic: 120,
      diastolic: 80,
    });
  });

  it("keeps the place of a line holding a question mark, and names nothing from it on", () => {
    // The pulse never moves up into the bottom pressure's place (B-3817).
    expect(nameAnswer("cuff", "120\n?\n72").values).toEqual({ systolic: 120 });
    expect(nameAnswer("cuff", "?\n120\n80").values).toEqual({});
    expect(nameAnswer("cuff", "120\n80\n?").values).toEqual({ systolic: 120, diastolic: 80 });
    expect(nameAnswer("cuff", "12?\n80\n72").values).toEqual({});
    expect(nameAnswer("oximeter", "?\n64").values).toEqual({});
    expect(nameAnswer("oximeter", "97\n?").values).toEqual({ spo2: 97 });
    // A digit a line: only the digits above the mark are cut.
    expect(nameAnswer("cuff", "1\n2\n0\n?\n7\n2").values).toEqual({});
    expect(nameAnswer("cuff", "1\n2\n0\n8\n0\n?").values).toEqual({ systolic: 120, diastolic: 80 });
    // A word beside a number still names it, whatever stands unread between.
    expect(nameAnswer("cuff", "SYS 120\nDIA ?\nPUL 72").values).toEqual({ systolic: 120, heartRate: 72 });
    // One number a digit a line with a digit unread is no number.
    expect(nameAnswer("thermometer", "9\n8\n?\n6").values).toEqual({});
    expect(nameAnswer("scale", "1\n7\n?").values).toEqual({});
    expect(nameAnswer("scale", "?\n172.4 lb").values).toEqual({ weight: 172.4 });
    // Beside one number read whole, an unread line is another number: the one read stands.
    expect(nameAnswer("thermometer", "98.6\n?").values).toEqual({ temperature: 98.6 });
    // Under one lone digit it may be the rest of a number a digit a line: nothing is named (B-3845).
    expect(nameAnswer("scale", "9\n?").values).toEqual({});
    expect(nameAnswer("scale", "72\n?").values).toEqual({ weight: 72 });
    // Above it, the unread line may be the number's own head: nothing is named.
    expect(nameAnswer("scale", "?\n72.4").values).toEqual({});
    // A unit beside an unread number is not the neighbour's.
    expect(nameAnswer("scale", "70.5\n? lb")).toEqual({ values: { weight: 70.5 }, several: [] });
  });

  it("gives no bottom pressure as sure when every answer left it unread", () => {
    const one = "120\n?\n72";
    expect(nameDisplay("cuff", [one, one, one])).toEqual({
      values: { systolic: 120 },
      // The 72 is listed and named nothing, so the top is to look at too.
      look: ["systolic", "diastolic", "heartRate"],
    });
  });
});

describe("the three answers together", () => {
  const good = "120\n80\n72";
  const all: DisplayField[] = ["systolic", "diastolic", "heartRate"];

  it("gives a value only when every answer names it the same", () => {
    expect(nameDisplay("cuff", [good, good, good])).toEqual({
      values: { systolic: 120, diastolic: 80, heartRate: 72 },
      look: [],
    });
    expect(nameDisplay("cuff", [good, "120\n80\n73", good])).toEqual({
      values: { systolic: 120, diastolic: 80 },
      look: ["heartRate"],
    });
    expect(nameDisplay("oximeter", ["97\n45", "97\n45", "97\n45"])).toEqual({
      values: { spo2: 97, heartRate: 45 },
      look: [],
    });
  });

  it("names neither of an oximeter's two numbers when each could be the other, no word tells them apart and the oxygen is the lower", () => {
    const both = ["spo2", "heartRate"];
    expect(nameDisplay("oximeter", ["88\n97", "88\n97", "88\n97"])).toEqual({
      values: {},
      look: both,
    });
    // The oxygen the higher, as nearly every screen has it: no reason to doubt the order (B-3913).
    expect(nameDisplay("oximeter", ["97\n64", "97\n64", "97\n64"])).toEqual({
      values: { spo2: 97, heartRate: 64 },
      look: [],
    });
    // A pulse over 100 or under 50 is no oxygen level; a printed word or a heart sign says which is which.
    expect(nameAnswer("oximeter", "97\n104").values).toEqual({ spo2: 97, heartRate: 104 });
    expect(nameAnswer("oximeter", "88 %\n97 bpm").values).toEqual({ spo2: 88, heartRate: 97 });
    expect(nameAnswer("oximeter", "97\n64 ♥")).toEqual({ values: { spo2: 97, heartRate: 64 }, several: [] });
  });

  it("leaves every field to look at when an ask failed or came back empty", () => {
    expect(nameDisplay("cuff", [good, null, good])).toEqual({ values: {}, look: all });
    expect(nameDisplay("cuff", [good, "", good])).toEqual({ values: {}, look: all });
    expect(nameDisplay("cuff", [good, good, "120\n80\ncut off"]).look).toEqual(["heartRate"]);
  });

  it("leaves every field to look at with no answers", () => {
    expect(nameDisplay("cuff", [])).toEqual({ values: {}, look: all });
    expect(nameDisplay("oximeter", [null, null, null])).toEqual({ values: {}, look: ["spo2", "heartRate"] });
  });
});

describe("a cuff's screen that shows more than one reading", () => {
  it("marks every number named when an answer lists more than three numbers, or more than nine digits", () => {
    // A fourth number: an older reading's row beside this one.
    const beside = "120\n80\n72\n118";
    expect(nameDisplay("cuff", [beside, beside])).toEqual({
      values: { systolic: 120, diastolic: 80, heartRate: 72 },
      look: ["systolic", "diastolic", "heartRate"],
    });
    // Two readings side by side, a digit a line: more digits than a cuff holds.
    const two = "1\n2\n0\n8\n0\n7\n2\n1\n1\n8\n7\n9";
    const named = nameDisplay("cuff", [two, two]);
    for (const field of Object.keys(named.values)) expect(named.look).toContain(field);
    // One answer of three that lists too much is enough.
    expect(nameDisplay("cuff", ["120\n80\n72", "120\n80\n72", beside]).look).toEqual([
      "systolic",
      "diastolic",
      "heartRate",
    ]);
  });

  it("marks them too beside an older reading written on one line with a slash, which no date can be (B-4180)", () => {
    const pair = "135/85\n128\n82\n67";
    expect(nameDisplay("cuff", [pair, pair])).toEqual({
      values: { systolic: 128, diastolic: 82, heartRate: 67 },
      look: ["systolic", "diastolic", "heartRate"],
    });
    // A day and a month, with a year or none, are no pair of pressures.
    for (const date of ["11/24", "24/11", "12/26/2026", "2026/12/26", "12-26", "7:05"]) {
      const dated = `128\n82\n67\n${date}`;
      expect(nameDisplay("cuff", [dated, dated]).look).toEqual([]);
    }
  });

  it("is sure of a cuff's numbers only where every digit listed is one of them", () => {
    const all = ["systolic", "diastolic", "heartRate"];
    const whole = { systolic: 120, diastolic: 80, heartRate: 72 };
    // One digit over, though one reading alone fits; a number after the three that is no name's.
    for (const text of ["1\n2\n0\n8\n0\n7\n2\n1", "120\n80\n72\n5"])
      expect(nameDisplay("cuff", [text, text])).toEqual({ values: whole, look: all });
    // Digits in a line no rule reads count too, unless it is positively a clock, a date or a memory's.
    for (const text of [
      "135/8?\n72",
      "135-85\n72",
      "120 cut off\n80\n72",
      "128/82/67\n72",
      "12/26 135/85\n72",
    ])
      expect(nameDisplay("cuff", [text, text]).look).toEqual(all);
    // One number alone is no top: it may as well be the pulse (B-4224). By its own word it is.
    for (const text of [
      "72",
      "72\n5",
      "72\n36.5",
      "72\nNo. 12",
      "136/8?\n74",
      "118-74\n81",
      "cut off: 32/86\n71",
      "141/9 cut off\n85",
    ])
      expect(nameDisplay("cuff", [text, text])).toEqual({ values: {}, look: all });
    expect(nameDisplay("cuff", ["SYS 120", "SYS 120"])).toEqual({ values: { systolic: 120 }, look: all });
    // A row cut off may be this reading's own top.
    expect(nameDisplay("cuff", ["cut off\n80\n72", "cut off\n80\n72"]).look).toEqual(all);
    // A pulse left unread leaves nothing over: the two pressures stay sure.
    expect(nameDisplay("cuff", ["120\n80\n?", "120\n80\n?"])).toEqual({
      values: { systolic: 120, diastolic: 80 },
      look: ["heartRate"],
    });
  });

  it("names a reading written as one pair, the number beside it the pulse, each to look at (B-4186)", () => {
    const all = ["systolic", "diastolic", "heartRate"];
    for (const text of ["135/85\n67", "67\n135/85", "135/85 67", "135 / 85\n♥ 67"])
      expect(nameDisplay("cuff", [text, text])).toEqual({
        values: { systolic: 135, diastolic: 85, heartRate: 67 },
        look: all,
      });
    // The pulse unread, or not there: its box stands empty.
    expect(nameDisplay("cuff", ["135/85\n72\n?", "135/85\n72\n?"]).values).toEqual({
      systolic: 135,
      diastolic: 85,
      heartRate: 72,
    });
    for (const text of ["135/85", "135/85\n?"])
      expect(nameDisplay("cuff", [text, text])).toEqual({
        values: { systolic: 135, diastolic: 85 },
        look: all,
      });
    // Two pairs: which is this reading's, nobody can say. A memory's pair is an older reading, not this one.
    for (const text of [
      "135/85\n120/80",
      "135/85 120/80",
      "135/85 120/80\n88",
      "135/85\n120/80\n88",
      "M 135/85\n72",
    ])
      expect(nameDisplay("cuff", [text, text])).toEqual({ values: {}, look: all });
    // A "?" in the pulse's place: a number after it is the pulse only where a word or a heart says so (B-4235).
    const late = ["135/85\n?\n72", "135/85\n?\n72"];
    expect(nameDisplay("cuff", late)).toEqual({ values: { systolic: 135, diastolic: 85 }, look: all });
    expect(nameAnswer("cuff", "135/85\n?\n♥ 72").values.heartRate).toBe(72);
    // Its own line says it wasn't read whole: no value comes from it, nor from the number beside it.
    for (const text of ["135/85 ?\n88", "135/85 cut off\n88", "cut off 135/85"])
      expect(nameDisplay("cuff", [text, text])).toEqual({ values: {}, look: all });
    // Another device has no such pair.
    expect(nameDisplay("oximeter", ["135/85\n97\n64", "135/85\n97\n64"]).values).toEqual({
      spo2: 97,
      heartRate: 64,
    });
  });

  it("never drops a pair out of the ranges as a date: nothing is named by it, and a reading beside it is to look at (B-4187)", () => {
    const all = ["systolic", "diastolic", "heartRate"];
    // The number beside it is its pulse, never the top.
    for (const text of ["65/38\n85", "65/38", "85/135\n72"])
      expect(nameDisplay("cuff", [text, text])).toEqual({ values: {}, look: all });
    const beside = "65/38\n128\n82\n67";
    expect(nameDisplay("cuff", [beside, beside])).toEqual({
      values: { systolic: 128, diastolic: 82, heartRate: 67 },
      look: all,
    });
  });

  it("leaves a cuff's own three numbers sure, a digit a line too, and never marks another device for it", () => {
    expect(nameDisplay("cuff", ["120\n80\n72", "120\n80\n72"]).look).toEqual([]);
    const digits = "1\n2\n0\n8\n0\n7\n2";
    expect(nameDisplay("cuff", [digits, digits])).toEqual({
      values: { systolic: 120, diastolic: 80, heartRate: 72 },
      look: [],
    });
    expect(nameDisplay("oximeter", ["97\n64\n12\n30", "97\n64\n12\n30"]).look).not.toContain("spo2");
    // A clock, a date and a memory's row beside one reading are no second reading.
    const clock = "120\n80\n72\n12:30\n11/24\nM 14";
    expect(nameDisplay("cuff", [clock, clock])).toEqual({
      values: { systolic: 120, diastolic: 80, heartRate: 72 },
      look: [],
    });
  });
});

describe("the kind", () => {
  it("takes two answers that agree", () => {
    expect(displayKind(["cuff", "cuff"])).toBe("cuff");
    expect(displayKind([" Oximeter\n", "oximeter"])).toBe("oximeter");
    expect(displayKind(["cuff", "other", "cuff"])).toBe("cuff");
    expect(displayKind(["cuff", null, "cuff"])).toBe("cuff");
  });

  it("takes the one answer where only one was asked", () => {
    expect(displayKind(["cuff"])).toBe("cuff");
    expect(displayKind([" Scale\n"])).toBe("scale");
    expect(displayKind(["other"])).toBeNull();
    expect(displayKind([null])).toBeNull();
  });

  it("owes a third list only when the first two name different things, and always for a scale", () => {
    expect(thirdListOwed("cuff", ["120\n80\n72", "120\n80\n72"])).toBe(false);
    expect(thirdListOwed("cuff", ["120\n80\n72", "120\n80\n77"])).toBe(true);
    expect(thirdListOwed("cuff", ["120\n80\n72", null])).toBe(true);
    expect(thirdListOwed("thermometer", ["98.6 F", "98.6 F"])).toBe(false);
    expect(thirdListOwed("thermometer", ["98.6", "36.6"])).toBe(true);
    expect(thirdListOwed("oximeter", ["97\n64", "97\n64"])).toBe(false);
    expect(thirdListOwed("scale", ["70.5 kg", "70.5 kg"])).toBe(true);
  });

  it("takes none when they differ, or name another thing", () => {
    expect(displayKind(["cuff", "oximeter"])).toBeNull();
    expect(displayKind(["cuff", "oximeter", "cuff"])).toBeNull();
    expect(displayKind(["cuff", null])).toBeNull();
    expect(displayKind(["glucose meter", "glucose meter"])).toBeNull();
    expect(displayKind(["other", "other"])).toBeNull();
    expect(displayKind(["can't tell", "can't tell"])).toBeNull();
    expect(displayKind([])).toBeNull();
  });
});

describe("the readings to save", () => {
  const passes = (readings: unknown) => vitalDetailsZSchema.safeParse({ readings }).success;

  it("makes blood pressure and heart rate of a whole cuff", () => {
    const readings = displayReadings("cuff", { systolic: 120, diastolic: 80, heartRate: 72 });
    expect(readings).toEqual([
      { type: "bloodPressure", systolic: 120, diastolic: 80 },
      { type: "heartRate", value: 72 },
    ]);
    expect(passes(readings)).toBe(true);
  });

  it("makes blood pressure alone without a pulse, and nothing without a pressure", () => {
    const readings = displayReadings("cuff", { systolic: 120, diastolic: 80 });
    expect(readings).toEqual([{ type: "bloodPressure", systolic: 120, diastolic: 80 }]);
    expect(passes(readings)).toBe(true);
    expect(displayReadings("cuff", { systolic: 120, heartRate: 72 })).toEqual([]);
    expect(displayReadings("cuff", {})).toEqual([]);
  });

  it("makes oxygen and heart rate of an oximeter, and nothing without the oxygen", () => {
    const readings = displayReadings("oximeter", { spo2: 97, heartRate: 64 });
    expect(readings).toEqual([
      { type: "spo2", value: 97 },
      { type: "heartRate", value: 64 },
    ]);
    expect(passes(readings)).toBe(true);
    expect(passes(displayReadings("oximeter", { spo2: 97 }))).toBe(true);
    expect(displayReadings("oximeter", { heartRate: 64 })).toEqual([]);
  });
});

describe("a thermometer", () => {
  it("names a temperature with its point, and its unit by the range it lies in, as sure where the answer wrote the point", () => {
    expect(nameAnswer("thermometer", "98.6")).toEqual({
      values: { temperature: 98.6 },
      several: [],
      unit: "F",
    });
    expect(nameAnswer("thermometer", "36.8")).toEqual({
      values: { temperature: 36.8 },
      several: [],
      unit: "C",
    });
    // A digit a line with the point on its own line is the point written too.
    expect(nameAnswer("thermometer", "9\n8\n.\n6").unsure).toBeUndefined();
    // A point the answer wrote elsewhere, a point placed, a digit dropped: each is a reason to look.
    expect(nameAnswer("thermometer", "9.86").unsure).toEqual(["temperature"]);
    expect(nameAnswer("thermometer", "986").unsure).toEqual(["temperature"]);
    expect(nameAnswer("thermometer", "98.11").unsure).toEqual(["temperature"]);
    expect(nameAnswer("thermometer", "36,8 °C").unit).toBe("C");
    expect(nameAnswer("thermometer", "08:15\n101.4 °F\nM 12").values).toEqual({ temperature: 101.4 });
  });

  it("places a point the answer left out, and reads a digit a line as one number", () => {
    expect(nameAnswer("thermometer", "1022").values).toEqual({ temperature: 102.2 });
    expect(nameAnswer("thermometer", "368").values).toEqual({ temperature: 36.8 });
    expect(nameAnswer("thermometer", "9\n8\n.\n6").values).toEqual({ temperature: 98.6 });
    expect(nameAnswer("thermometer", "3\n7\n1").values).toEqual({ temperature: 37.1 });
  });

  it("gives a number with no digit after its point with a mark to look at: a digit may have dropped", () => {
    expect(nameAnswer("thermometer", "102")).toEqual({
      values: { temperature: 102 },
      several: [],
      unit: "F",
      unsure: ["temperature"],
    });
    // Every answer the same, and still marked.
    expect(nameDisplay("thermometer", ["37", "37", "37"])).toEqual({
      values: { temperature: 37 },
      look: ["temperature"],
      unit: "C",
    });
    // A point placed in the one place that fits is marked: the answer wrote none.
    expect(nameDisplay("thermometer", ["973", "973", "973"])).toEqual({
      values: { temperature: 97.3 },
      look: ["temperature"],
      unit: "F",
    });
    // Two of three is no value, with a decimal or without.
    expect(nameDisplay("thermometer", ["98", "98", "99"])).toEqual({ values: {}, look: ["temperature"] });
  });

  it("leaves a number outside both ranges, or against the unit read beside it, to the person", () => {
    expect(nameAnswer("thermometer", "72.4").values).toEqual({});
    expect(nameAnswer("thermometer", "?").values).toEqual({});
    expect(nameAnswer("thermometer", "98.6 °C").values).toEqual({});
    expect(nameAnswer("thermometer", "36.8 °F").values).toEqual({});
  });

  it("drops a digit the model said twice, when only one number comes of it", () => {
    // One digit too many for a temperature, one of them twice in a row.
    expect(nameAnswer("thermometer", "9811").values).toEqual({ temperature: 98.1 });
    expect(nameAnswer("thermometer", "98.11").values).toEqual({ temperature: 98.1 });
    expect(nameAnswer("thermometer", "3\n6\n6\n4").values).toEqual({ temperature: 36.4 });
    expect(nameAnswer("thermometer", "10133").values).toEqual({ temperature: 101.3 });
    // Two digits each said twice make two numbers; no digit twice makes none: left to the person.
    expect(nameAnswer("thermometer", "9966").values).toEqual({});
    expect(nameAnswer("thermometer", "9812").values).toEqual({});
    expect(nameAnswer("thermometer", "98.12").values).toEqual({});
    // A number that is a temperature as it stands is never cut.
    expect(nameAnswer("thermometer", "99.6").values).toEqual({ temperature: 99.6 });
    expect(nameAnswer("thermometer", "1004").values).toEqual({ temperature: 100.4 });
  });

  it("offers it only when the three answers agree, marked when any of them had no point written", () => {
    expect(nameDisplay("thermometer", ["98.6", "98.6 °F", "986"])).toEqual({
      values: { temperature: 98.6 },
      look: ["temperature"],
      unit: "F",
    });
    expect(nameDisplay("thermometer", ["98.6", "98.6 °F", "9\n8\n.\n6"])).toEqual({
      values: { temperature: 98.6 },
      look: [],
      unit: "F",
    });
    expect(nameDisplay("thermometer", ["98.6", "98.8", "98.6"])).toEqual({
      values: {},
      look: ["temperature"],
    });
    expect(nameDisplay("thermometer", ["98.6", "98", "98.6"])).toEqual({ values: {}, look: ["temperature"] });
    expect(nameDisplay("thermometer", ["98.6", null, "98.6"])).toEqual({ values: {}, look: ["temperature"] });
  });

  it("is a kind two answers name, and saves its temperature in Celsius", () => {
    expect(displayKind(["thermometer", "thermometer"])).toBe("thermometer");
    expect(displayKind(["thermometer", "cuff", "thermometer"])).toBeNull();
    const passes = (readings: unknown) => vitalDetailsZSchema.safeParse({ readings }).success;
    expect(displayReadings("thermometer", { temperature: 36.8 }, "C")).toEqual([
      { type: "temperature", value: 36.8 },
    ]);
    const [warm] = displayReadings("thermometer", { temperature: 98.6 }, "F");
    expect(warm?.type === "temperature" && warm.value).toBeCloseTo(37, 5);
    expect(passes([warm])).toBe(true);
    expect(displayReadings("thermometer", {})).toEqual([]);
    expect(displayReadings("thermometer", { temperature: 36.8 })).toEqual([]);
  });
});

describe("a scale", () => {
  it("names a weight with its point as written, and its unit only as read beside it", () => {
    expect(nameAnswer("scale", "70.5 kg")).toEqual({ values: { weight: 70.5 }, several: [], unit: "kg" });
    expect(nameAnswer("scale", "154.25 lb")).toEqual({ values: { weight: 154.25 }, several: [], unit: "lb" });
    expect(nameAnswer("scale", "70,5 kg").values).toEqual({ weight: 70.5 });
    expect(nameAnswer("scale", "1\n0\n4\n.\n2").values).toEqual({ weight: 104.2 });
    // No unit read: none is guessed from the size.
    expect(nameAnswer("scale", "154.2")).toEqual({ values: { weight: 154.2 }, several: [] });
  });

  it("gives digits too many for a whole weight one digit after the point", () => {
    expect(nameAnswer("scale", "2507")).toEqual({ values: { weight: 250.7 }, several: [] });
    expect(nameAnswer("scale", "1\n5\n4\n2 lb")).toEqual({
      values: { weight: 154.2 },
      several: [],
      unit: "lb",
    });
  });

  it("gives a whole number with no point with a mark to look at", () => {
    expect(nameAnswer("scale", "172")).toEqual({ values: { weight: 172 }, several: [], unsure: ["weight"] });
    expect(nameDisplay("scale", ["172 lb", "172 lb", "172 lb"])).toEqual({
      values: { weight: 172 },
      look: ["weight"],
      unit: "lb",
    });
  });

  it("never takes another measure for the weight, and leaves what fits no weight empty", () => {
    // A scale that shows its measures in turn: the row its unit names is the weight.
    expect(nameAnswer("scale", "23.1 %\n70.5 kg\n54.0 %").values).toEqual({ weight: 70.5 });
    expect(nameAnswer("scale", "23.1 %").values).toEqual({});
    // Two numbers and no unit: no telling which is the weight.
    expect(nameAnswer("scale", "70.5\n23.1").values).toEqual({});
    expect(nameAnswer("scale", "0.0").values).toEqual({});
    expect(nameAnswer("scale", "70.555").values).toEqual({});
    expect(nameAnswer("scale", "?").values).toEqual({});
  });

  it("is sure only when the three answers agree, and of the unit only when all read it", () => {
    expect(nameDisplay("scale", ["70.5 kg", "70.5 kg", "70.5 kg"])).toEqual({
      values: { weight: 70.5 },
      look: [],
      unit: "kg",
    });
    expect(nameDisplay("scale", ["70.5 kg", "70.5", "70.5 kg"])).toEqual({
      values: { weight: 70.5 },
      look: [],
    });
    expect(nameDisplay("scale", ["70.5 kg", "70.5 lb", "70.5 kg"])).toEqual({
      values: { weight: 70.5 },
      look: [],
    });
    expect(nameDisplay("scale", ["70.5", "70.6", "70.5"])).toEqual({ values: {}, look: ["weight"] });
  });

  it("is a kind two answers name, and saves its weight in kilograms, never without its unit", () => {
    expect(displayKind(["scale", "scale"])).toBe("scale");
    const passes = (readings: unknown) => vitalDetailsZSchema.safeParse({ readings }).success;
    expect(displayReadings("scale", { weight: 70.5 }, "kg")).toEqual([{ type: "weight", value: 70.5 }]);
    const [heavy] = displayReadings("scale", { weight: 200 }, "lb");
    expect(heavy?.type === "weight" && heavy.value).toBeCloseTo(90.718474, 5);
    expect(passes([heavy])).toBe(true);
    expect(displayReadings("scale", { weight: 70.5 })).toEqual([]);
    expect(displayReadings("scale", { weight: 70.5 }, "F")).toEqual([]);
  });
});

it("keeps every naming range inside the form's hard limits", () => {
  const limits = {
    systolic: VITALS.bloodPressure.fields.find((field) => field.key === "systolic"),
    diastolic: VITALS.bloodPressure.fields.find((field) => field.key === "diastolic"),
    heartRate: VITALS.heartRate.fields[0],
    spo2: VITALS.spo2.fields[0],
  };
  for (const field of ["systolic", "diastolic", "heartRate", "spo2"] as const) {
    const [low, high] = DISPLAY_RANGES[field];
    const hard = limits[field];
    expect(hard).toBeDefined();
    expect(low).toBeGreaterThanOrEqual(hard!.min);
    expect(high).toBeLessThanOrEqual(hard!.max);
    expect(low).toBeLessThan(high);
  }
  // A temperature's limits are in Celsius.
  const warm = VITALS.temperature.fields[0]!;
  const celsius = { C: (value: number) => value, F: (value: number) => ((value - 32) * 5) / 9 };
  for (const unit of ["C", "F"] as const) {
    const [low, high] = DISPLAY_TEMPERATURES[unit];
    expect(celsius[unit](low)).toBeGreaterThanOrEqual(warm.min);
    expect(celsius[unit](high)).toBeLessThanOrEqual(warm.max);
  }
  // A weight's limits are in kilograms; the range is for pounds too, so its top is judged in pounds.
  const heavy = VITALS.weight.fields[0]!;
  expect(DISPLAY_WEIGHTS[0]).toBeGreaterThanOrEqual(heavy.min);
  expect(DISPLAY_WEIGHTS[1] * 0.45359237).toBeLessThanOrEqual(heavy.max);
});

it("several whole numbers with no unit to pick one name no weight or temperature", () => {
  // A scale's weight beside another measure, each transcribed right: joined they would make up a reading.
  expect(nameAnswer("scale", "65\n24").values).toEqual({});
  expect(nameAnswer("scale", "70.5\n1").values).toEqual({});
  expect(nameAnswer("thermometer", "98\n61").values).toEqual({});
  expect(nameDisplay("scale", ["65\n24", "65\n24", "65\n24"])).toEqual({ values: {}, look: ["weight"] });
  // A digit a line is still one number, and a unit still picks its row.
  expect(nameAnswer("scale", "7\n0\n.\n5\nkg").values).toEqual({ weight: 70.5 });
  expect(nameAnswer("scale", "70.5 kg\n24").values).toEqual({ weight: 70.5 });
});

it("the kind's answers agree when they all say the same, however written", () => {
  expect(kindAnswersAgree(["cuff", " Cuff\n"])).toBe(true);
  expect(kindAnswersAgree(["cuff", "oximeter"])).toBe(false);
  expect(kindAnswersAgree(["cuff", null])).toBe(false);
});
