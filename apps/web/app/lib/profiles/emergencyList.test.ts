import type { EmergencyMemberRow } from "./emergencyList";
import type { EmergencyContact } from "./emergencyMatches";

import { wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import {
  atDraftRows,
  contactDraft,
  contactRelationship,
  draftToSave,
  droppedNotes,
  emergencyBadges,
  emergencyEntries,
  emergencyPhoneLines,
  initialDraft,
  memberDraft,
  moveEntry,
  movedText,
  newDraft,
  parseEmergencySave,
} from "./emergencyList";
import { emergencyMatches, storedEmergencyList } from "./emergencyMatches";

const PHONE = JSON.stringify([{ label: "Mobile", number: "(555) 010-1234" }]);

const member = (over: Partial<EmergencyMemberRow> & { user_id: string }): EmergencyMemberRow => ({
  name: over.user_id.toUpperCase(),
  relationship: null,
  emergency_rank: null,
  is_primary_contact: 0,
  emergency_dropped_at: null,
  share_phones: PHONE,
  contacts: null,
  ...over,
});

const rosa: EmergencyContact = {
  id: "r",
  name: "Rosa Example",
  type: "neighbor",
  specialty: "Across the street",
  phones: [{ label: "", number: "555 010 4410" }],
  emergencyRank: 2,
  memberUserId: null,
};

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");

describe("emergencyEntries", () => {
  it("orders members and saved people by rank, and leaves out anyone unranked or without a phone", () => {
    const members = [
      member({ user_id: "b", emergency_rank: 4 }),
      member({ user_id: "a", emergency_rank: 1, is_primary_contact: 1 }),
      member({ user_id: "c" }),
    ];
    const entries = emergencyEntries(members, [rosa, { ...rosa, id: "x", emergencyRank: 3, phones: [] }]);
    expect(entries.map((e) => e.key)).toEqual(["member:a", "contact:r", "member:b"]);
    expect(entries.map((e) => e.isPrimary)).toEqual([true, false, false]);
    expect(entries[1]).toMatchObject({ name: "Rosa Example", relationship: "Across the street" });
  });

  it("lists a person linked to a member once, as the member, and one linked to someone who left as themselves", () => {
    const linked = { ...rosa, memberUserId: "a" };
    expect(
      emergencyEntries([member({ user_id: "a", emergency_rank: 4 })], [linked]).map((e) => e.key),
    ).toEqual(["member:a"]);
    expect(emergencyEntries([member({ user_id: "b" })], [linked]).map((e) => e.key)).toEqual(["contact:r"]);
  });

  it("says how a person is related: as written, else what their kind says", () => {
    expect(contactRelationship(rosa)).toBe("Across the street");
    expect(contactRelationship({ type: "neighbor", specialty: " " })).toBe("Neighbor");
    expect(contactRelationship({ type: "person", specialty: null })).toBeNull();
  });

  it("gives each number a call and text link named for the contact", () => {
    const [entry] = emergencyEntries([], [rosa]);
    const [line] = emergencyPhoneLines(entry!);
    expect(line?.action?.label).toMatch(/^Call Rosa Example/);
    expect(line?.sms?.href).toMatch(/^sms:/);
  });
});

/** A member's linked people, one of them on the list. */
const LISTED = JSON.stringify([{ id: "r", name: "Rosa", type: "neighbor", emergencyRank: 2 }]);

describe("notes and badges", () => {
  it("tells managers who fell off the list, until they're back on it", () => {
    const dropped = member({ user_id: "a", name: "Sam", emergency_dropped_at: "2026-11-19T10:00:00Z" });
    expect(droppedNotes([dropped])).toEqual([
      "Sam no longer has a phone number in this group, so they're no longer on the list.",
    ]);
    expect(droppedNotes([{ ...dropped, emergency_rank: 1 }])).toEqual([]);
    expect(droppedNotes([{ ...dropped, contacts: LISTED }])).toEqual([]);
    expect(droppedNotes([member({ user_id: "b" })])).toEqual([]);
  });

  it("badges the primary contact and everyone on the list, by a person linked to them too", () => {
    const badges = (
      emergency_rank: number | null,
      is_primary_contact: number,
      contacts: string | null = null,
    ) => emergencyBadges({ emergency_rank, is_primary_contact, contacts });
    expect(badges(1, 1)).toEqual(["Primary contact", "Emergency contact"]);
    expect(badges(2, 0)).toEqual(["Emergency contact"]);
    expect(badges(null, 0, LISTED)).toEqual(["Emergency contact"]);
    expect(badges(null, 0)).toEqual([]);
  });
});

describe("the sheet's draft", () => {
  const members = [
    member({ user_id: "a", name: "Ann", emergency_rank: 1, is_primary_contact: 1 }),
    member({ user_id: "b", name: "Ben" }),
    member({ user_id: "c", name: "Cy", share_phones: null }),
  ];
  const none = { entries: [], primaryUserId: null };

  it("starts from the stored list", () => {
    const draft = initialDraft(members, [rosa]);
    expect(draft.entries.map((e) => e.key)).toEqual(["member:a", "contact:r"]);
    expect(draft.primaryUserId).toBe("a");
  });

  it("moves a row up or down, and not past either end", () => {
    expect(moveEntry(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"]);
    expect(moveEntry(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveEntry(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(moveEntry(["a", "b"], 1, 1)).toEqual(["a", "b"]);
    expect(movedText("Rosa", 2, 3)).toBe("Rosa moved to 2 of 3.");
  });

  it("saves members, saved people (with the phone they lacked) and new ones, in order", () => {
    const entries = [
      memberDraft({ userId: "b", name: "Ben", phones: [] }),
      contactDraft(rosa),
      { ...contactDraft({ ...rosa, id: "x", phones: [] }), phone: "555 010 0001" },
      { ...newDraft("n", "Noor"), phone: "555 010 0002", relationship: "Cousin" },
    ] as ReturnType<typeof initialDraft>["entries"];
    const save = draftToSave({ entries, primaryUserId: null }, none);
    expect(save).toEqual({
      people: [
        { kind: "member", userId: "b" },
        { kind: "contact", contactId: "r" },
        { kind: "contact", contactId: "x", phone: "555 010 0001" },
        { kind: "new", id: "n", name: "Noor", relationship: "Cousin", phone: "555 010 0002" },
      ],
    });
    expect(parseEmergencySave(JSON.stringify(save))).toEqual(save);
    expect(parseEmergencySave("nope")).toBeNull();
    expect(parseEmergencySave("{}")).toBeNull();
  });

  it("leaves a primary contact nobody changed out of the save, and clears one taken off the list", () => {
    const start = initialDraft(members, [rosa]);
    expect(draftToSave(start, start)).not.toHaveProperty("primaryUserId");
    expect(draftToSave({ ...start, primaryUserId: null }, start).primaryUserId).toBeNull();
    const without = { entries: start.entries.slice(1), primaryUserId: "b" };
    expect(draftToSave(without, start).primaryUserId).toBeNull();
    const withBen = {
      ...start,
      entries: [...start.entries, memberDraft({ userId: "b", name: "Ben", phones: [] })],
    };
    expect(draftToSave({ ...withBen, primaryUserId: "b" }, start).primaryUserId).toBe("b");
  });

  it("puts a refused person's issue at their own row's field, wherever they are by now", () => {
    const people = [
      { kind: "member" as const, userId: "a" },
      { kind: "new" as const, id: "n", name: "Noor", phone: "" },
    ];
    const at = (path: string) => atDraftRows(people, [{ path, message: "No" }])[0]?.path;
    expect(at("people.1.phone")).toBe("contact:n.phone");
    expect(at("people.1.relationship")).toBe("contact:n.relationship");
    expect(at("0")).toBe("member:a.phone");
    expect(at("primaryUserId")).toBe("primaryUserId");
  });

  it("knows when the device has caught up with a save", () => {
    const device = storedEmergencyList(members, [rosa]);
    expect(emergencyMatches(device, { ...device })).toBe(true);
    expect(emergencyMatches(device, { ...device, primaryUserId: null })).toBe(false);
    expect(emergencyMatches(device, { ...device, contacts: [...device.contacts].reverse() })).toBe(false);
  });
});

// The dropped note, the badges and the moves are in careText.test.ts.
describe("in both languages", () => {
  it("names each call and text link, and translates the form's phone labels only", () => {
    const phones = JSON.stringify([
      { label: "Mobile", number: "555 010 1234" },
      { label: "Casa de Ana", number: "555 010 5678" },
      { label: "", number: "555 010 9012" },
    ]);
    const [entry] = emergencyEntries(
      [member({ user_id: "a", name: "Ana", emergency_rank: 1, share_phones: phones })],
      [],
    );
    const lines = (words?: typeof SPANISH) =>
      emergencyPhoneLines(entry!, words).map((l) => [l.action?.label, l.sms?.label, l.caption]);
    expect(lines()).toEqual([
      ["Call Ana, mobile", "Text Ana, mobile", "Mobile"],
      ["Call Ana, casa de ana", "Text Ana, casa de ana", "Casa de Ana"],
      ["Call Ana", "Text Ana", null],
    ]);
    expect(lines(SPANISH)).toEqual([
      ["Llamar a Ana, celular", "Enviar un mensaje de texto a Ana, celular", "Celular"],
      ["Llamar a Ana, casa de ana", "Enviar un mensaje de texto a Ana, casa de ana", "Casa de Ana"],
      ["Llamar a Ana", "Enviar un mensaje de texto a Ana", null],
    ]);
    // The numbers dialled never change with the language.
    const hrefs = (words?: typeof SPANISH) => emergencyPhoneLines(entry!, words).map((l) => l.action?.href);
    expect(hrefs(SPANISH)).toEqual(hrefs());
  });
});
