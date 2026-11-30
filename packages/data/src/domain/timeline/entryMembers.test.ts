import type { EntryMemberLink, EntryPeople } from "./entryMembers";

import { describe, expect, it } from "vitest";
import { ENTRY_MEMBER_ROLES, TIMELINE_ENTRY_KINDS } from "../../db/schema";
import { peopleOf, rolesFor, rolesForEntry } from "./entryMembers";

const LOGGER = "u-logger";
const SAM = "u-sam";
const dose = (status: string) => ({ kind: "dose", createdBy: LOGGER, details: { status } });
const vital = { kind: "vital", createdBy: LOGGER, details: { readings: [] } };
const event = { kind: "event", createdBy: LOGGER, details: null };

let n = 0;
const member = (role: string, userId: string): EntryMemberLink => ({
  id: `l${++n}`,
  role,
  userId,
  name: null,
});
const typed = (role: string, name: string): EntryMemberLink => ({ id: `l${++n}`, role, userId: null, name });
const inRole = (people: EntryPeople[], role: string) => people.find((p) => p.role === role)?.people;

describe("rolesFor", () => {
  it("lists each kind's roles, and none for a kind with no people", () => {
    expect(Object.fromEntries(TIMELINE_ENTRY_KINDS.map((kind) => [kind, rolesFor(kind)]))).toEqual({
      note: ["with", "phoneSupport"],
      symptom: ["with"],
      event: ["going", "driver", "with", "phoneSupport"],
      vital: ["measured", "assisted", "with"],
      dose: ["gave", "assisted", "with"],
      medicationChange: [],
      conditionChange: [],
    });
    expect(rolesFor("unknown")).toEqual([]);
  });

  it("uses every role", () => {
    const used = new Set(TIMELINE_ENTRY_KINDS.flatMap((kind) => rolesFor(kind)));
    expect([...used].sort()).toEqual([...ENTRY_MEMBER_ROLES].sort());
  });

  it("has no Gave for a dose not given", () => {
    expect(rolesForEntry(dose("given"))).toContain("gave");
    expect(rolesForEntry(dose("skipped"))).toEqual(["assisted", "with"]);
    expect(rolesForEntry(dose("refused"))).toEqual(["assisted", "with"]);
  });
});

describe("peopleOf", () => {
  it("defaults Gave and Measured to whoever logged the entry, and nothing else", () => {
    const logger = [{ type: "member", userId: LOGGER, linkIds: [] }];
    expect(peopleOf(dose("given"), [])).toEqual([{ role: "gave", people: logger }]);
    expect(peopleOf(vital, [])).toEqual([{ role: "measured", people: logger }]);
    expect(peopleOf(event, [])).toEqual([]);
  });

  it("replaces the default with a row, and keeps it beside a row in another role", () => {
    const gave = member("gave", SAM);
    expect(inRole(peopleOf(dose("given"), [gave]), "gave")).toEqual([
      { type: "member", userId: SAM, linkIds: [gave.id] },
    ]);
    const people = peopleOf(vital, [member("with", SAM)]);
    expect(people.map((p) => p.role)).toEqual(["measured", "with"]);
    expect(inRole(people, "measured")).toMatchObject([{ userId: LOGGER, linkIds: [] }]);
  });

  it("hides Gave, default or row, on a dose not given", () => {
    const links = [member("gave", SAM), member("with", SAM)];
    expect(peopleOf(dose("refused"), links).map((p) => p.role)).toEqual(["with"]);
    expect(peopleOf(dose("skipped"), [])).toEqual([]);
  });

  it("hides a role that doesn't fit the kind, and orders the rest", () => {
    const links = [member("with", SAM), member("gave", SAM), member("driver", SAM), member("going", SAM)];
    expect(peopleOf(event, links).map((p) => p.role)).toEqual(["going", "driver", "with"]);
  });

  it("shows a name repeated in one role once, with both rows", () => {
    const [a, b, c] = [typed("with", "Aunt May"), typed("with", " aunt may "), typed("driver", "Aunt May")];
    expect(peopleOf(event, [a, b, c])).toEqual([
      { role: "driver", people: [{ type: "name", name: "Aunt May", linkIds: [c.id] }] },
      { role: "with", people: [{ type: "name", name: "Aunt May", linkIds: [a.id, b.id] }] },
    ]);
  });

  it("reads a blank Gave as someone, never the logger", () => {
    const blank = typed("gave", "");
    expect(inRole(peopleOf(dose("given"), [blank]), "gave")).toEqual([
      { type: "someone", linkIds: [blank.id] },
    ]);
  });

  it("reads someone not in the group as a former member, once the members are known", () => {
    const gave = member("gave", SAM);
    const typeOf = (ids?: Set<string>) => inRole(peopleOf(dose("given"), [gave], ids), "gave")?.[0]?.type;
    expect(typeOf(new Set([LOGGER]))).toBe("former");
    expect(typeOf(new Set([LOGGER, SAM]))).toBe("member");
    expect(typeOf()).toBe("member");
    expect(peopleOf(vital, [], new Set([SAM]))).toEqual([
      { role: "measured", people: [{ type: "former", userId: LOGGER, linkIds: [] }] },
    ]);
  });
});
