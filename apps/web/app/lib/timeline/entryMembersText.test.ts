import type { EntryMemberLink } from "@caretook/data/domain";
import type { EntryMemberRole } from "@caretook/data/schema";

import { customRole } from "@caretook/data/domain";
import { createText, entryMembers, wordsOf } from "@caretook/data/i18n";
import { ENTRY_MEMBER_ROLES } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import spanish from "../../../../../packages/data/src/i18n/es/entryMembers";
import {
  lineOf,
  memberText,
  passPeopleLine,
  peopleLine,
  personText,
  roleNameOf,
  roleText,
  sayRole,
} from "./entryMembersText";

// Every name is made up.
const ME = "u-me";
const JUDY = "u-judy";
const reader = {
  members: new Map([
    [ME, "Sam Okafor"],
    [JUDY, "Judy Lark"],
  ]),
  meId: ME,
};
const event = { kind: "event", details: null, createdBy: ME };
const dose = (status: string) => ({ kind: "dose", details: { status }, createdBy: JUDY });
const vital = { kind: "vital", details: { readings: [] }, createdBy: ME };

let next = 0;
const link = (role: EntryMemberRole, who: { userId?: string; name?: string | null }): EntryMemberLink => ({
  id: `l${++next}`,
  role,
  userId: who.userId ?? null,
  name: who.name ?? null,
  contactId: null,
  contact: null,
});
const named = (role: EntryMemberRole, name: string) => link(role, { name });
const member = (role: EntryMemberRole, userId: string) => link(role, { userId });

describe("sayRole", () => {
  it("names a role, and with none says who alone", () => {
    const t = wordsOf(createText({ language: "en", english: [entryMembers] }), "en").of(entryMembers);
    const name = "Mark Vale";
    const said = (role: "going" | "driver") =>
      sayRole(t, "remove.label", roleNameOf(role, undefined), { name });
    expect(said("driver")).toContain("Driver");
    expect(said("going")).toContain(name);
    expect(said("going")).not.toContain(roleText("going", undefined));
  });
});

describe("peopleLine", () => {
  it("names each role once, in display order, however the rows are ordered", () => {
    expect(peopleLine(event, [member("driver", JUDY), named("going", "Mark Vale")], reader)).toBe(
      "Mark Vale · Driver Judy Lark",
    );
    expect(peopleLine(event, [named("with", "Aunt May"), named("with", "Mark Vale")], reader)).toBe(
      "Aunt May, Mark Vale",
    );
  });

  it("someone in a role and on it with none is under the role alone", () => {
    const both = [member("going", JUDY), member("driver", JUDY)];
    expect(peopleLine(event, both, reader)).toBe("Driver Judy Lark");
    expect(peopleLine(event, [...both, named("going", "Mark Vale")], reader)).toBe(
      "Mark Vale · Driver Judy Lark",
    );
  });

  it("a name typed twice in one role shows once", () => {
    expect(peopleLine(event, [named("with", "Aunt May"), named("with", "aunt may")], reader)).toBe(
      "Aunt May",
    );
    expect(peopleLine(event, [member("with", JUDY), member("going", JUDY)], reader)).toBe("Judy Lark");
  });

  it("nothing with no one to name: no rows, or the default Gave and Measured", () => {
    expect(peopleLine(event, [], reader)).toBe("");
    expect(peopleLine(dose("given"), [], reader)).toBe("");
    expect(peopleLine(vital, [], reader)).toBe("");
    // Only who it was with: the default Gave isn't named beside them.
    expect(peopleLine(dose("given"), [named("with", "Mark Vale")], reader)).toBe("With Mark Vale");
  });

  it("Gave and Measured when a row names someone other than the logger", () => {
    expect(peopleLine(dose("given"), [named("gave", "Mark Vale")], reader)).toBe("Given by Mark Vale");
    expect(peopleLine(vital, [member("measured", JUDY)], reader)).toBe("Measured by Judy Lark");
    expect(peopleLine(dose("given"), [member("gave", JUDY)], reader)).toBe("");
    expect(peopleLine(dose("given"), [member("gave", JUDY), named("gave", "Mark Vale")], reader)).toBe(
      "Given by Judy Lark, Mark Vale",
    );
  });

  it("a logger who has left still isn't named as their own Gave", () => {
    const left = { ...dose("given"), createdBy: "u-left" };
    expect(peopleLine(left, [member("gave", "u-left")], reader)).toBe("");
    expect(peopleLine(left, [member("gave", "u-other")], reader)).toBe("Given by Former member");
  });

  it("no Given by on a dose that wasn't given; who helped stays", () => {
    const people = [named("gave", "Mark Vale"), named("assisted", "Aunt May")];
    expect(peopleLine(dose("refused"), people, reader)).toBe("Assisted Aunt May");
    expect(peopleLine(dose("skipped"), [named("gave", "Mark Vale")], reader)).toBe("");
  });

  it("a blank name reads Someone", () => {
    expect(peopleLine(dose("given"), [named("gave", "")], reader)).toBe("Given by Someone");
    expect(peopleLine(vital, [named("measured", " ")], reader)).toBe("Measured by Someone");
  });

  it("in Spanish", () => {
    const text = createText({ language: "es", english: [entryMembers] });
    text.addResourceBundle("es", spanish.ns, spanish.text);
    const words = wordsOf(text, "es");
    expect(peopleLine(dose("given"), [named("gave", "Mark Vale")], reader, words)).toBe("Dado por Mark Vale");
    expect(peopleLine(event, [member("driver", JUDY)], reader, words)).toBe("Conduce: Judy Lark");
  });
});

describe("passPeopleLine", () => {
  /** A round: a dose per list of rows, all given and logged by Sam unless said. */
  const round = (...doses: { status?: string; createdBy?: string; links?: EntryMemberLink[] }[]): string => {
    const entries = doses.map(({ status = "given", createdBy = ME }, i) => ({
      ...dose(status),
      createdBy,
      id: String(i),
    }));
    return passPeopleLine(entries, (id) => doses[Number(id)]?.links ?? [], reader);
  };

  it("one Gave on every dose shows once, a typed name in any case", () => {
    expect(round({ links: [named("gave", "Mark Vale")] }, { links: [named("gave", "mark vale")] })).toBe(
      "Given by Mark Vale",
    );
    expect(round({ links: [member("gave", JUDY)] }, { links: [member("gave", JUDY)] })).toBe(
      "Given by Judy Lark",
    );
    expect(round({ links: [named("gave", "")] }, { links: [named("gave", " ")] })).toBe("Given by Someone");
  });

  it("different ones name everyone who gave one, the logger too", () => {
    expect(round({ links: [named("gave", "Mark Vale")] }, { links: [member("gave", JUDY)] })).toBe(
      "Given by Mark Vale, Judy Lark",
    );
    expect(round({}, { links: [member("gave", JUDY)] })).toBe("Given by Sam Okafor (you), Judy Lark");
  });

  it("nothing when the logger gave every given dose, stored or by default", () => {
    expect(round()).toBe("");
    expect(round({}, {})).toBe("");
    expect(round({ links: [member("gave", ME)] }, {})).toBe("");
    expect(round({ createdBy: "u-left" }, { createdBy: "u-left" })).toBe("");
  });

  it("doses two people logged name both: the row shows one logger", () => {
    expect(round({}, { createdBy: JUDY })).toBe("Given by Sam Okafor (you), Judy Lark");
    expect(round({ status: "refused" }, { createdBy: JUDY })).toBe("Given by Judy Lark");
    expect(round({}, { createdBy: JUDY, links: [member("gave", ME)] })).toBe("");
  });

  it("roles in the entry's order, whichever dose has them; a dose not given has no Gave", () => {
    const refused = { status: "refused", links: [named("assisted", "Aunt May"), named("gave", "Ann Reed")] };
    expect(round(refused, { links: [named("with", "Aunt May"), named("gave", "Mark Vale")] })).toBe(
      "Given by Mark Vale · Assisted Aunt May · With Aunt May",
    );
    expect(round(refused)).toBe("Assisted Aunt May");
  });
});

describe("a role's words", () => {
  const INTERPRETER = "5f2d8c14-7a3b-4e69-9d01-c4b7e2a86f35";
  const role = customRole(INTERPRETER);
  const roleNames = new Map([[INTERPRETER, "Interpreter"]]);
  const spanishWords = () => {
    const text = createText({ language: "es", english: [entryMembers] });
    text.addResourceBundle("es", spanish.ns, spanish.text);
    return wordsOf(text, "es");
  };

  it("a built-in's own, names or none, in the language", () => {
    for (const one of ENTRY_MEMBER_ROLES) {
      expect(roleText(one, undefined)).toBe(entryMembers.text.roles[one]);
      expect(roleText(one, roleNames)).toBe(entryMembers.text.roles[one]);
      expect(roleText(one, roleNames, spanishWords())).toBe(spanish.text.roles[one]);
    }
  });

  it("a group's own by its name, the same in every language", () => {
    expect(roleText(role, roleNames)).toBe("Interpreter");
    expect(roleText(customRole(INTERPRETER.toUpperCase()), roleNames)).toBe("Interpreter");
    expect(roleText(role, roleNames, spanishWords())).toBe("Interpreter");
  });

  it("Role while its name isn't known, or is blank", () => {
    const { unknown } = entryMembers.text.roles;
    expect(roleText(role, undefined)).toBe(unknown);
    expect(roleText(role, new Map())).toBe(unknown);
    expect(roleText(role, new Map([[INTERPRETER, ""]]))).toBe(unknown);
    expect(roleText(role, undefined, spanishWords())).toBe(spanish.text.roles.unknown);
  });

  it("the line takes the names its reader has", () => {
    const people = (name: string) => [{ type: "name" as const, name, linkIds: [] }];
    const held = [
      { role: "going" as const, people: people("Mark") },
      { role, people: people("Judy") },
    ];
    expect(lineOf(held, ME, { ...reader, roleNames })).toBe("Mark · Interpreter Judy");
    expect(lineOf(held, ME, reader)).toBe("Mark · Role Judy");
  });

  it("an event's line names its people in the group's own role", () => {
    const links = [named("going", "Mark"), { ...named("going", "Judy"), role }];
    expect(peopleLine(event, links, { ...reader, roleNames })).toBe("Mark · Interpreter Judy");
    expect(peopleLine(event, links, reader)).toBe("Mark · Role Judy");
  });
});

describe("names", () => {
  it("a member's, yours marked; one with no name, and one who left", () => {
    expect(memberText(JUDY, reader)).toBe("Judy Lark");
    expect(memberText(ME, reader)).toBe("Sam Okafor (you)");
    expect(memberText("u-blank", { ...reader, members: new Map([["u-blank", ""]]) })).toBe("Member");
    expect(personText({ type: "former", userId: "u-left", linkIds: [] }, reader)).toBe("Former member");
  });
});
