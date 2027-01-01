import { beforeEach, expect, it, vi } from "vitest";
import {
  hasScheduleOffer,
  offerSchedule,
  SCHEDULE_OFFER_MS,
  subscribeScheduleOffer,
  takeScheduleOffer,
} from "./scheduleOffer";

const NOW = 1_000_000;
beforeEach(() => {
  offerSchedule({ groupId: "g1", medicationId: "m1" }, NOW);
});

it("is taken once, by its group's page that shows the medication", () => {
  expect(takeScheduleOffer("g2", ["m1"], NOW)).toBeNull();
  expect(takeScheduleOffer("g1", ["m2"], NOW)).toBeNull();
  expect(hasScheduleOffer("g2", NOW)).toBe(false);
  expect(hasScheduleOffer("g1", NOW)).toBe(true);
  expect(takeScheduleOffer("g1", ["m2", "m1"], NOW + SCHEDULE_OFFER_MS - 1)).toBe("m1");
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
  offerSchedule({ groupId: "g1", medicationId: "m2" }, NOW);
  expect(heard).toHaveBeenCalledTimes(1);
  expect(takeScheduleOffer("g1", ["m1"], NOW)).toBeNull();
  expect(takeScheduleOffer("g1", ["m1", "m2"], NOW)).toBe("m2");
  expect(heard).toHaveBeenCalledTimes(2);
  stop();
});
