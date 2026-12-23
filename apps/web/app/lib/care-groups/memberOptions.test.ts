import { describe, expect, it } from "vitest";
import { matchesName, memberName } from "./memberOptions";

describe("matchesName", () => {
  it("takes the start of any word, accents ignored", () => {
    expect(matchesName("Sam Okafor", "oka")).toBe(true);
    expect(matchesName("Zoë Brandt", "zoe")).toBe(true);
    expect(matchesName("Alex Moreno", "ore")).toBe(false);
  });
});

describe("memberName", () => {
  it("marks yours, and names one with no name", () => {
    expect(memberName({ userId: "me", name: "Alex Moreno" }, "me")).toBe("Alex Moreno (you)");
    expect(memberName({ userId: "x", name: null }, "me")).toBe("Member");
  });
});
