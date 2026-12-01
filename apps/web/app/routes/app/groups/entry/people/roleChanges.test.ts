import type { EntryPeople } from "@caretook/data/domain";

import { describe, expect, test } from "vitest";
import { heldRoles, roleChanges } from "./roleChanges";

const PEOPLE: EntryPeople[] = [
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
