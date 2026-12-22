import { expect, test } from "vitest";
import { highlightParts } from "./kitTypes";

test("highlightParts splits text into plain and matched parts", () => {
  expect(highlightParts("a knee b", [{ start: 2, end: 6 }])).toEqual([
    { text: "a ", match: false },
    { text: "knee", match: true },
    { text: " b", match: false },
  ]);
});
