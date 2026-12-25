import { expect, test } from "vitest";
import { LOUD_FLOOR_DB, tooLoud } from "./heardLoud";

test("a room is too loud only above the floor, and never when it couldn't be measured", () => {
  expect(tooLoud(LOUD_FLOOR_DB + 1)).toBe(true);
  expect(tooLoud(LOUD_FLOOR_DB)).toBe(false);
  expect(tooLoud(LOUD_FLOOR_DB - 10)).toBe(false);
  expect(tooLoud(-Infinity)).toBe(false);
  expect(tooLoud(Number.NaN)).toBe(false);
});
