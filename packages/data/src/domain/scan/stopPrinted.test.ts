import { expect, test } from "vitest";
import { stopPrinted } from "./stopPrinted";

const TODAY = "2026-12-20";

test.each([
  ["Warfarin 5 mg DISCONTINUED 03/02/2026", "2026-03-02"],
  ["Warfarin 5 mg (stopped 3/2/26)", "2026-03-02"],
  ["Warfarin 5 mg tablet\tStopped on: Mar 2, 2026", "2026-03-02"],
  ["Warfarina 5 mg suspendido el 2 de marzo de 2026", "2026-03-02"],
  ["Warfarin 5 mg\nEnd date: 2026-03-02", "2026-03-02"],
  // A day that isn't the stop's own, a month alone, two days: none is the day it stopped.
  ["Warfarin 5 mg started 03/02/2026 Discontinued", undefined],
  ["Warfarin 5 mg (stopped 3/2026)", undefined],
  ["Warfarin 5 mg stopped 03/02/2026, discontinued 04/02/2026", undefined],
  ["Warfarin 5 mg Discontinued", undefined],
])("%s: stopped on %s", (source, day) => {
  expect(stopPrinted(source, TODAY)).toEqual(day ? { day } : {});
});

test("a day that reads two ways where days may come first is no day", () => {
  expect(stopPrinted("Warfarin 5 mg stopped 03/02/2026", TODAY, true)).toEqual({});
  expect(stopPrinted("Warfarin 5 mg stopped 25/02/2026", TODAY, true)).toEqual({ day: "2026-02-25" });
});

test("one on hold, or stopped only later, isn't over", () => {
  for (const source of [
    "Lisinopril 10 mg - ON HOLD",
    "Lisinopril 10 mg (hold until seen)",
    "Lisinopril 10 mg en pausa",
  ])
    expect(stopPrinted(source, TODAY)).toEqual({ still: "hold" });
  expect(stopPrinted("Lisinopril 10 mg End date: 01/15/2027", TODAY)).toEqual({
    still: "later",
    day: "2027-01-15",
  });
  expect(stopPrinted("Lisinopril 10 mg Discontinued, take until 01/15/2027", TODAY)).toEqual({
    still: "later",
  });
  for (const source of [
    "Lisinopril 10 mg Stop at next visit 01/15/2027",
    "Lisinopril 10 mg Stop after your appointment on 01/15/2027",
    "Lisinopril 10 mg Stop when refill runs out 01/15/2027",
    "Stop lisinopril after your appointment on 01/15/2027",
    "Stop lisinopril 10 mg at next visit 01/15/2027",
    "Discontinue lisinopril after your appointment on 01/15/2027",
    "Stop taking your lisinopril 10 mg tablets after your visit 01/15/2027",
    "Lisinopril 10 mg stop this medicine after your visit 01/15/2027",
    "Lisinopril 10 mg Discontinued, take until next visit 01/15/2027",
  ])
    expect(stopPrinted(source, TODAY), source).toEqual({ still: "later" });
  // Held first and stopped since.
  expect(stopPrinted("Lisinopril 10 mg held, then stopped 03/02/2026", TODAY)).toEqual({ day: "2026-03-02" });
});

test.each([
  ["Lisinopril 10 mg Discontinued 03/02/2026 Refill by 01/15/2027", "2026-03-02"],
  ["Lisinopril 10 mg Discontinued 03/02/2026, next visit Jan 15, 2027", "2026-03-02"],
  ["Lisinopril 10 mg Discontinued 03/02/2026 01/15/2027", "2026-03-02"],
  ["Lisinopril 10 mg Discontinued, last fill good to 01/15/2027", undefined],
  ["Lisinopril 10 mg Expires 01/15/2027 Discontinued", undefined],
  ["Lisinopril 10 mg once daily Refill by 01/15/2027 Discontinued", undefined],
  ["Lisinopril 10 mg Discontinued once daily at bedtime Refill by 01/15/2027", undefined],
  ["Stop lisinopril 10 mg once daily refill by 01/15/2027", undefined],
  ["Stop lisinopril 10 mg one tablet by mouth daily before visit 01/15/2027", undefined],
  ["Lisinopril 10 mg Discontinued Refills: 2 before 01/15/2027", undefined],
  ["Lisinopril 10 mg Discontinued Refills remaining: 2 before 01/15/2027", undefined],
  ["Lisinopril 10 mg Discontinued Refills left 2 before 01/15/2027", undefined],
  ["Lisinopril 10 mg Discontinued Rx ends 01/15/2027", undefined],
  ["Lisinopril 10 mg at bedtime\tExpires 01/15/2027\tDiscontinued", undefined],
  ["Lisinopril 10 mg suspendido, vence el 15 de enero de 2027", undefined],
])("%s: over, whatever else has a day to come", (source, day) => {
  expect(stopPrinted(source, TODAY)).toEqual(day ? { day } : {});
});
