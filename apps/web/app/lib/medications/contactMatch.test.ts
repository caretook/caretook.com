import type { PickableProvider } from "../providers/providerPicker";
import type { ProviderRole } from "./medicationProviders";

import { expect, test } from "vitest";
import { contactMatch } from "./contactMatch";

const all = (role: ProviderRole, names: readonly string[]) =>
  names.map(
    (name, i) =>
      ({
        id: String(i),
        name,
        type: role === "pharmacy" ? "pharmacy" : "clinician",
        deletedAt: null,
      }) as PickableProvider,
  );
/** The place of the one contact matched, those of several, or null. */
const match = (read: string, names: readonly string[], role: ProviderRole = "prescriber") => {
  const is = contactMatch(read, role, all(role, names));
  return is && ("one" in is ? is.one.id : is.several.map(({ id }) => id));
};

test.each([
  ["Dr J Smith", ["Jane Smith"], "0"],
  ["Jane Smith", ["John Smith"], null],
  ["Andrea Smith", ["Andrew Smith"], null],
  ["J Smith", ["Jane Smith", "John Smith"], ["0", "1"]],
  ["Jane Smith", ["John Smith", "Jane Smith"], "1"],
  // One entered twice: as read, else the fullest, else the first.
  ["John Smith", ["John Smith", "John Smith"], "0"],
  ["John Smith", ["J Smith", "John Smith"], "1"],
  ["Dr Smith", ["J Smith", "John Smith"], "1"],
  // An initial that agrees with two who are not each other makes no one of them.
  ["J Smith", ["J Smith", "Jane Smith", "John Smith"], ["0", "1", "2"]],
] as const)("%s among %j", (read, names, is) => {
  expect(match(read, names)).toEqual(is);
});

test.each([
  ["CVS", ["CVS Pharmacy", "Maple Example"], "0"],
  ["CVS", ["CVS Main", "CVS Elm"], ["0", "1"]],
  ["CVS", ["Maple Example"], null],
] as const)("the shop %s among %j", (read, names, is) => {
  expect(match(read, names, "pharmacy")).toEqual(is);
});

test("a contact that was removed, or can't have the role, is no match", () => {
  const [doctor] = all("prescriber", ["Jane Smith"]);
  expect(contactMatch("Jane Smith", "pharmacy", [doctor!])).toBeNull();
  expect(contactMatch("Jane Smith", "prescriber", [{ ...doctor!, deletedAt: "2026-01-01" }])).toBeNull();
  expect(contactMatch(null, "prescriber", [doctor!])).toBeNull();
});
