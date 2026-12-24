import type { SchedulePass } from "./directionsSchedule";

import { describe, expect, it } from "vitest";
import { scheduleFrom } from "./directionsSchedule";

const NOW = new Date("2026-12-23T18:00:00.000Z");
const from = (text: string, passes: SchedulePass[] = []) => scheduleFrom(text, passes, NOW);
const at = (...times: string[]) => ({ type: "scheduled", slots: times.map((time) => ({ time })) });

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

  // Plain directions as labels write them: each proposes.
  it.each([
    "Take 1 tablet by mouth once daily",
    "Take 1 tablet by mouth twice daily",
    "Take 1 capsule by mouth three times daily",
    "Take 1 tablet by mouth at bedtime",
    "Take 1 tablet every 8 hours",
    "Take 1 tablet by mouth as needed",
    "Take 1 tablet by mouth everyday at bedtime",
    "Take 1 tablet by mouth everyday in the morning",
    "Take 1 tablet by mouth everynight",
    "Take 1 tablet by mouth each day",
    "Take one tablet by mouth every day",
    "Take 1 capsule orally once a day",
    "Take 1 tab po twice daily",
    "Take 1 cap by mouth nightly",
    "Take 1 tablet every morning and evening",
    "Take 1 tablet by mouth daily with or without food",
    "Take 1 tablet by mouth daily with a full glass of water",
    "Take 1 tablet by mouth once daily for blood pressure",
    "Take 1 capsule by mouth twice daily with food",
    "Take 1 tablet by mouth every 6 hours as needed for pain",
    "Instill 1 drop into both eyes twice daily",
    "Apply a thin layer to affected area twice daily",
    "Take 1 tablet by mouth daily with breakfast",
    "Take 1 tablet under the tongue as needed for chest pain",
    "Take 1 tablet by mouth once daily on an empty stomach",
    "Chew 1 tablet by mouth daily",
    "Place 1 patch on skin daily",
    "Inhale 2 puffs every 4 hours as needed",
    "Take 1 capsule by mouth every 12 hours",
    "Swallow 1 capsule whole once daily",
    // A long word a letter off or a letter short is its plain word.
    "Take 1 tablat by mouth once daily",
    "Take 1 tablet by moufh twice daily",
    "Take 1 capsul by mouth at bedtime",
  ])("proposes for %s", (text) => {
    expect(from(text)).not.toBeNull();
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
    "Take 1 tablet by mouth twice daily until gone",
    "Take 1 or 2 tablets twice daily",
    "Take 1 tablet twice daily, then once daily",
    "Take 1 tablet daily, stop if rash occurs",
    "Take 1 tablet daily; increase to 2 after one week",
    "Take 1 tablet by mouth daily alternating with 2 tablets",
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
