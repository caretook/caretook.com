import { beforeEach, expect, it, vi } from "vitest";
import {
  hasScheduleOffer,
  offerSchedules,
  SCHEDULE_OFFER_MS,
  subscribeScheduleOffer,
  takeScheduleOffer,
  unscheduled,
} from "./scheduleOffer";

const NOW = 1_000_000;
beforeEach(() => {
  offerSchedules({ groupId: "g1", medicationIds: ["m1", "m3"] }, NOW);
});

it("is taken once, by its group's page that shows the medication", () => {
  expect(takeScheduleOffer("g2", ["m1"], NOW)).toBeNull();
  expect(takeScheduleOffer("g1", ["m2"], NOW)).toBeNull();
  expect(hasScheduleOffer("g2", NOW)).toBe(false);
  expect(hasScheduleOffer("g1", NOW)).toBe(true);
  expect(takeScheduleOffer("g1", ["m2", "m1"], NOW + SCHEDULE_OFFER_MS - 1)).toEqual(["m1", "m3"]);
  expect(takeScheduleOffer("g1", ["m1"], NOW)).toBeNull();
});

it("is over after a minute", () => {
  expect(hasScheduleOffer("g1", NOW + SCHEDULE_OFFER_MS)).toBe(false);
  expect(takeScheduleOffer("g1", ["m1"], NOW + SCHEDULE_OFFER_MS)).toBeNull();
  // Not only ignored: gone.
  expect(takeScheduleOffer("g1", ["m1"], NOW)).toBeNull();
});

it("gives way to a newer one, and says each change", () => {
  const heard = vi.fn();
  const stop = subscribeScheduleOffer(heard);
  offerSchedules({ groupId: "g1", medicationIds: ["m2"] }, NOW);
  expect(heard).toHaveBeenCalledTimes(1);
  expect(takeScheduleOffer("g1", ["m1"], NOW)).toBeNull();
  expect(takeScheduleOffer("g1", ["m1", "m2"], NOW)).toEqual(["m2"]);
  expect(heard).toHaveBeenCalledTimes(2);
  stop();
});

it("is made for none but those taken now with no schedule, and a save with none leaves the last one's", () => {
  const unknown = { type: "unknown" } as const;
  expect(
    unscheduled([
      { id: "new", content: { name: "A", schedule: unknown } },
      { id: "stopped", content: { name: "B", schedule: unknown, status: "discontinued" } },
      { id: "as needed", content: { name: "C", schedule: { type: "asNeeded" } } },
    ]),
  ).toEqual(["new"]);
  offerSchedules({ groupId: "g1", medicationIds: [] }, NOW);
  expect(hasScheduleOffer("g1", NOW)).toBe(true);
});
