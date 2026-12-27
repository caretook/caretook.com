import { describe, expect, it } from "vitest";
import { isOfMore, leftOfDose, opensOnMass } from "./doseWords";

const left = (directions: string) => leftOfDose(directions, () => undefined);

describe("directions made of known ways of saying a dose", () => {
  it.each([
    "",
    "1 tablet daily",
    "Take 1 tablet (20 mg total) by mouth 2 (two) times a day for 7 days.",
    "1 three times daily",
    "1 up to 3 times a day prn",
    "take 1 at bedtime",
    "1/2 tablet in the morning and 1 1/2 tablets at night",
    "1½ tablets daily",
    "1-2 tabs po q4-6h prn pain",
    "2 puffs every 4 to 6 hours as needed for wheezing",
    "Inject 10 units under the skin at bedtime",
    "1 tablet at 8 am and 1 tablet at 8:30 pm",
    "1-0-1",
    "Take 2 tablets daily on days 2, 3 and 4 of each cycle.",
    "1 tablet every 6 hours, max 4 per day",
    "Dissolve 1 on tongue as needed",
    "Hold if systolic below 100",
    "1 tableta cada 8 horas con comida",
    "un comprimido por la mañana y otro por la noche",
    "Tome 1 cápsula a las 8",
    "Apply a thin layer twice daily",
    "1 tablet Monday, Wednesday and Friday",
    "Take one (1) tablet by mouth once a day",
    "Take 1 and 1/2 tablets daily",
    "Swish 15 ml for 30 seconds and spit twice daily",
    "1 tablet daily Monday through Friday",
    "1 morning 1 afternoon 1 night",
    "1 tablet every morning before breakfast and at bedtime",
    "1 tablet in the evening with supper",
    "Take 1 tablet every 6-8 hours, no more than 4 a day",
    "8 tablets once a week",
    "1 tableta con el estómago vacío",
  ])("%j leaves nothing", (directions) => {
    expect(left(directions)).toEqual([]);
  });

  it.each([
    "1 tablet at bedtime 6/1",
    "Take 1 tablet daily?",
    "1 tablet daily 14",
    "1 tablet daily #30",
    "1 tablet at bedtime 2",
    "1 tablet twice daily zzyzx",
    "1 tablet daily 20",
    "10 units at bedtime 14",
    "1 tableta diaria 5",
    "take one (2) tablets daily",
    "take 1 2 tablets daily",
    "take 1 1/2 1 tablet daily",
    "one two tablets daily",
    "inject 10 12 units at bedtime",
    "6 tablets daily weekly",
    "1 tablet weekly daily",
    "1 tablet every other day daily",
    "1 tablet daily Monday",
    "1 tablet every morning at bedtime",
    "1 tablet with food without food",
    "1 tablet for 5 days for 7 days",
    "1 tablet every 68 hours",
    "cada 812 horas",
    "1 tablet 12 times daily",
    "2-1 tablets daily",
    "1 tablet once twice daily",
    "1 tablet 2 puffs daily",
    "1-20 tablets daily",
    "100 tablets daily",
    "1 tablet every hours",
    "take tablet daily",
    "1 tablet daily *",
    "take ~1 tablet daily",
    "1 more tablet daily",
    "1 tablet daily next week",
    "Antes 1 tableta al día",
  ])("%j leaves something", (directions) => {
    expect(left(directions)).not.toEqual([]);
  });
});

describe("a strength for each part of a medicine", () => {
  it.each([
    ["20 mg/40 mg", 1],
    ["20 mg 40 mg", 1],
    ["05 mg", 1],
    ["10-20 mg", 1],
    ["5-160-25 mg", 2],
  ])("%j is more than %i", (strength, parts) => {
    expect(isOfMore(strength, parts)).toBe(true);
  });

  it.each([
    ["20 mg", 1],
    ["12,000 units", 1],
    ["40 mg/0.4 mL", 1],
    ["9.5 mg/24 hr", 1],
    ["100 units/mL", 1],
    ["100,000 units/g", 1],
    ["70/30", 1],
    ["600 mg/400 units", 1],
    ["5-325 mg", 2],
    ["5-160-12.5 mg", 3],
  ])("%j is no more than %i", (strength, parts) => {
    expect(isOfMore(strength, parts)).toBe(false);
  });

  it("sees a second amount where the directions open, in another unit too", () => {
    expect(opensOnMass("50 mcg", "0.075 mg - 1 tablet daily")).toBe(true);
    expect(opensOnMass("100 units/mL", "10 units at bedtime")).toBe(false);
    expect(opensOnMass("50 mcg", "1 tablet daily")).toBe(false);
  });
});
