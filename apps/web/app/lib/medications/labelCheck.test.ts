import type { PickableProvider } from "~/lib/providers/providerPicker";

import { describe, expect, test } from "vitest";
import { checkedInput, labelRow, unlinked } from "./labelCheck";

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

describe("the printed row beside a value in hand", () => {
  const scanned = {
    name: "Lisinopril",
    nameRead: null,
    strength: "10 mg",
    form: null,
    directions: "TAKE 1 TABLET BY MOUTH ONCE DAILY",
    quantity: null,
    refillsLeft: null,
    rxNumber: null,
    lastFilledOn: null,
    type: null,
    schedule: null,
    prescriberName: "Dr. R. Placeholder",
    pharmacyName: null,
  };

  test("a label that says no type is saved as the form would start it, a prescription; a said type stands", () => {
    expect(checkedInput(scanned, []).type).toBe("prescription");
    expect(checkedInput({ ...scanned, type: "otc" }, []).type).toBe("otc");
  });

  test("each value has the row(s) it was read from, a contact's under the check's own key", () => {
    const row = labelRow({
      ...scanned,
      from: {
        strength: ["LISINOPRIL 10 MG TABLET"],
        directions: ["TAKE 1 TABLET BY MOUTH", "ONCE DAILY"],
        prescriberName: ["Prescriber: DR. R. PLACEHOLDER"],
        // A value the check doesn't hold has no row either.
        quantity: ["QTY: 30"],
      },
    });
    expect(row.source).toBe("");
    expect(row.from).toEqual({
      strength: "LISINOPRIL 10 MG TABLET",
      directions: "TAKE 1 TABLET BY MOUTH\nONCE DAILY",
      prescriber: "Prescriber: DR. R. PLACEHOLDER",
    });
  });

  test("a label whose reader said no rows has none", () => {
    expect(labelRow(scanned).from).toBeUndefined();
  });
});
