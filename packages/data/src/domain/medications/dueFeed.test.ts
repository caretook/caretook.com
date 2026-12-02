import { describe, expect, it } from "vitest";
import { DUE_FEED_CHANGE_DAYS, DUE_FEED_DOSE_DAYS, dueFeedWindow, isDueFeedMedication } from "./dueFeed";

// Los Angeles, March 2026: clocks go forward on Sunday the 8th (PST, UTC-8,
// before; PDT, UTC-7, after), so a window over that week has midnights an
// hour apart in UTC.
const LA = "America/Los_Angeles";

const iso = (window: ReturnType<typeof dueFeedWindow>) => ({
  answersBefore: window.answersBefore.toISOString(),
  dosesFrom: window.dosesFrom.toISOString(),
  changesFrom: window.changesFrom.toISOString(),
});

describe("dueFeedWindow", () => {
  it("reads 7 days of doses before yesterday and changes from 8 days back", () => {
    expect([DUE_FEED_DOSE_DAYS, DUE_FEED_CHANGE_DAYS]).toEqual([7, 8]);
  });

  it("takes each bound at local midnight across the change to daylight time", () => {
    // Thursday the 12th: yesterday began in PDT, the 4th in PST.
    expect(iso(dueFeedWindow("2026-03-12", LA))).toEqual({
      answersBefore: "2026-03-11T07:00:00.000Z",
      dosesFrom: "2026-03-04T08:00:00.000Z",
      changesFrom: "2026-03-04T08:00:00.000Z",
    });
  });

  it("starts on the day of the change at its PST midnight", () => {
    // Monday the 9th: yesterday is the 23-hour Sunday.
    expect(iso(dueFeedWindow("2026-03-09", LA))).toEqual({
      answersBefore: "2026-03-08T08:00:00.000Z",
      dosesFrom: "2026-03-01T08:00:00.000Z",
      changesFrom: "2026-03-01T08:00:00.000Z",
    });
  });

  it("is plain midnights in UTC", () => {
    expect(iso(dueFeedWindow("2026-03-12", "UTC"))).toEqual({
      answersBefore: "2026-03-11T00:00:00.000Z",
      dosesFrom: "2026-03-04T00:00:00.000Z",
      changesFrom: "2026-03-04T00:00:00.000Z",
    });
  });
});

describe("isDueFeedMedication", () => {
  it("takes current and stopped medications, never deleted ones", () => {
    expect(isDueFeedMedication({ deletedAt: null })).toBe(true);
    expect(isDueFeedMedication({ deletedAt: undefined })).toBe(true);
    expect(isDueFeedMedication({ deletedAt: "2026-03-10T09:00:00.000Z" })).toBe(false);
    expect(isDueFeedMedication({ deletedAt: new Date("2026-03-10T09:00:00.000Z") })).toBe(false);
  });

  it("takes a live one whatever its status", () => {
    const live = [
      { status: "current", deletedAt: null },
      { status: "completed", deletedAt: null },
      { status: "discontinued", deletedAt: null },
    ];
    const deleted = { status: "discontinued", deletedAt: "2026-03-10T09:00:00.000Z" };
    expect([...live, deleted].filter(isDueFeedMedication)).toEqual(live);
  });
});
