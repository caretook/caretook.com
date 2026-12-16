import { readNewItem } from "@caretook/data/schema";
import { ENGLISH } from "@caretook/data/i18n";
import { describe, expect, it } from "vitest";
import { contactsSheet, type ContactsProviderInput } from "../../routes/app/groups/booklet/contactsSheet";
import { placeSuggestions } from "../appointments/entryPlace";
import { fitsCondition } from "./providerPicker";

// Where a lab counts like a business (a place, a number to call, Jot's new
// provider) and where it doesn't (a condition's providers).

describe("labs", () => {
  it("are offered as a place, unless removed", () => {
    const groupProviders = [
      { id: "lab", type: "lab" as const, name: "Example Lab", address: "1 Sample Way" },
      {
        id: "gone",
        type: "lab" as const,
        name: "Former Lab",
        address: "2 Sample Way",
        deletedAt: "2026-01-01",
      },
    ];
    expect(placeSuggestions({ linked: [], groupProviders }).map((s) => s.name)).toEqual(["Example Lab"]);
  });

  it("can't diagnose or manage a condition", () => {
    expect(fitsCondition("lab")).toBe(false);
    for (const type of ["clinician", "practice", "other"]) expect(fitsCondition(type)).toBe(true);
  });

  it("are listed among the providers to call, after practices, while current", () => {
    const provider = (
      id: string,
      type: ContactsProviderInput["type"],
      status: ContactsProviderInput["status"] = "current",
    ): ContactsProviderInput => ({
      id,
      type,
      status,
      name: id,
      phones: [{ label: "", number: "555-0100" }],
    });
    const sections = contactsSheet(
      {
        members: [],
        outsideContacts: [],
        providers: [provider("lab", "lab"), provider("old", "lab", "past"), provider("prac", "practice")],
      },
      ENGLISH,
    );
    const listed = sections.find((s) => s.id === "providers");
    expect(listed?.providers.map((p) => [p.id, p.phones[0]?.number])).toEqual([
      ["prac", "555-0100"],
      ["lab", "555-0100"],
    ]);
  });

  it("are what Jot reads a lab's name as, between a pharmacy and a practice", () => {
    const typeOf = (line: string) => {
      const draft = readNewItem(line, [])?.draft;
      return draft?.kind === "provider" ? draft.type : null;
    };
    expect(typeOf("add provider Example Lab 555-0100")).toBe("lab");
    expect(typeOf("add provider Example Medical Lab")).toBe("lab");
    expect(typeOf("add provider Example Clinic")).toBe("practice");
    expect(typeOf("add provider Example Pharmacy")).toBe("pharmacy");
  });
});
