// The marketing screenshot generator's retakes (scripts/browser-checks/capture-under-cap.mjs),
// with a stub capture: importing the generator itself would run it.
import { expect, it } from "vitest";

import { captureUnderCap } from "../browser-checks/capture-under-cap.mjs";

const OPTIONS = { maxBytes: 10, quality: 78, step: 6, floor: 60 };
/** A capture that answers with each picture in turn (null: it timed out). */
const captures = (...pictures) => {
  return async () => pictures.shift() ?? null;
};

it("a retake that times out keeps the earlier picture with its own quality, and says it timed out", async () => {
  const large = Buffer.alloc(11);
  expect(await captureUnderCap(captures(large, null), OPTIONS)).toEqual({
    bytes: large,
    quality: 78,
    timedOutAt: 72,
  });
});

it("a first capture that times out leaves no picture", async () => {
  const { bytes, timedOutAt } = await captureUnderCap(captures(null), OPTIONS);
  expect(bytes).toBeNull();
  expect(timedOutAt).toBe(78);
});
