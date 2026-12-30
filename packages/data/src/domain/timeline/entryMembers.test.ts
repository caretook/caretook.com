import type { EntryMemberLink, EntryPeople } from "./entryMembers";

import { describe, expect, it } from "vitest";
import { ENTRY_MEMBER_ROLES, TIMELINE_ENTRY_KINDS } from "../../db/schema";
import {
  offeredRoles,
  openRoles,
  peopleOf,
  readRole,
  rolesFor,
  rolesForEntry,
  takesCustomRoles,
} from "./entryMembers";
import { customRole } from "./groupRoles";

const LOGGER = "u-logger";
const SAM = "u-sam";
const COOK = customRole("0b8f6c1e-52a4-5d3b-9c7a-1e2f3a4b5c6d");
const WALKER = customRole("7d9e0f1a-63b5-5e4c-8d8b-2f3a4b5c6d7e");
const dose = (status: string) => ({ kind: "dose", createdBy: LOGGER, details: { status } });
const vital = { kind: "vital", createdBy: LOGGER, details: { readings: [] } };
const event = { kind: "event", createdBy: LOGGER, details: null };

let n = 0;
const member = (role: string, userId: string): EntryMemberLink => ({
  id: `l${++n}`,
  role,
  userId,
  name: null,
  contactId: null,
  contact: null,
});
const typed = (role: string, name: string): EntryMemberLink => ({
  id: `l${++n}`,
  role,
  userId: null,
  name,
  contactId: null,
  contact: null,
});
const DEE = "c-dee";
/** A saved person: Dee, or no one once deleted. */
const saved = (role: string, live = true, memberId: string | null = null): EntryMemberLink => ({
  ...member(role, ""),
  userId: null,
  contactId: DEE,
  contact: live ? { name: "Dee Marsh", type: "neighbor", memberId } : null,
});
const inRole = (people: EntryPeople[], role: string) => people.find((p) => p.role === role)?.people;

describe("rolesFor", () => {
  it("lists each kind's roles, and none for a kind with no people", () => {
    expect(Object.fromEntries(TIMELINE_ENTRY_KINDS.map((kind) => [kind, rolesFor(kind)]))).toEqual({
      note: ["with"],
      symptom: ["with"],
      event: ["going", "driver", "with", "phoneSupport"],
      vital: ["measured", "assisted", "with"],
      dose: ["gave", "assisted", "with"],
      medicationChange: [],
      conditionChange: [],
      nutrition: ["assisted", "with"],
      labResults: ["with"],
      paperwork: ["with"],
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

describe("readRole", () => {
  it("reads an event's With as Going, any role on a note as With, and every other as itself", () => {
    for (const kind of [...TIMELINE_ENTRY_KINDS, "unknown"])
      for (const role of [...ENTRY_MEMBER_ROLES, COOK]) {
        const read = kind === "note" ? "with" : kind === "event" && role === "with" ? "going" : role;
        expect(readRole(kind, role), `${kind} ${role}`).toBe(read);
      }
  });
});

describe("offeredRoles", () => {
  it("offers each kind's roles, without an event's With", () => {
    const offered = (kind: string) => offeredRoles({ kind, details: { status: "given" } });
    expect(Object.fromEntries(TIMELINE_ENTRY_KINDS.map((kind) => [kind, offered(kind)]))).toEqual({
      note: ["with"],
      symptom: ["with"],
      event: ["going", "driver", "phoneSupport"],
      vital: ["measured", "assisted", "with"],
      dose: ["gave", "assisted", "with"],
      medicationChange: [],
      conditionChange: [],
      nutrition: ["assisted", "with"],
      labResults: ["with"],
      paperwork: ["with"],
    });
  });

  it("has no Gave for a dose not given", () => {
    expect(offeredRoles(dose("skipped"))).toEqual(["assisted", "with"]);
  });

  describe("with the group's own roles", () => {
    const COOK_ID = COOK.slice("custom-".length);
    const WALKER_ID = WALKER.slice("custom-".length);
    const READER = customRole("1c2d3e4f-5a6b-5c7d-8e9f-0a1b2c3d4e5f");
    const NEW = customRole("2d3e4f5a-6b7c-5d8e-9f0a-1b2c3d4e5f6a");
    const listed = [
      { id: WALKER_ID, name: "walker" },
      { id: COOK_ID, name: "Cook" },
    ];
    const note = { kind: "note", details: null };

    it("offers the built-ins, then the group's roles by name, then the entry's own not listed, then the pending", () => {
      expect(offeredRoles(event, listed, [{ role: READER }, { role: "driver" }], [NEW])).toEqual([
        "going",
        "driver",
        "phoneSupport",
        COOK,
        WALKER,
        READER,
        NEW,
      ]);
    });

    it("offers each role once: one held or pending that's listed stays in its place", () => {
      expect(offeredRoles(event, listed, [{ role: WALKER }, { role: WALKER }], [COOK])).toEqual([
        "going",
        "driver",
        "phoneSupport",
        COOK,
        WALKER,
      ]);
    });

    it("skips a stored role it doesn't know", () => {
      expect(offeredRoles(event, [], [{ role: "custom-nope" }, { role: "chef" }])).toEqual([
        "going",
        "driver",
        "phoneSupport",
      ]);
    });

    it("offers only With on a note, whatever is held, needed or pending there", () => {
      const onNote = [{ role: READER }, { role: "phoneSupport" }, { role: WALKER }];
      expect(offeredRoles(note, listed, onNote, [NEW])).toEqual(["with"]);
    });

    it("offers only the built-ins on a dose, a vital or a symptom", () => {
      for (const entry of [dose("given"), vital, { kind: "symptom", details: null }])
        expect(offeredRoles(entry, listed, [{ role: READER }], [NEW]), entry.kind).toEqual(
          offeredRoles(entry),
        );
    });

    it("offers as before given none", () => {
      expect(offeredRoles(event, [], [], [])).toEqual(["going", "driver", "phoneSupport"]);
    });
  });

  describe("with roles hidden in the group", () => {
    const COOK_ID = COOK.slice("custom-".length);
    const WALKER_ID = WALKER.slice("custom-".length);
    const listed = [
      { id: WALKER_ID, name: "walker" },
      { id: COOK_ID, name: "Cook" },
    ];
    const hidden = new Set([COOK, "driver", "phoneSupport"] as const);

    it("leaves a hidden built-in and a hidden group role out", () => {
      expect(offeredRoles(event, listed, [], [], hidden)).toEqual(["going", WALKER]);
    });

    it("offers a hidden role held, needed or pending here, in its place", () => {
      expect(offeredRoles(event, listed, [{ role: "driver" }, { role: COOK }], [], hidden)).toEqual([
        "going",
        "driver",
        COOK,
        WALKER,
      ]);
      expect(offeredRoles(event, listed, [{ role: "phoneSupport" }], [COOK], hidden)).toEqual([
        "going",
        "phoneSupport",
        COOK,
        WALKER,
      ]);
    });

    it("always offers no role, hidden before or not", () => {
      const going = new Set(["going"] as const);
      expect(offeredRoles(event, [], [], [], going)).toEqual(["going", "driver", "phoneSupport"]);
      expect(offeredRoles(event, [], [{ role: "with" }], [], going)).toEqual([
        "going",
        "driver",
        "phoneSupport",
      ]);
    });

    it("offers today's list with nothing hidden", () => {
      expect(offeredRoles(event, listed, [], [], new Set())).toEqual(offeredRoles(event, listed, [], []));
    });
  });
});

describe("peopleOf", () => {
  it("defaults Gave and Measured to whoever logged the entry, and nothing else", () => {
    const logger = [{ type: "member", userId: LOGGER, linkIds: [] }];
    expect(peopleOf(dose("given"), [])).toEqual([{ role: "gave", people: logger }]);
    expect(peopleOf(vital, [])).toEqual([{ role: "measured", people: logger }]);
    expect(peopleOf(event, [])).toEqual([]);
  });

  it("shows a member and the saved person linked to them once, with both rows, and a role of either is held", () => {
    const [own, theirs] = [member("driver", SAM), saved("driver", true, SAM)];
    expect(inRole(peopleOf(event, [own, theirs], new Set([SAM])), "driver")).toEqual([
      { type: "member", userId: SAM, linkIds: [own.id, theirs.id] },
    ]);
    expect(openRoles(event, [{ role: "driver" }], [theirs], new Set([SAM]))).toEqual([]);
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
    expect(peopleOf(event, links).map((p) => p.role)).toEqual(["going", "driver"]);
  });

  it("shows a name repeated in one role once, with both rows", () => {
    const [a, b, c] = [typed("with", "Aunt May"), typed("with", " aunt may "), typed("driver", "Aunt May")];
    expect(peopleOf(event, [a, b, c])).toEqual([
      { role: "going", people: [{ type: "name", name: "Aunt May", linkIds: [a.id, b.id] }] },
      { role: "driver", people: [{ type: "name", name: "Aunt May", linkIds: [c.id] }] },
    ]);
  });

  it("puts an event's With in Going: someone in both is one, with both rows", () => {
    const [sam, may] = [member("with", SAM), typed("with", "Aunt May")];
    expect(peopleOf(event, [sam, may])).toEqual([
      {
        role: "going",
        people: [
          { type: "member", userId: SAM, linkIds: [sam.id] },
          { type: "name", name: "Aunt May", linkIds: [may.id] },
        ],
      },
    ]);
    const [going, name] = [member("going", SAM), typed("going", "aunt may")];
    expect(inRole(peopleOf(event, [sam, going, name, may]), "going")).toEqual([
      { type: "member", userId: SAM, linkIds: [sam.id, going.id] },
      { type: "name", name: "aunt may", linkIds: [name.id, may.id] },
    ]);
  });

  it("keeps With on every other kind", () => {
    const row = member("with", SAM);
    for (const entry of [dose("given"), vital, { ...event, kind: "note" }, { ...event, kind: "symptom" }])
      expect(inRole(peopleOf(entry, [row]), "with"), entry.kind).toEqual([
        { type: "member", userId: SAM, linkIds: [row.id] },
      ]);
  });

  it("reads a saved person with who they are, once per role, and a deleted one still by their id", () => {
    const row = saved("driver");
    const gone = saved("phoneSupport", false);
    expect(peopleOf(event, [row, { ...row, id: "again" }, gone])).toEqual([
      {
        role: "driver",
        people: [{ type: "contact", contactId: DEE, contact: row.contact, linkIds: [row.id, "again"] }],
      },
      {
        role: "phoneSupport",
        people: [{ type: "contact", contactId: DEE, contact: null, linkIds: [gone.id] }],
      },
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

describe("a group's own roles", () => {
  const members = new Set([LOGGER, SAM]);

  it("fit an event, and nothing else", () => {
    expect(TIMELINE_ENTRY_KINDS.filter(takesCustomRoles)).toEqual(["event"]);
    expect(takesCustomRoles("unknown")).toBe(false);
  });

  it("come after the built-ins, as their rows come, each with its people once", () => {
    const links = [
      member(WALKER, SAM),
      typed(COOK, "Aunt May"),
      member("with", SAM),
      typed(COOK, "aunt may"),
    ];
    expect(peopleOf(event, links)).toEqual([
      { role: "going", people: [{ type: "member", userId: SAM, linkIds: [links[2]!.id] }] },
      { role: WALKER, people: [{ type: "member", userId: SAM, linkIds: [links[0]!.id] }] },
      { role: COOK, people: [{ type: "name", name: "Aunt May", linkIds: [links[1]!.id, links[3]!.id] }] },
    ]);
  });

  it("are ignored on a dose, a vital and a symptom, and when malformed", () => {
    const row = member(COOK, SAM);
    for (const entry of [dose("given"), vital, { ...event, kind: "symptom" }])
      expect(inRole(peopleOf(entry, [row]), COOK), entry.kind).toBeUndefined();
    expect(peopleOf(event, [member("custom-x", SAM), member(COOK.toUpperCase(), SAM)])).toEqual([]);
    expect(openRoles(dose("given"), [{ role: COOK }], [], members)).toEqual([]);
    expect(openRoles(event, [{ role: "custom-x" }], [], members)).toEqual([]);
  });

  it("are open when needed, after the built-ins, until someone holds them", () => {
    const needs = [COOK, "driver", WALKER].map((role) => ({ role }));
    expect(openRoles(event, needs, [], members)).toEqual(["driver", COOK, WALKER]);
    expect(openRoles(event, needs, [member(COOK, SAM)], members)).toEqual(["driver", WALKER]);
    expect(openRoles(event, needs, [typed(COOK, "Aunt May")], members)).toEqual(["driver", WALKER]);
    const left = [member(COOK, "u-left"), typed(COOK, "")];
    expect(openRoles(event, needs, left, members)).toEqual(["driver", COOK, WALKER]);
  });
});

describe("a note", () => {
  const note = { kind: "note", createdBy: LOGGER, details: null };
  const members = new Set([LOGGER, SAM]);

  it("reads an older row in Phone support or a group's own role as With, each person once", () => {
    const links = [typed("phoneSupport", "Mark Lark"), member(COOK, SAM), member("with", SAM)];
    expect(peopleOf(note, links, members)).toEqual([
      {
        role: "with",
        people: [
          { type: "name", name: "Mark Lark", linkIds: [links[0]!.id] },
          { type: "member", userId: SAM, linkIds: [links[1]!.id, links[2]!.id] },
        ],
      },
    ]);
  });

  it("has no open role, whatever needs are stored", () => {
    expect(
      openRoles(note, [{ role: "with" }, { role: "phoneSupport" }, { role: COOK }], [], members),
    ).toEqual([]);
  });
});

describe("openRoles", () => {
  const needs = (...roles: string[]) => roles.map((role) => ({ role }));
  const members = new Set([LOGGER, SAM]);

  it("is open with nobody in the role, or only in another", () => {
    expect(openRoles(event, needs("driver"), [], members)).toEqual(["driver"]);
    expect(openRoles(event, needs("driver"), [member("going", SAM)], members)).toEqual(["driver"]);
  });

  it("is filled by a member or a typed name", () => {
    expect(openRoles(event, needs("driver"), [member("driver", SAM)], members)).toEqual([]);
    expect(openRoles(event, needs("driver"), [typed("driver", "Aunt May")], members)).toEqual([]);
  });

  it("isn't filled by a former member or a blank name, unless someone else holds it too", () => {
    const left = member("driver", "u-left");
    const blanks = [typed("driver", ""), typed("driver", "  ")];
    expect(openRoles(event, needs("driver"), [left], members)).toEqual(["driver"]);
    expect(openRoles(event, needs("driver"), blanks, members)).toEqual(["driver"]);
    expect(openRoles(event, needs("driver"), [left, ...blanks, member("driver", SAM)], members)).toEqual([]);
  });

  it("is filled by a saved person, and open again once they're deleted", () => {
    expect(openRoles(event, needs("driver"), [saved("driver")], members)).toEqual([]);
    expect(openRoles(event, needs("driver"), [saved("driver", false)], members)).toEqual(["driver"]);
  });

  it("takes a member's row as filling it until the members are known", () => {
    expect(openRoles(event, needs("driver"), [member("driver", "u-left")])).toEqual([]);
  });

  it("gives two needs in display order, and only the one nobody holds", () => {
    const two = needs("phoneSupport", "driver");
    expect(openRoles(event, two, [], members)).toEqual(["driver", "phoneSupport"]);
    expect(openRoles(event, two, [member("driver", SAM)], members)).toEqual(["phoneSupport"]);
  });

  it("takes With and Going on an event as one: either fills the other's need", () => {
    for (const [need, held] of [
      ["with", "going"],
      ["going", "with"],
    ] as const) {
      expect(openRoles(event, needs(need), [member(held, SAM)], members)).toEqual([]);
      expect(openRoles(event, needs(need), [typed(held, "Aunt May")], members)).toEqual([]);
      expect(openRoles(event, needs(need), [member(held, "u-left")], members)).toEqual([need]);
      expect(openRoles(event, needs(need), [typed(held, "")], members)).toEqual([need]);
      expect(openRoles(event, needs(need), [member("driver", SAM)], members)).toEqual([need]);
    }
  });

  it("gives With and Going as stored when both are needed, and neither once either is held", () => {
    const both = needs("with", "going");
    expect(openRoles(event, both, [], members)).toEqual(["going", "with"]);
    expect(openRoles(event, both, [member("with", SAM)], members)).toEqual([]);
    expect(openRoles(event, both, [member("going", SAM)], members)).toEqual([]);
  });

  it("is never open without a need, nor for a role that doesn't fit", () => {
    expect(openRoles(event, [], [], members)).toEqual([]);
    expect(openRoles(event, needs("gave", "unknown"), [], members)).toEqual([]);
  });
});
