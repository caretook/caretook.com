import { describe, expect, test } from "vitest";
import { contactRow } from "./contactRow";

describe("the row an entry's linked contacts are in", () => {
  test.each([
    ["event", "seeing"],
    ["note", "about"],
    ["labResults", "about"],
  ] as const)("%s: %s", (kind, row) => {
    expect(contactRow(kind)).toBe(row);
  });
});
