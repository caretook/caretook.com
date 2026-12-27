import type { SchedulePass } from "./directionsSchedule";

import { describe, expect, it } from "vitest";
import { saysAsNeeded, scheduleFrom } from "./directionsSchedule";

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

it("saysAsNeeded tells directions taken as needed, no schedule proposed for them or not, in both languages", () => {
  for (const said of [
    "Take 1 tablet every 4-6 hours as needed for pain",
    "1 tab PO q6h PRN",
    "Tomar 1 tableta cada 6 horas si es necesario",
    "Tomar 1 tableta según se necesite",
  ])
    expect(saysAsNeeded(said), said).toBe(true);
  for (const said of ["Take 1 tablet four times a day", "Tomar 1 tableta cuatro veces al día"])
    expect(saysAsNeeded(said), said).toBe(false);
});
