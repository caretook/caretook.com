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
