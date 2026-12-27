import type { SchedulePass } from "./directionsSchedule";

import { describe, expect, it } from "vitest";
import { scheduleFrom } from "./directionsSchedule";

const NOW = new Date("2026-12-23T18:00:00.000Z");
const from = (text: string, passes: SchedulePass[] = []) => scheduleFrom(text, passes, NOW);
const at = (...times: string[]) => ({ type: "scheduled", slots: times.map((time) => ({ time })) });
const every = (everyMinutes: number) => ({
  type: "interval",
  everyMinutes,
  from: "due",
  startsAt: NOW.toISOString(),
});

describe("scheduleFrom", () => {
  it.each([
    ["TAKE 1 TABLET BY MOUTH ONCE DAILY", at("08:00")],
    ["Take 1 tablet daily.", at("08:00")],
    ["Take 1 tablet by mouth every day with food", at("08:00")],
    ["Take 2 tablets every morning", at("08:00")],
    ["Take 1 tablet once a day in the evening", at("20:00")],
    ["Take 1 tablet by mouth twice daily with breakfast and supper", at("08:00", "20:00")],
    ["Take 1 tablet two (2) times a day", at("08:00", "20:00")],
    ["TAKE 1 CAPSULE THREE TIMES DAILY WITH FOOD AND A FULL GLASS OF WATER", at("08:00", "14:00", "20:00")],
    ["Take 1 tablet daily at bedtime", at("21:00")],
    ["Take 1 tablet nightly", at("21:00")],
    [
      "Take 1 capsule every 8 (eight) hours",
      { type: "interval", everyMinutes: 480, from: "due", startsAt: NOW.toISOString() },
    ],
    ["Take 1 tablet as needed for pain", { type: "asNeeded" }],
    ["Inhale 2 puffs every 4 hours as needed for wheezing", { type: "asNeeded", minMinutes: 240 }],
  ])("proposes for %s", (text, schedule) => {
    expect(from(text)).toEqual(schedule);
  });

  // Plain directions as labels write them: each proposes, and what.
  it.each([
    ["Take 1 tablet by mouth once daily", at("08:00")],
    ["Take 1 tablet by mouth twice daily", at("08:00", "20:00")],
    ["Take 1 capsule by mouth three times daily", at("08:00", "14:00", "20:00")],
    ["Take 1 tablet by mouth at bedtime", at("21:00")],
    ["Take 1 tablet every 8 hours", every(480)],
    ["Take 1 tablet by mouth as needed", { type: "asNeeded" }],
    ["Take 1 tablet by mouth everyday at bedtime", at("21:00")],
    ["Take 1 tablet by mouth everyday in the morning", at("08:00")],
    ["Take 1 tablet by mouth everynight", at("21:00")],
    ["Take 1 tablet by mouth each day", at("08:00")],
    ["Take one tablet by mouth every day", at("08:00")],
    ["Take 1 capsule orally once a day", at("08:00")],
    ["Take 1 tab po twice daily", at("08:00", "20:00")],
    ["Take 1 cap by mouth nightly", at("21:00")],
    ["Take 1 tablet every morning and evening", at("08:00", "20:00")],
    ["Take 1 tablet by mouth daily with or without food", at("08:00")],
    ["Take 1 tablet daily Do not crush or chew", at("08:00")],
    // The caution words are the list reader's own (`HANDLING_CAUTION`): whatever it appends is read past here.
    ["Take 1 tablet daily Never crush", at("08:00")],
    ["Take 1 tablet daily No triturar", at("08:00")],
    ["Take 1 tablet daily Swallow whole", at("08:00")],
    ["Take 1 tablet by mouth daily with a full glass of water", at("08:00")],
    ["Take 1 tablet by mouth once daily for blood pressure", at("08:00")],
    ["Take 1 capsule by mouth twice daily with food", at("08:00", "20:00")],
    ["Take 1 tablet by mouth every 6 hours as needed for pain", { type: "asNeeded", minMinutes: 360 }],
    ["Instill 1 drop into both eyes twice daily", at("08:00", "20:00")],
    ["Apply a thin layer to affected area twice daily", at("08:00", "20:00")],
    ["Take 1 tablet by mouth daily with breakfast", at("08:00")],
    ["Take 1 tablet under the tongue as needed for chest pain", { type: "asNeeded" }],
    ["Take 1 tablet by mouth once daily on an empty stomach", at("08:00")],
    ["Chew 1 tablet by mouth daily", at("08:00")],
    ["Place 1 patch on skin daily", at("08:00")],
    ["Inhale 2 puffs every 4 hours as needed", { type: "asNeeded", minMinutes: 240 }],
    ["Take 1 capsule by mouth every 12 hours", every(720)],
    ["Take 1 capsule by mouth every 12 hours for infection", every(720)],
    ["Swallow 1 capsule whole once daily", at("08:00")],
    // A long word a letter off or a letter short is its plain word.
    ["Take 1 tablat by mouth once daily", at("08:00")],
    ["Take 1 tablet by moufh twice daily", at("08:00", "20:00")],
    ["Take 1 capsul by mouth at bedtime", at("21:00")],
  ])("proposes for %s", (text, schedule) => {
    expect(from(text)).toEqual(schedule);
  });

  // A word that limits, or isn't plain, even one read a letter off: none proposes.
  it.each([
    "Take 1 tablet daily untl gone",
    "Take 1 tablet daily befor surgery",
    "Take 1 tablet every 8 hours whie awake",
    "Take 1 tablet daily, do not take with grapefruit",
    "Take 1 tablet daily as directed by your doctor",
    "Take 1 tablet by mouth daily starting Monday",
    "Take 1 tablet by mouth daily except Sunday",
    "Take 1 tablet once daily for weekends only",
    "Take 1 tablet daily on weekdays",
    "Take 1 tablet twice daily for school days only",
    "Take 1 tablet by mouth twice daily until gone",
    "Take 1 or 2 tablets twice daily",
    "Take 1 tablet twice daily, then once daily",
    "Take 1 tablet daily, stop if rash occurs",
    "Take 1 tablet daily; increase to 2 after one week",
    "Take 1 tablet by mouth daily alternating with 2 tablets",
    // "No" before an English word forbids no handling: it says something of when.
    "Take 1 tablet daily, no break",
  ])("proposes nothing for %s", (text) => {
    expect(from(text)).toBeNull();
  });

  it.each([
    "Take 1 tablet every 4 to 6 hours",
    // An interval the form can't hold: round the clock would be another schedule.
    "Take 1 tablet every 8 hours while awake",
    "Take 1 tablet every 4 hours during waking hours",
    "Take 1 tablet every 4-6 hours as needed",
    // Words in parentheses still count: only a number said again is dropped.
    "Take 1 tablet every 8 hours (PRN)",
    // A condition or a course by doses is more than the form's schedule holds.
    "Take 1 tablet once daily if blood pressure is over 140",
    "Take 1 tablet every 8 hours as required for pain",
    "Take 1 tablet every 8 hours for 6 doses",
    // Any word that isn't a plain one may limit the schedule.
    "Take 1 tablet daily, hold for heart rate under 60",
    "Take 1 tablet twice daily, skip Sundays",
    "Take 1 tablet twice daily (max 4)",
    "Take 1 tablet twice weekly",
    "Take 1 tablet every other day",
    "Take 1 tablet four times daily",
    "Take 2 tablets daily for 3 days, then 1 tablet daily",
    "Take 1 tablet twice daily for 10 days",
    "Take 1 tablet in the morning and 2 at bedtime",
    "Take 4 tablets daily",
    "Take 1 tablet twice daily, max 2 in 24 hours",
    "Take 1 tablet as needed, no more than 3 a day",
    "Take 1 tablet every 36 hours",
    "Take as directed",
    "TOME 1 TABLETA 2 VECES AL DIA",
    "TOME 1 TABLETA CADA 8 HORAS",
    // A limit after the last "for", or a course cut short.
    "Take 1 tablet twice daily for nausea after chemo",
    "Take 1 tablet once daily for infection before procedures",
    "Take 1 tablet daily for swelling hold for dizziness",
    "Take 1 tablet three times daily for ten",
    "Take 1 tablet every 12 hours for a fortnight",
    // What comes and goes is no fixed dose round the clock.
    "Take 1 tablet every 4 hours for breakthrough pain",
    "Take 1 tablet every 6 hours for pain",
    "Take 1 capsule every 8 hours for severe nausea",
    // How many tablets, in words.
    "Take four tablets daily with a full glass of water",
    "Take two tablets daily on an empty stomach",
  ])("proposes nothing for %s", (text) => {
    expect(from(text)).toBeNull();
  });

  it("uses the group's own med times near the usual ones, each once", () => {
    const pass = (id: string, time: string, more?: Partial<SchedulePass>) => ({
      id,
      time,
      timing: null,
      ...more,
    });
    const passes = [
      pass("morning", "09:00"),
      pass("gone", "08:00", { deletedAt: "2026-01-01T00:00:00Z" }),
      pass("prn", "08:00", { timing: { type: "asNeeded" } }),
      pass("evening", "20:00"),
      pass("bed", "22:00"),
    ];
    expect(from("Take 1 tablet three times daily", passes)).toEqual({
      type: "scheduled",
      slots: [{ passId: "morning" }, { time: "14:00" }, { passId: "evening" }],
    });
    expect(from("Take 1 tablet at bedtime", passes)).toEqual({
      type: "scheduled",
      slots: [{ passId: "bed" }],
    });
  });
});

describe("the group's med times", () => {
  type Slot = readonly [name: string, time: string];
  const [MORNING, NOON, EVENING, BED] = [
    ["Morning", "08:00"],
    ["Noon", "12:00"],
    ["Evening", "18:00"],
    ["Bedtime", "21:00"],
  ] as const;
  /** What directions give in a group with these med times: a med time by its name, an own time by the clock, or null. */
  const given = (text: string, slots: readonly Slot[], named = true) => {
    const passes = slots.map(([name, time]) => ({ id: name, ...(named && { name }), time, timing: null }));
    const schedule = from(text, passes);
    if (schedule?.type !== "scheduled") return schedule;
    return schedule.slots.map((slot) => ("passId" in slot ? slot.passId : slot.time));
  };
  const FOUR = [MORNING, NOON, EVENING, BED];
  const EVENING_WORDS = [
    "in the evening",
    "every evening",
    "each evening",
    "with supper",
    "with dinner",
    "once daily with dinner",
    "daily in the evening",
  ];
  const BED_WORDS = [
    "at bedtime",
    "at night",
    "every night",
    "nightly",
    "each night at bedtime",
    "daily at bedtime",
  ];
  const TWICE = [
    "twice daily",
    "two times a day",
    "2x daily",
    "twice daily with meals",
    "twice daily with breakfast and supper",
    "twice daily with breakfast and dinner",
    "every morning and evening",
  ];

  it("gives evening and supper words the Evening, and bedtime words the Bedtime", () => {
    for (const named of [true, false]) {
      for (const words of EVENING_WORDS)
        expect(given(`Take 1 tablet ${words}`, FOUR, named), words).toEqual(["Evening"]);
      for (const words of BED_WORDS)
        expect(given(`Take 1 tablet ${words}`, FOUR, named), words).toEqual(["Bedtime"]);
      for (const words of TWICE)
        expect(given(`Take 1 tablet ${words}`, FOUR, named), words).toEqual(["Morning", "Evening"]);
      expect(given("Take 1 tablet three times daily with meals", FOUR, named)).toEqual([
        "Morning",
        "Noon",
        "Evening",
      ]);
      expect(given("Inject 8 units with supper", FOUR, named)).toEqual(["Evening"]);
    }
  });

  it.each([
    [
      ["Evening", "20:00"],
      ["Bedtime", "22:30"],
    ],
    [
      ["Evening", "17:30"],
      ["Bedtime", "21:30"],
    ],
    [
      ["Dinner", "17:00"],
      ["Before bed", "20:30"],
    ],
    [
      ["Cena", "19:00"],
      ["Al acostarse", "22:00"],
    ],
    [
      ["Noche", "20:30"],
      ["Al acostarse", "21:00"],
    ],
    [
      ["Slot 2", "18:30"],
      ["Slot 3", "21:00"],
    ],
  ] as const)("tells %j from %j", (evening, bed) => {
    const slots = [MORNING, evening, bed];
    for (const words of EVENING_WORDS)
      expect(given(`Take 1 tablet ${words}`, slots), words).toEqual([evening[0]]);
    for (const words of BED_WORDS) expect(given(`Take 1 tablet ${words}`, slots), words).toEqual([bed[0]]);
  });

  it("takes supper's med time before a later evening one", () => {
    const slots = [MORNING, ["Supper", "18:00"], ["Evening", "20:00"], BED] as const;
    expect(given("Take 1 tablet with supper", slots)).toEqual(["Supper"]);
    expect(given("Take 1 tablet in the evening", slots)).toEqual(["Evening"]);
  });

  it("never lends a med time to another part of the day: the usual time, or nothing where that is a guess", () => {
    // One med time only.
    expect(given("Take 1 tablet twice daily", [MORNING])).toEqual(["Morning", "20:00"]);
    expect(given("Take 1 tablet at bedtime", [MORNING])).toEqual(["21:00"]);
    // The default two: bedtime is not the evening.
    const two = [MORNING, ["Evening", "20:00"]] as const;
    expect(given("Take 1 tablet twice daily", two)).toEqual(["Morning", "Evening"]);
    expect(given("Take 1 tablet at bedtime", two)).toEqual(["21:00"]);
    // Supper with no evening med time, and a time that another part of the day has.
    expect(given("Inject 8 units with supper", [MORNING, BED])).toBeNull();
    expect(given("Take 1 tablet in the evening", [MORNING, ["Bedtime", "20:00"]])).toBeNull();
  });

  it("proposes no two doses close together", () => {
    const close = [MORNING, ["Afternoon", "16:00"], EVENING] as const;
    expect(given("Take 1 tablet three times daily", close)).toBeNull();
    expect(given("Take 1 tablet twice daily", close)).toEqual(["Morning", "Evening"]);
  });

  it("proposes nothing for Spanish directions, whatever the med times", () => {
    for (const words of [
      "con la cena",
      "por la noche",
      "al acostarse",
      "dos veces al dia",
      "cada noche",
      "con el desayuno",
    ])
      for (const slots of [[MORNING], [MORNING, BED], FOUR])
        expect(given(`Tome 1 tableta ${words}`, slots), words).toBeNull();
  });

  it("puts every word right in every group of one to five med times", () => {
    const five = [MORNING, NOON, ["Afternoon", "15:00"], EVENING, BED] as const;
    const groups = Array.from({ length: 31 }, (_, bits) => five.filter((__, i) => (bits + 1) & (1 << i)));
    for (const group of groups)
      for (const [words, late] of [
        ...EVENING_WORDS.map((one) => [one, false] as const),
        ...BED_WORDS.map((one) => [one, true] as const),
        ...TWICE.map((one) => [one, false] as const),
      ]) {
        const said = given(`Take 1 tablet ${words}`, group) as string[] | null;
        const where = `${words} in ${group.map(([name]) => name).join(", ")}`;
        if (late) expect(said, where).toEqual([group.includes(BED) ? "Bedtime" : "21:00"]);
        else {
          expect(said ?? [], where).not.toContain("Bedtime");
          if (group.includes(EVENING)) expect(said, where).toContain("Evening");
        }
      }
  });
});

describe("a range of times a day", () => {
  it.each([
    "1 tablet 1-3 times daily",
    "1 tablet 2 to 3 times a day",
    "1 capsule 1-2 times a day",
    "1 tablet one to two times daily",
    "1 tablet 1-3x daily",
  ])("proposes no times for %j", (directions) => {
    expect(scheduleFrom(directions, [], new Date("2026-12-23T18:00:00Z"))).toBeNull();
  });
});
