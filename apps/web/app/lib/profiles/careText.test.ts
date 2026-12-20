import type { EmergencyMemberRow } from "./emergencyList";

import { ENGLISH, wordsOf } from "@caretook/data/i18n";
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
import { memberContactLines } from "./memberContact";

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
  it("names the members with no phone: none, one, two and many", () => {
    expect(both((w) => withoutPhoneText([], w))).toEqual([null, null]);
    expect(both((w) => withoutPhoneText(["Cy"], w))).toEqual([
      "Cy has no phone number in this group, so they can't be added.",
      "Cy no tiene número de teléfono en este grupo, así que no se le puede agregar.",
    ]);
    expect(both((w) => withoutPhoneText(["Cy", "Di"], w))).toEqual([
      "Cy and Di have no phone number in this group, so they can't be added.",
      "Cy y Di no tienen número de teléfono en este grupo, así que no se les puede agregar.",
    ]);
    expect(both((w) => withoutPhoneText(["Cy", "Di", "Ed", "Flo"], w))).toEqual([
      "Cy, Di, Ed and Flo have no phone number in this group, so they can't be added.",
      "Cy, Di, Ed y Flo no tienen número de teléfono en este grupo, así que no se les puede agregar.",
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
      `${name} no longer has a phone number in this group, so they're no longer on the list.`;
    const spanish = (name: string) =>
      `${name} ya no tiene un número de teléfono en este grupo, así que ya no está en la lista.`;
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
  it("names the email and map links", () => {
    const share = { phones: null, email: "sam@example.com", address: "1 Elm St" };
    expect(both((w) => memberContactLines("Sam", share, w).map((l) => l.action.label))).toEqual([
      ["Email Sam", "Open Sam's address in maps"],
      ["Enviar un correo a Sam", "Abrir la dirección de Sam en mapas"],
    ]);
  });
});
