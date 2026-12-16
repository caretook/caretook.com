import { describe, expect, it } from "vitest";
import { mentionRole } from "./mentionMembers.sync";

describe("mentionRole", () => {
  it("adds a mentioned member as Going on an event, With on a note or lab results, and nowhere else", () => {
    expect(mentionRole("event")).toBe("going");
    expect(mentionRole("note")).toBe("with");
    expect(mentionRole("labResults")).toBe("with");
    expect(mentionRole("symptom")).toBeNull();
  });
});
