import type { PickableProvider } from "~/lib/providers/providerPicker";

import { describe, expect, test } from "vitest";
import { unlinked } from "./labelCheck";

const contact = (id: string, name: string, type: PickableProvider["type"]) =>
  ({ id, name, type, deletedAt: null }) as PickableProvider;

describe("the contacts a label's check can't link", () => {
  const values = { prescriber: "Dr. Ines Sample", pharmacy: "Maple Example Pharmacy" };
  const pharmacy = contact("p1", "Maple Example Pharmacy", "pharmacy");

  test("a name two contacts share is left to the full form, never one of them by chance", () => {
    expect(unlinked(values, [pharmacy, contact("p2", "Maple Example Pharmacy", "pharmacy")])).toEqual([
      "prescriber",
      "pharmacy",
    ]);
  });

  test("one contact of the name is linked", () => {
    expect(unlinked(values, [pharmacy])).toEqual(["prescriber"]);
  });
});
