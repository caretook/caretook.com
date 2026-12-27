import type { PickableProvider } from "~/lib/providers/providerPicker";

import { describe, expect, test } from "vitest";
import { checkedInput, checkedMedication, labelRow, unlinked } from "./labelCheck";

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

  test("a label with no word on its type is saved with none, as the form would start it; a said type stands", () => {
    expect(checkedInput(scanned, []).type).toBeNull();
    expect(checkedInput({ ...scanned, type: "otc" }, []).type).toBe("otc");
  });

  test("dose times only near are asked about on the check's directions, and on the form's schedule alone", () => {
    const near = {
      schedule: { type: "interval", everyMinutes: 240, from: "due", startsAt: "2026-12-27T08:00:00.000Z" },
      near: true,
    } as const;
    const asked = (doubt?: ["directions"]) => {
      const read = {
        ...scanned,
        schedule: near.schedule,
        scheduleNear: true as const,
        ...(doubt && { doubt }),
      };
      const { values, unsure } = labelRow(read).reading;
      expect(unsure).toEqual(["directions"]);
      const form = checkedMedication(read, { values, unsure }, near);
      // Said to be right in the check, nothing is asked about in the form.
      const settled = checkedMedication(read, { values, unsure: [] }, near);
      expect([settled.scheduleNear, settled.doubt]).toEqual([undefined, undefined]);
      return [form.scheduleNear, form.doubt];
    };
    expect(asked()).toEqual([true, undefined]);
    expect(asked(["directions"])).toEqual([true, ["directions"]]);
  });

  test("the checked label's type is what the label said, else a guess from the values as the check leaves them", () => {
    const checked = (values: Record<string, string>, type: "otc" | null = null) =>
      checkedMedication({ ...scanned, type }, { values, unsure: [] }, null).type;
    // A name sold both ways, and nothing else: none.
    expect(checked({ name: "Aspirin" })).toBeNull();
    // A prescription's number typed in the check.
    expect(checked({ name: "Aspirin", rxNumber: "6104427" })).toBe("prescription");
    expect(
      checked({ name: "Aspirin", prescriber: "Dr. R. Placeholder", pharmacy: "Maple Example Pharmacy" }),
    ).toBe("prescription");
    // What the label itself said stands over a guess.
    expect(checked({ name: "Aspirin", rxNumber: "6104427" }, "otc")).toBe("otc");
  });

  test("a type guessed from a misread name or number is guessed again once it is corrected (B-4023)", () => {
    const checked = (read: { name: string }, values: Record<string, string>) =>
      checkedMedication({ ...scanned, ...read, type: "prescription" }, { values, unsure: [] }, null).type;
    expect(checked({ name: "Metformin" }, { name: "Metformin" })).toBe("prescription");
    expect(checked({ name: "Metformin" }, { name: "Melatonin" })).toBe("supplement");
    const numbered = { ...scanned, name: "Aspirin", rxNumber: "6104427", type: "prescription" as const };
    expect(checkedMedication(numbered, { values: { name: "Aspirin" }, unsure: [] }, null).type).toBeNull();
    // "Rx only" beside the number: the words said it too.
    const said = { ...numbered, typeSaid: true as const };
    expect(checkedMedication(said, { values: { name: "Melatonin" }, unsure: [] }, null).type).toBe(
      "prescription",
    );
    // Said by words in a view gone since: nothing in the values accounts for it, so it stands.
    expect(checked({ name: "Aspirin" }, { name: "Melatonin" })).toBe("prescription");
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
