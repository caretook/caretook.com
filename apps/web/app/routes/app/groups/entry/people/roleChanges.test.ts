import type { RolePeople } from "./peopleList";

import { customRole } from "@caretook/data/domain";
import { describe, expect, test } from "vitest";
import { heldRoles, roleChanges } from "./roleChanges";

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
    expect([...heldRoles(PEOPLE, { userId: "U-ROSA" })]).toEqual([
      ["going", ["g1", "w1"]],
      ["driver", ["d1"]],
    ]);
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
    expect(roleChanges(held, ["going", "driver"])).toEqual({ link: [], unlink: [] });
  });
  test("links what is new and unlinks every row of what is gone", () => {
    expect(roleChanges(held, ["driver", "phoneSupport"])).toEqual({
      link: ["phoneSupport"],
      unlink: ["g1", "w1"],
    });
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
      ["going", ["g1", "w1"]],
      ["driver", ["d1"]],
      [INTERPRETER, ["i1", "i2"]],
    ]);
    expect([...heldRoles(people, { name: "Aunt May" }).keys()]).toEqual(["going", COOK]);
  });
  test("kept, it changes nothing", () => {
    expect(roleChanges(held, ["going", "driver", INTERPRETER])).toEqual({ link: [], unlink: [] });
  });
  test("another is linked, and every row of the one left is unlinked", () => {
    expect(roleChanges(held, ["going", "driver", COOK])).toEqual({ link: [COOK], unlink: ["i1", "i2"] });
  });
  test("someone new is linked in it", () => {
    expect(roleChanges(new Map(), [INTERPRETER, "going"])).toEqual({
      link: [INTERPRETER, "going"],
      unlink: [],
    });
  });
});
