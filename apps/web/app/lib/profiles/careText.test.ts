import type { SharedField } from "@caretook/data/schema";
import type { EmergencyMemberRow } from "./emergencyList";

import { careText, ENGLISH, wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import {
  addableMembers,
  draftName,
  droppedNotes,
  emergencyBadges,
  emergencyEntries,
  initialDraft,
  membersWithoutPhone,
  movedText,
  withoutPhoneText,
} from "./emergencyList";
import { memberContactLines, sharedSummary, sharingOptions } from "./memberContact";

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");

/** English (the same with and without words) and Spanish. */
const both = <T>(write: (words?: typeof ENGLISH) => T): [T, T] => {
  expect(write(ENGLISH)).toEqual(write());
  return [write(), write(SPANISH)];
};

const member = (over: Partial<EmergencyMemberRow> = {}): EmergencyMemberRow => ({
  user_id: "a",
  name: null,
  relationship: null,
  emergency_rank: null,
  is_primary_contact: 0,
  emergency_dropped_at: null,
  share_phones: JSON.stringify([{ label: "", number: "555 010 1234" }]),
  ...over,
});

describe("the emergency list, in English and Spanish", () => {
  it("names the members who share no phone: none, one, two and many", () => {
    expect(both((w) => withoutPhoneText([], w))).toEqual([null, null]);
    expect(both((w) => withoutPhoneText(["Cy"], w))).toEqual([
      "Cy doesn't share a phone number with the group, so they can't be added.",
      "Cy no comparte un número de teléfono con el grupo, así que no se le puede agregar.",
    ]);
    expect(both((w) => withoutPhoneText(["Cy", "Di"], w))).toEqual([
      "Cy and Di don't share a phone number with the group, so they can't be added.",
      "Cy y Di no comparten un número de teléfono con el grupo, así que no se les puede agregar.",
    ]);
    expect(both((w) => withoutPhoneText(["Cy", "Di", "Ed", "Flo"], w))).toEqual([
      "Cy, Di, Ed and Flo don't share a phone number with the group, so they can't be added.",
      "Cy, Di, Ed y Flo no comparten un número de teléfono con el grupo, así que no se les puede agregar.",
    ]);
  });

  it("notes each member who fell off: none, one, two and many", () => {
    const dropped = (names: (string | null)[]) =>
      both((w) =>
        droppedNotes(
          names.map((name) => member({ name, emergency_dropped_at: "2026-11-19T10:00:00Z" })),
          w,
        ),
      );
    const english = (name: string) =>
      `${name} stopped sharing a phone number with the group, so they're no longer on the list.`;
    const spanish = (name: string) =>
      `${name} dejó de compartir un número de teléfono con el grupo, así que ya no está en la lista.`;
    expect(dropped([])).toEqual([[], []]);
    for (const names of [["Sam O'Example & Co"], ["Sam", "Lee"], ["Sam", "Lee", "Ana", "Di"]])
      expect(dropped(names)).toEqual([names.map(english), names.map(spanish)]);
    expect(dropped([" "])).toEqual([[english("Member")], [spanish("Miembro")]]);
  });

  it("badges no one, one way or both", () => {
    const badges = (rank: number | null, primary: number) =>
      both((w) => emergencyBadges({ emergency_rank: rank, is_primary_contact: primary }, w));
    expect(badges(null, 0)).toEqual([[], []]);
    expect(badges(2, 0)).toEqual([["Emergency contact"], ["Contacto de emergencia"]]);
    expect(badges(1, 1)).toEqual([
      ["Primary contact", "Emergency contact"],
      ["Contacto principal", "Contacto de emergencia"],
    ]);
  });

  it("names a member or contact without a name", () => {
    const listed = [member({ emergency_rank: 1 })];
    const named = ["Member", "Miembro"];
    expect(both((w) => emergencyEntries(listed, [], w)[0]?.name)).toEqual(named);
    expect(both((w) => draftName(initialDraft(listed, [], w).entries[0]!, w))).toEqual(named);
    expect(both((w) => addableMembers([member()], { entries: [], primaryUserId: null }, w)[0]?.name)).toEqual(
      named,
    );
    expect(both((w) => membersWithoutPhone([member({ share_phones: null })], w)[0])).toEqual(named);
    const contact = { id: "r", name: " ", relationship: "", phone: "" };
    expect(both((w) => draftName({ kind: "outside", key: "outside:r", contact }, w))).toEqual([
      "New contact",
      "Contacto nuevo",
    ]);
  });

  it("says where a row moved", () => {
    expect(both((w) => movedText("Rosa", 2, 3, w))).toEqual([
      "Rosa moved to 2 of 3.",
      "Rosa pasó al lugar 2 de 3.",
    ]);
  });
});

describe("a member's contacts, in English and Spanish", () => {
  it("sums up what you share: none, one, two and many", () => {
    const summary = (...fields: SharedField[]) => both((w) => sharedSummary(fields, w));
    expect(summary()).toEqual(["You share nothing with this group.", "No compartes nada con este grupo."]);
    expect(summary("phones")).toEqual([
      "You share your phone numbers with this group.",
      "Compartes tus números de teléfono con este grupo.",
    ]);
    expect(summary("phones", "address")).toEqual([
      "You share your phone numbers and address with this group.",
      "Compartes tus números de teléfono y tu dirección con este grupo.",
    ]);
    expect(summary("phones", "email", "address")).toEqual([
      "You share your phone numbers, contact email and address with this group.",
      "Compartes tus números de teléfono, tu correo de contacto y tu dirección con este grupo.",
    ]);
  });

  it("names the email and map links", () => {
    const share = { phones: null, email: "sam@example.com", address: "1 Elm St" };
    expect(both((w) => memberContactLines("Sam", share, w).map((l) => l.action.label))).toEqual([
      ["Email Sam", "Open Sam's address in maps"],
      ["Enviar un correo a Sam", "Abrir la dirección de Sam en mapas"],
    ]);
  });

  it("labels the choices, and keeps the help in English until a screen asks", () => {
    const contact = {
      phones: [{ label: "", number: "555 010 1234" }],
      contactEmail: "sam@example.com",
      address: "1 Elm St",
    };
    expect(both((w) => sharingOptions(contact, [], w).map((o) => o.label))).toEqual([
      ["Phone numbers", "Contact email", "Address"],
      ["Números de teléfono", "Correo de contacto", "Dirección"],
    ]);
    expect(careText.text.sharing.help).toBe(
      "Only what you tick is shown to this group. Your sign-in email is never shown.",
    );
    expect(careText.text.sharing.noContactYet).toBe("You haven't added any contact details yet.");
  });
});
