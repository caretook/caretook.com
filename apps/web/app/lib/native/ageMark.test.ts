import { expect, it } from "vitest";

import { markAfter } from "./ageMark";

it.each([
  [null, "oldEnough", "open"],
  [null, "under13", "stopped"],
  [null, "declined", "open"],
  [null, "noAnswer", null],
  ["open", "oldEnough", "open"],
  ["open", "under13", "stopped"],
  ["open", "declined", "open"],
  ["open", "noAnswer", "open"],
  ["stopped", "oldEnough", "open"],
  ["stopped", "under13", "stopped"],
  // Otherwise a no, or airplane mode, would undo the stop.
  ["stopped", "declined", "stopped"],
  ["stopped", "noAnswer", "stopped"],
] as const)("from %s, %s leaves %s", (mark, answer, after) => {
  expect(markAfter(mark, answer)).toBe(after);
});
