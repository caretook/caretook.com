import { expect, it } from "vitest";
import { sheetPeople } from "./sheetPeople";

const member = (name: string | null, role = "caretaker") => ({
  user_id: `id-${name}`,
  role,
  name,
  image: null,
});

it("gives the squares to three members who can add entries, by name", () => {
  const people = sheetPeople([
    member("Rosa Vale", "owner"),
    member("Ben Ortiz"),
    member("Ana Lark", "easy_helper"),
    member("Aaron Reed", "viewer"),
    member("Tom Birch", "admin"),
    member(null),
  ]);
  expect(people.map((one) => one.name)).toEqual(["Ana Lark", "Ben Ortiz", "Rosa Vale"]);
});

it("numbers two with the same initials, and them alone", () => {
  const people = sheetPeople([member("Ana Lark"), member("Ben Ortiz"), member("Amy Lowe")]);
  expect(people.map((one) => one.initials)).toEqual(["AL1", "AL2", "BO"]);
});

it("gives initials that read as AM or PM a letter more, or all a number where two would still be alike", () => {
  const initialsOf = (...names: string[]) =>
    sheetPeople(names.map((name) => member(name))).map((one) => one.initials);
  expect(initialsOf("Alex Moreno", "Ava Mills", "Pia M")).toEqual(["AMo", "AMi", "PiM"]);
  expect(initialsOf("Alex Moreno", "Amy Moss")).toEqual(["AM1", "AM2"]);
  // A number and a small letter side by side are too easily mixed up: all of them get one.
  expect(initialsOf("Alex Moreno", "Amy Moss", "Ava Mills")).toEqual(["AM1", "AM2", "AM3"]);
  expect(initialsOf("A M", "Ben Ortiz")).toEqual(["AM1", "BO"]);
});
