import { todoWho } from "@caretook/data/labels/filters";
import { wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import { whoSection } from "./whoSection";

describe("the Assigned to section", () => {
  it("offers Everyone (the default), Assigned to me and Needs someone", () => {
    const section = whoSection("", "everyone");
    expect(section).toMatchObject({
      id: "who",
      title: "Assigned to",
      current: "everyone",
      defaultId: "everyone",
    });
    expect(section.options.map((o) => [o.id, o.label])).toEqual([
      ["everyone", todoWho.everyone],
      ["mine", todoWho.mine],
      ["unassigned", todoWho.unassigned],
    ]);
    expect(section.options.map((o) => o.label)).toEqual(["Everyone", "Assigned to me", "Needs someone"]);
  });

  it("sets or clears ?who= for each choice, with none on", () => {
    expect(whoSection("", "everyone").options.map((o) => o.search)).toEqual([
      "",
      "?who=mine",
      "?who=unassigned",
    ]);
  });

  it.each(["mine", "unassigned"] as const)("from %s, replaces it and keeps the other filters", (who) => {
    const section = whoSection(`?tag=t1&who=${who}&q=fax`, who);
    expect(section.current).toBe(who);
    expect(section.options.map((o) => o.search)).toEqual([
      "?tag=t1&q=fax",
      "?tag=t1&who=mine&q=fax",
      "?tag=t1&who=unassigned&q=fax",
    ]);
  });

  it("is in Spanish with Spanish words", () => {
    const section = whoSection("", "everyone", wordsOf(serverText("es", { throwOnMissing: true }), "es"));
    expect(section.title).toBe("Asignada a");
    expect(section.options.map((o) => o.label)).toEqual([
      "Todas las personas",
      "Asignadas a mí",
      "Necesita a alguien",
    ]);
  });
});
