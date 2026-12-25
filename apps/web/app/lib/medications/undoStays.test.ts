import { describe, expect, it } from "vitest";
import { undoStaysText } from "./undoStays";

describe("what an Undo of a medication's add says it left", () => {
  it("says nothing when the save made nothing beside it", () => {
    expect(undoStaysText({ contacts: [], medTimes: [] })).toBeNull();
  });

  it("names the one contact, or the one med time in quotes", () => {
    expect(undoStaysText({ contacts: ["Example Pharmacy"], medTimes: [] })).toBe(
      "Example Pharmacy stays in Contacts.",
    );
    expect(undoStaysText({ contacts: [], medTimes: ["Bedtime"] })).toBe("The med time “Bedtime” stays.");
  });

  it("names up to three, and past three the first two and a count", () => {
    const contacts = ["Example Pharmacy", "Dr. Example"];
    expect(undoStaysText({ contacts, medTimes: [] })).toBe("Example Pharmacy and Dr. Example stay.");
    expect(undoStaysText({ contacts, medTimes: ["Bedtime"] })).toBe(
      "Example Pharmacy, Dr. Example and Bedtime stay.",
    );
    expect(undoStaysText({ contacts, medTimes: ["Bedtime", "Teatime"] })).toBe(
      "Example Pharmacy, Dr. Example and 2 more stay.",
    );
  });
});
