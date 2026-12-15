import { describe, expect, it } from "vitest";

import { pageTitle } from "./pageTitle";

describe("pageTitle", () => {
  it("ends in the app's name", () => {
    expect(pageTitle("Medicamentos")).toBe("Medicamentos · Caretook");
  });

  it("puts the section between", () => {
    expect(pageTitle("Med times", "Medications")).toBe("Med times · Medications · Caretook");
  });

  it.each([undefined, null, ""])("leaves out missing words (%j)", (words) => {
    expect(pageTitle(words)).toBe("Caretook");
    expect(pageTitle(words, "Profile")).toBe("Profile · Caretook");
  });
});
