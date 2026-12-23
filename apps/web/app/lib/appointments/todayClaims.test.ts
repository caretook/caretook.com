import { customRole } from "@caretook/data/domain";
import { createText, entryMembers, timeline, wordsOf } from "@caretook/data/i18n";
import { describe, expect, it } from "vitest";
import spanishRoles from "../../../../../packages/data/src/i18n/es/entryMembers";
import spanish from "../../../../../packages/data/src/i18n/es/timeline";
import { needLineText } from "./todayClaims";

// Every name is made up.
const ID = "7b0c6a2e-4f1d-4c3a-9e8b-2d5f6a7b8c9d";
const roleNames = new Map([[ID, "Interpreter"]]);

describe("needLineText", () => {
  it("names a built-in and a group's own role as written, never lowercased", () => {
    const driver = needLineText({ roles: ["driver"], count: 2 }, roleNames);
    const own = needLineText({ roles: [customRole(ID)], count: 1 }, roleNames);
    expect(driver).toContain("Driver");
    expect(own).toContain("Interpreter");
    expect([driver, own].join(" ")).not.toMatch(/driver|interpreter/);
  });

  it("names every open role in one list, the count once", () => {
    const both = needLineText({ roles: ["driver", customRole(ID)], count: 3 }, roleNames);
    expect(both).toContain("Driver and Interpreter");
    expect(both.match(/3/g)).toHaveLength(1);
  });

  it("with no role, says someone is needed, last after the named ones", () => {
    const none = needLineText({ roles: ["going"], count: 2 }, roleNames);
    expect(none).toContain("Someone needed");
    expect(none).toContain("2");
    expect(needLineText({ roles: ["going", "driver"], count: 2 }, roleNames)).toContain(
      "Driver and someone needed",
    );
  });

  it("in Spanish, the role reads as the role's own word", () => {
    const text = createText({ language: "es", english: [timeline, entryMembers] });
    text.addResourceBundle("es", spanish.ns, spanish.text);
    text.addResourceBundle("es", spanishRoles.ns, spanishRoles.text);
    const words = wordsOf(text, "es");
    expect(needLineText({ roles: ["driver"], count: 2 }, roleNames, words)).toContain(
      spanishRoles.text.roles.driver,
    );
    expect(needLineText({ roles: [customRole(ID)], count: 2 }, roleNames, words)).toContain("Interpreter");
  });
});
