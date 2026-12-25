import { expect, test } from "vitest";
import { dictationHints } from "./dictationHints";

const named = (...names: string[]) => names.map((name) => ({ name }));

test("medicines come before providers, no name twice, a long name cut to two words", () => {
  expect(
    dictationHints(
      named("Metformin", " Lisinopril ", "metformin", "Latanoprost eye drops solution"),
      named("Riverside Dialysis Center East", "Lisinopril", "Nina Patel", ""),
    ),
  ).toEqual(["Metformin", "Lisinopril", "Latanoprost eye", "Riverside Dialysis", "Nina Patel"]);
});

test("past a hundred, providers go first", () => {
  const medicines = named(...Array.from({ length: 98 }, (_, i) => `Medicine${i}`));
  const hints = dictationHints(medicines, named("Nina Patel", "Jo Okafor", "Sam Rivera"));
  expect(hints).toHaveLength(100);
  expect(hints.slice(98)).toEqual(["Nina Patel", "Jo Okafor"]);
});
