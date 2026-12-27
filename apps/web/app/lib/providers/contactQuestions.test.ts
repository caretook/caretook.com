import type { ContactField, ScanRow } from "@caretook/data/domain";

import { contactsTarget } from "@caretook/data/domain";
import { describe, expect, it } from "vitest";
import { reviewRows } from "../scan/reviewRows";
import { contactQuestions } from "./contactQuestions";
import { fitContacts, sameContact } from "./scannedContacts";

// What a scanned contact asks of its values in doubt. Every name, number and address is made up.

const words = {
  ask: (key: string) => `${key}?`,
  label: (key: string) => key,
  job: { ask: (title: string) => `no name, add as ${title}?`, yes: "yes" },
  kinds: [
    { value: "clinician" as const, label: "Clinician" },
    { value: "practice" as const, label: "Practice" },
  ],
  leaveOut: "may go",
};
const rules = { name: "name" as const, isHere: () => false as const, same: sameContact };
const checked = (found: readonly ScanRow<ContactField>[]) =>
  reviewRows(fitContacts(found), rules).map((row) => ({ row, asks: contactQuestions(row, words) }));
const made = (values: Partial<Record<ContactField, string>>, unsure: ContactField[], source: string) =>
  checked([{ reading: { values, unsure }, source }])[0]!;

describe("a scanned contact's questions", () => {
  it("asks which of a card's two emails, over both their lines, and opens unticked", () => {
    const card = [
      "Mira Lark, MD",
      "Cardiology",
      "Phone: 555-555-0100",
      "mlark@mapleheart.example",
      "tash@mapleheart.example",
    ];
    const [one] = checked(
      contactsTarget().readRows({
        lines: card.map((text) => ({ text })),
        barcodes: [],
      }),
    );
    expect(one?.row.ticked).toBe(false);
    expect(one?.asks).toMatchObject([
      {
        key: "email",
        answers: [{ value: "mlark@mapleheart.example" }, { value: "tash@mapleheart.example" }],
        printed: "mlark@mapleheart.example\ntash@mapleheart.example",
        none: "may go",
      },
    ]);
  });

  it("asks a job title given for a person's name, never a person's or a place's own", () => {
    const titled = made({ name: "Medical Director", kind: "person" }, [], "Medical Director\n555-555-0100");
    expect(titled.row.ticked).toBe(false);
    expect(titled.asks).toMatchObject([
      {
        key: "name",
        ask: "no name, add as Medical Director?",
        answers: [{ value: "Medical Director", label: "yes" }],
        printed: "Medical Director",
      },
    ]);
    expect(titled.asks[0]?.none).toBeUndefined();
    expect(made({ name: "Mira Lark, MD", kind: "clinician" }, [], "Mira Lark, MD").asks).toEqual([]);
    expect(
      made({ name: "Maple Family Dentistry", kind: "practice" }, [], "Maple Family Dentistry").asks,
    ).toEqual([]);
  });

  it("gives another number without the label printed beside the first", () => {
    const { asks } = made(
      { name: "Dr. Lark", phone: "555-555-0100", phoneLabel: "Office" },
      ["phone"],
      "Dr. Lark\nOffice 555-555-0100\nCell 555-555-0123",
    );
    expect(asks[0]?.answers).toEqual([
      { value: "555-555-0100" },
      { value: "555-555-0123", values: { phone: "555-555-0123", phoneLabel: "" } },
    ]);
  });

  it("offers the entry's other numbers for one in doubt, not its second phone nor a fax", () => {
    const source = "Dr. Lark\nOffice 555-555-0100\nCell (555) 555-0123\nDesk 555.555.0144\nFax 555-555-0199";
    const { asks } = made(
      { name: "Dr. Lark", phone: "555-555-0100", phone2: "555-555-0123" },
      ["phone"],
      source,
    );
    expect(asks[0]?.answers).toEqual([{ value: "555-555-0100" }, { value: "555.555.0144" }]);
    expect(asks[0]?.printed).toBe("Office 555-555-0100\nDesk 555.555.0144");
  });

  it("opens the box for an email no save would take, and for a value not read", () => {
    const { asks } = made(
      { name: "Dr. Lark", email: "mira..lark@riverbend.example" },
      ["address"],
      "Dr. Lark",
    );
    expect(asks.map(({ key, answers, typed }) => [key, answers, typed])).toEqual([
      ["email", [], true],
      ["address", [], true],
    ]);
  });

  it("shows another email no save would take in its line, and never offers it", () => {
    const { asks } = made(
      { name: "Dr. Lark", email: "mira@riverbend.example" },
      [],
      "Dr. Lark\nmira@riverbend.example\nmira..lark@riverbend.example",
    );
    expect(asks).toMatchObject([
      {
        key: "email",
        answers: [{ value: "mira@riverbend.example" }],
        printed: "mira@riverbend.example\nmira..lark@riverbend.example",
      },
    ]);
  });

  it("asks a kind by the kinds alone, the one read first", () => {
    const { asks } = made({ name: "Maple Clinic", kind: "practice" }, ["kind"], "Maple Clinic");
    expect(asks[0]).toMatchObject({ only: true, answers: [{ value: "practice" }, { value: "clinician" }] });
  });
});
