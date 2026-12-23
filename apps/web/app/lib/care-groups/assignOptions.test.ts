import type { AssignPerson } from "./assignOptions";

import { describe, expect, it } from "vitest";
import { assignSections, mayAdd } from "./assignOptions";
import { firstNameOf } from "./personName";

// The assign box's choices. Everyone here is made up.

const ME = "u-me";
const members = [
  { userId: "u-sam", name: "Sam Okafor", role: "caretaker" },
  { userId: ME, name: "Zoe Hart", role: "owner" },
  { userId: "u-ann", name: "Ann Alvarez", role: "viewer" },
];
const person = (id: string, name: string, v: Partial<AssignPerson> = {}): AssignPerson => ({
  id,
  name,
  type: "person",
  specialty: null,
  phones: [],
  helpedAt: null,
  ...v,
});
const HELPED = "2026-11-20T10:00:00.000Z";
const PEOPLE = [
  person("bob", "Bob Kowalski", { type: "neighbor", helpedAt: HELPED }),
  person("carla", "Carla Nguyen", { type: "aide", specialty: "Home health aide", helpedAt: HELPED }),
  person("alexandra", "Alexandra Reyes"),
];
const shown = (typed: string, more: Partial<Parameters<typeof assignSections>[0]> = {}) =>
  Object.fromEntries(
    assignSections({ members, people: PEOPLE, meId: ME, ...more }, typed)
      .filter((s) => s.options.length)
      .map((s) => [s.id, s.options.map((o) => o.id)]),
  );
const lineOf = (id: string, people: AssignPerson[]) =>
  assignSections({ members, people, meId: ME }, "")
    .flatMap((s) => s.options)
    .find((o) => o.id === id)?.description;

describe("assignSections", () => {
  it("lists members, me first, then who helped before in the order given; the rest only once typed", () => {
    expect(shown("")).toEqual({ members: [ME, "u-ann", "u-sam"], helped: ["bob", "carla"] });
    expect(shown("al")).toEqual({ members: ["u-ann"], others: ["alexandra"] });
  });

  it("offers one kind alone: members, or every saved person before anything is typed", () => {
    expect(shown("", { only: "members" })).toEqual({ members: [ME, "u-ann", "u-sam"] });
    expect(shown("", { only: "people" })).toEqual({ helped: ["bob", "carla"], others: ["alexandra"] });
  });

  it("lists a past person after every current one, though they helped before, and says they're past", () => {
    const hal = person("hal", "Hal Stone", { helpedAt: HELPED });
    const people = [...PEOPLE, { ...hal, past: true }];
    expect(shown("", { only: "people", people })).toEqual({
      helped: ["bob", "carla"],
      others: ["alexandra", "hal"],
    });
    const past = assignSections({ members, people, meId: ME, only: "people" }, "")
      .flatMap((s) => s.options)
      .find((o) => o.id === "hal");
    expect(past?.description).not.toBe(lineOf("hal", [hal]));
  });

  it("leaves out who is in it already", () => {
    expect(shown("", { without: ["u-sam", "bob"] })).toEqual({ members: [ME, "u-ann"], helped: ["carla"] });
  });

  it("says what a saved person is and that they're not in the group", () => {
    expect(lineOf("bob", PEOPLE)).toContain("Neighbor");
    expect(lineOf("carla", PEOPLE)).toContain("Home health aide");
    const plain = lineOf("dee", [person("dee", "Dee", { helpedAt: HELPED })]);
    expect(plain).not.toContain("·");
  });

  it("tells two of one name apart by their number, whatever the case", () => {
    const phones = [{ label: "Mobile", number: "(555) 010-6000" }];
    const two = [
      person("a", "Alex Kim", { phones, helpedAt: HELPED }),
      person("b", "alex kim", { helpedAt: HELPED }),
    ];
    expect(lineOf("a", two)).toContain("(555) 010-6000");
    expect(lineOf("a", two.slice(0, 1))).not.toContain("(555) 010-6000");
  });
});

describe("mayAdd", () => {
  it("offers any typed name, a member's or a saved person's too", () => {
    expect(mayAdd("Alex")).toBe(true);
    expect(mayAdd("Bob Kowalski")).toBe(true);
    expect(mayAdd("   ")).toBe(false);
    expect(mayAdd("x".repeat(201))).toBe(false);
  });
});

describe("firstNameOf", () => {
  it.each([
    ["Bob Kowalski", "Bob"],
    ["  Dee ", "Dee"],
    ["Dr. Mira Lark", "Dr. Mira Lark"],
    ["Aunt May", "Aunt May"],
  ])("%s: %s", (name, first) => {
    expect(firstNameOf(name)).toBe(first);
  });
});
