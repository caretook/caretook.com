import type { RolePeople } from "./peopleList";
import type { Pressed } from "./roleChanges";

import { customRole } from "@caretook/data/domain";
import { describe, expect, test } from "vitest";
import { heldRoles, press, roleChanges, rolesOffered, rolesPicked } from "./roleChanges";

const PEOPLE: RolePeople[] = [
  {
    role: "going",
    people: [
      { type: "member", userId: "u-rosa", linkIds: ["g1", "w1"] },
      { type: "name", name: "Aunt May", linkIds: ["n1"] },
    ],
  },
  { role: "driver", people: [{ type: "member", userId: "u-rosa", linkIds: ["d1"] }] },
];

describe("the roles someone holds", () => {
  test("a member's by id, each with every row read as it", () => {
    const alone = PEOPLE.slice(0, 1);
    expect([...heldRoles(alone, { userId: "U-ROSA" })]).toEqual([["going", ["g1", "w1"]]]);
  });
  test("with one, being on it with no role isn't held too", () => {
    expect([...heldRoles(PEOPLE, { userId: "U-ROSA" })]).toEqual([["driver", ["d1"]]]);
  });
  test("a typed name's in any case, spaces around it aside", () => {
    expect([...heldRoles(PEOPLE, { name: " aunt may " })]).toEqual([["going", ["n1"]]]);
  });
  test("none for someone new", () => {
    expect(heldRoles(PEOPLE, { name: "Ivo Marsh" }).size).toBe(0);
  });
});

describe("the difference", () => {
  const held = heldRoles(PEOPLE, { userId: "u-rosa" });
  test("the same roles change nothing", () => {
    expect(roleChanges(held, ["driver"])).toEqual({ link: [], unlink: [] });
  });
  test("links what is new and unlinks every row of what is gone", () => {
    const alone = heldRoles(PEOPLE.slice(0, 1), { userId: "u-rosa" });
    expect(roleChanges(alone, ["phoneSupport"])).toEqual({ link: ["phoneSupport"], unlink: ["g1", "w1"] });
  });
  test("someone new is linked in each", () => {
    expect(roleChanges(new Map(), ["going", "driver"])).toEqual({ link: ["going", "driver"], unlink: [] });
  });
});

describe("a group's own role", () => {
  const INTERPRETER = customRole("5f2d8c14-7a3b-4e69-9d01-c4b7e2a86f35");
  const COOK = customRole("5f2d8c14-7a3b-4e69-9d01-c4b7e2a86f36");
  const people: RolePeople[] = [
    ...PEOPLE,
    { role: INTERPRETER, people: [{ type: "member", userId: "u-rosa", linkIds: ["i1", "i2"] }] },
    { role: COOK, people: [{ type: "name", name: "Aunt May", linkIds: ["c1"] }] },
  ];
  const held = heldRoles(people, { userId: "u-rosa" });

  test("is held by its id, with its rows, as a built-in is", () => {
    expect([...held]).toEqual([
      ["driver", ["d1"]],
      [INTERPRETER, ["i1", "i2"]],
    ]);
    expect([...heldRoles(people, { name: "Aunt May" }).keys()]).toEqual([COOK]);
  });
  test("kept, it changes nothing", () => {
    expect(roleChanges(held, ["driver", INTERPRETER])).toEqual({ link: [], unlink: [] });
  });
  test("another is linked, and every row of the one left is unlinked", () => {
    expect(roleChanges(held, ["driver", COOK])).toEqual({ link: [COOK], unlink: ["i1", "i2"] });
  });
  test("someone new is linked in it", () => {
    expect(roleChanges(new Map(), [INTERPRETER, "going"])).toEqual({
      link: [INTERPRETER, "going"],
      unlink: [],
    });
  });
});

describe("pressing", () => {
  const offered = ["going", "driver", "phoneSupport"] as const;
  const after = (...presses: ["going" | "driver" | "phoneSupport", boolean][]) =>
    rolesPicked(
      offered,
      presses.reduce((pressed, [role, on]) => press(pressed, role, on, offered), new Map() as Pressed),
      new Map(),
    );
  test("roles go together, No role alone; unpressing one presses nothing", () => {
    expect(after(["going", true], ["driver", true], ["phoneSupport", true])).toEqual([
      "driver",
      "phoneSupport",
    ]);
    expect(after(["driver", true], ["phoneSupport", true], ["going", true])).toEqual(["going"]);
    expect(after(["going", true], ["driver", true], ["driver", false])).toEqual([]);
  });
});

describe("a role hidden in the group", () => {
  const COOK_ID = "5f2d8c14-7a3b-4e69-9d01-c4b7e2a86f36";
  const COOK = customRole(COOK_ID);
  const event = { kind: "event", details: null };
  const people = {
    groupRoles: [{ id: COOK_ID, name: "Cook" }],
    onEntry: [],
    hiddenRoles: new Set([COOK, "driver"] as const),
  };

  test("not named, stays out and isn't picked", () => {
    const offered = rolesOffered(event, people, [], new Map([["going", true]]));
    expect(offered).toEqual(["going", "phoneSupport"]);
    expect(rolesPicked(offered, new Map([["going", true]]), new Map())).toEqual(["going"]);
  });
  test("named, a built-in or the group's own, is offered in its place and picked", () => {
    const pressed = new Map([
      ["going", true],
      ["driver", true],
      [COOK, true],
    ] as const);
    const offered = rolesOffered(event, people, [], pressed);
    expect(offered).toEqual(["going", "driver", "phoneSupport", COOK]);
    expect(rolesPicked(offered, pressed, new Map())).toEqual(["going", "driver", COOK]);
    expect(roleChanges(new Map(), rolesPicked(offered, pressed, new Map())).link).toEqual([
      "going",
      "driver",
      COOK,
    ]);
  });
  test("named then unpressed, stays offered and isn't picked", () => {
    const pressed = new Map([["driver", false]] as const);
    const offered = rolesOffered(event, people, [], pressed);
    expect(offered).toEqual(["going", "driver", "phoneSupport"]);
    expect(rolesPicked(offered, pressed, new Map())).toEqual([]);
  });
});
