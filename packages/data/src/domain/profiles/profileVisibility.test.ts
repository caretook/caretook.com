import type { GroupRoleName } from "../../constants/roles";
import type { RecipientFieldGroup } from "./profileVisibility";

import { describe, expect, it } from "vitest";
import {
  accountDetails,
  canBeEmergencyContact,
  canEditMemberDetails,
  canEditRecipient,
  canManageEmergencyContacts,
  canReadRecipient,
  contactDiffers,
  groupDetails,
  heldDetails,
  readableRecipientGroups,
  savedDetails,
  sharedContact,
  sharesAnything,
  visibleSharedFields,
} from "./profileVisibility";

const ROLES: (GroupRoleName | null)[] = [
  "owner",
  "admin",
  "caretaker",
  "viewer",
  "easy_helper",
  "easy_viewer",
  null,
];

// role → [identity, basics, homeAddress, details, outsideContacts]
const READS: Record<string, boolean[]> = {
  owner: [true, true, true, true, true],
  admin: [true, true, true, true, true],
  caretaker: [true, true, true, true, true],
  viewer: [true, true, true, false, false],
  easy_helper: [true, true, true, false, false],
  easy_viewer: [true, true, true, false, false],
  null: [false, false, false, false, false],
};
const EDITS: Record<string, boolean[]> = {
  owner: [true, true, true, true, true],
  admin: [true, true, true, true, true],
  caretaker: [true, true, true, true, false],
  viewer: [false, false, false, false, false],
  easy_helper: [false, false, false, false, false],
  easy_viewer: [false, false, false, false, false],
  null: [false, false, false, false, false],
};
const GROUPS: RecipientFieldGroup[] = ["identity", "basics", "homeAddress", "details", "outsideContacts"];

describe("recipient visibility", () => {
  for (const role of ROLES) {
    it(`${String(role)} reads and edits what the table says`, () => {
      expect(GROUPS.map((g) => canReadRecipient(role, g))).toEqual(READS[String(role)]);
      expect(GROUPS.map((g) => canEditRecipient(role, g))).toEqual(EDITS[String(role)]);
    });
  }

  it("lists the groups a role reads", () => {
    expect(readableRecipientGroups("viewer")).toEqual(["identity", "basics", "homeAddress"]);
    expect(readableRecipientGroups("caretaker")).toEqual([
      "identity",
      "basics",
      "homeAddress",
      "details",
      "outsideContacts",
    ]);
    expect(readableRecipientGroups(undefined)).toEqual([]);
  });

  it("lets only owners and admins manage the emergency list", () => {
    expect(ROLES.map(canManageEmergencyContacts)).toEqual([true, true, false, false, false, false, false]);
  });
});

describe("what a group sees of a member's contact details", () => {
  const PHONES = [{ label: "Mobile", number: "555 010 1001" }];
  const OTHER = [{ label: "Work", number: "555 010 2002" }];
  const account = accountDetails({
    phones: PHONES,
    contactEmail: "me@example.com",
    address: "1 Example Way",
  });
  const none = { phones: null, email: null, address: null };
  const see = (over: Partial<Parameters<typeof sharedContact>[0]>) =>
    sharedContact({ account, agreed: false, sharedFields: [], group: none, saved: none, ...over });

  it("is nothing of the account's until the member agrees, but what they showed this group before", () => {
    expect(see({})).toEqual(none);
    expect(sharesAnything(see({}))).toBe(false);
    expect(see({ sharedFields: ["phones", "address"] })).toEqual({ ...account, email: null });
    expect(see({ agreed: true })).toEqual(account);
  });

  it("is the group's own value where there is one, else the account's", () => {
    const group = groupDetails({ contactPhones: OTHER, contactEmail: "", contactAddress: null });
    expect(see({ group })).toEqual({ ...none, phones: OTHER });
    expect(see({ group, agreed: true })).toEqual({ ...account, phones: OTHER });
    expect(visibleSharedFields(see({ group, sharedFields: ["email"] }))).toEqual(["phones", "email"]);
  });

  it("falls back on what the group had saved of them, per detail and from the first contact that has it", () => {
    const saved = savedDetails([
      { phones: [], email: "saved@example.com", address: null },
      { phones: OTHER, email: "later@example.com", address: null },
    ]);
    expect(saved).toEqual({ phones: OTHER, email: "saved@example.com", address: null });
    expect(see({ saved })).toEqual(saved);
    expect(see({ saved, sharedFields: ["phones"] })).toEqual({ ...saved, phones: PHONES });
    expect(see({ saved, sharedFields: ["phones"], account: none })).toEqual(saved);
    const group = { ...none, email: "group@example.com" };
    expect(see({ saved, group, sharedFields: ["email"] })).toEqual({ ...saved, email: "group@example.com" });
    expect(heldDetails(group, saved)).toEqual({ ...saved, email: "group@example.com" });
  });

  it("is edited by the member, owners and admins, and by caretakers unless they're one of those", () => {
    const edits = (memberRole: GroupRoleName) =>
      ROLES.map((role) => canEditMemberDetails(role, false, memberRole));
    const managers = [true, true, false, false, false, false, false];
    expect(edits("owner")).toEqual(managers);
    expect(edits("admin")).toEqual(managers);
    expect(edits("caretaker")).toEqual([true, true, true, false, false, false, false]);
    expect(edits("viewer")).toEqual([true, true, true, false, false, false, false]);
    expect(canEditMemberDetails("easy_viewer", true, "easy_viewer")).toBe(true);
    expect(canEditMemberDetails(null, true, null)).toBe(false);
  });

  it("makes an emergency contact only of someone whose phone it sees", () => {
    expect(canBeEmergencyContact(see({ sharedFields: ["email"] }))).toBe(false);
    expect(canBeEmergencyContact(see({ account: accountDetails(null), agreed: true }))).toBe(false);
    expect(canBeEmergencyContact(see({ group: { ...none, phones: OTHER } }))).toBe(true);
  });

  it("differs from the account's only in more than how it's written", () => {
    const phones = (...numbers: string[]) => ({
      ...none,
      phones: numbers.map((number) => ({ label: number, number })),
    });
    const email = (value: string) => ({ ...none, email: value });
    const address = (value: string) => ({ ...none, address: value });
    expect(contactDiffers("phones", phones("(555) 010-1001"), phones("555.010.1001"))).toBe(false);
    expect(contactDiffers("phones", phones("555 010 1001"), phones("555 010 1002"))).toBe(true);
    expect(contactDiffers("phones", phones("1", "2"), phones("2", "1"))).toBe(true);
    expect(contactDiffers("phones", phones("1", "2"), phones("12"))).toBe(true);
    expect(contactDiffers("email", email("Me@Example.com"), email("me@example.com"))).toBe(false);
    expect(contactDiffers("email", email("me@example.com"), email("you@example.com"))).toBe(true);
    expect(
      contactDiffers("address", address("1 Example Way\nEugene"), address("1  Example Way Eugene ")),
    ).toBe(false);
    expect(contactDiffers("address", address("1 Example Way"), address("2 Example Way"))).toBe(true);
  });
});
