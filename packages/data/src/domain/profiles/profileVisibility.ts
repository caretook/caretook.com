import type { GroupRoleName } from "../../constants/roles";
import type { ContactPhone } from "../../db/schema/core/contactFields";
import type { SharedField } from "../../db/schema/profiles/memberContactShare";
import type { ContactValues } from "../../db/schema/profiles/userContact";

import { GROUP_MANAGER_ROLES, GROUP_ROLE_NAMES, WRITER_ROLES } from "../../constants/roles";

// Who sees and edits what on a recipient's profile, and which of a member's
// contact details a group sees (profiles). Pure and client-safe: screens,
// services and tests all use it.

/** A member's contact details a group can see. */
export const SHARED_FIELDS = ["phones", "email", "address"] as const;

/**
 * The recipient's fields in groups that share one rule:
 * - `identity`: name, preferred name, birthday (and time zone)
 * - `basics`: code status, blood type, language, pronouns, the note for helpers,
 *   the daily routine (meals, mobility, sleep), likes and dislikes
 * - `homeAddress`: the home's street and ZIP (`care_recipient_home_address`)
 * - `details`: phones, email, insurance (`care_recipient_details`)
 */
export const RECIPIENT_FIELD_GROUPS = ["identity", "basics", "homeAddress", "details"] as const;
export type RecipientFieldGroup = (typeof RECIPIENT_FIELD_GROUPS)[number];

export const RECIPIENT_FIELDS = {
  identity: ["name", "preferredName", "dateOfBirth", "timeZone"],
  basics: [
    "codeStatus",
    "bloodType",
    "primaryLanguage",
    "pronouns",
    "notes",
    "routineMeals",
    "routineMobility",
    "routineSleep",
    "likes",
    "dislikes",
  ],
  homeAddress: ["street", "zip"],
  details: ["phones", "email", "insurance"],
} as const satisfies Record<RecipientFieldGroup, readonly string[]>;

const EVERYONE: readonly GroupRoleName[] = GROUP_ROLE_NAMES;
const WRITERS: readonly GroupRoleName[] = WRITER_ROLES;
const MANAGERS: readonly GroupRoleName[] = GROUP_MANAGER_ROLES;

const READ: Record<RecipientFieldGroup, readonly GroupRoleName[]> = {
  identity: EVERYONE,
  basics: EVERYONE,
  homeAddress: EVERYONE,
  details: WRITERS,
};

const EDIT: Record<RecipientFieldGroup, readonly GroupRoleName[]> = {
  identity: WRITERS,
  basics: WRITERS,
  homeAddress: WRITERS,
  details: WRITERS,
};

type Role = GroupRoleName | null | undefined;

/** Whether a member with `role` reads this group of the recipient's fields. Non-members read nothing. */
export const canReadRecipient = (role: Role, group: RecipientFieldGroup) =>
  !!role && READ[group].includes(role);

/** Whether a member with `role` edits this group of the recipient's fields. */
export const canEditRecipient = (role: Role, group: RecipientFieldGroup) =>
  !!role && EDIT[group].includes(role);

/** The field groups a member with `role` reads, in order. */
export const readableRecipientGroups = (role: Role) =>
  RECIPIENT_FIELD_GROUPS.filter((group) => canReadRecipient(role, group));

/** Owners and admins say who the emergency contacts are, in what order, and who is called first. */
export const canManageEmergencyContacts = (role: Role) => !!role && MANAGERS.includes(role);

/**
 * Whether a member with `role` edits a member's relationship and contact details for the group: their own;
 * owners and admins, anyone's; caretakers, anyone's but an owner's or admin's (`memberRole`).
 */
export const canEditMemberDetails = (role: Role, isSelf: boolean, memberRole: Role) =>
  !!role &&
  (isSelf ||
    MANAGERS.includes(role) ||
    (WRITERS.includes(role) && !!memberRole && !MANAGERS.includes(memberRole)));

/**
 * Whether a member with `role` edits or deletes a saved contact: writers, but one linked to a `member` as that
 * member's details are, and an emergency contact only owners and admins. Its notes, tags and assignments don't ask.
 */
export const canEditContact = (
  role: Role,
  contact: { emergencyRank: number | null; member: { isSelf: boolean; role: Role } | null },
) => {
  if (!role || !WRITERS.includes(role)) return false;
  if (contact.member) return canEditMemberDetails(role, contact.member.isSelf, contact.member.role);
  return contact.emergencyRank == null || MANAGERS.includes(role);
};

/** Someone's contact details, null for each they have none of: what a group sees, or one side of it. */
export type SharedContact = {
  phones: ContactPhone[] | null;
  email: string | null;
  address: string | null;
};

/** The membership's own columns for the group's values. */
type GroupContactColumns = {
  contactPhones: ContactPhone[] | null;
  contactEmail: string | null;
  contactAddress: string | null;
};

const details = (
  phones: ContactPhone[] | null | undefined,
  email: string | null | undefined,
  address: string | null | undefined,
): SharedContact => ({
  phones: phones?.length ? phones : null,
  email: email || null,
  address: address || null,
});

/** The contact details on an account. */
export const accountDetails = (contact: ContactValues | null | undefined) =>
  details(contact?.phones, contact?.contactEmail, contact?.address);

/** The contact details a group holds for a member. */
export const groupDetails = (membership: GroupContactColumns | null | undefined) =>
  details(membership?.contactPhones, membership?.contactEmail, membership?.contactAddress);

/** The contact details saved on someone the group had saved as a contact. */
type SavedColumns = { phones: ContactPhone[] | null; email: string | null; address: string | null };

/**
 * What the saved contacts linked to a member say, per detail the first that has one:
 * `contacts` in the order they were saved (`created_at`, then id).
 */
export const savedDetails = (contacts: readonly SavedColumns[]): SharedContact => {
  const each = contacts.map((c) => details(c.phones, c.email, c.address));
  return {
    phones: each.find((c) => c.phones)?.phones ?? null,
    email: each.find((c) => c.email)?.email ?? null,
    address: each.find((c) => c.address)?.address ?? null,
  };
};

/** The contact details a group holds for a member: its own value for them, else what it had saved. */
export const heldDetails = (group: SharedContact, saved: SharedContact): SharedContact => ({
  phones: group.phones ?? saved.phones,
  email: group.email ?? saved.email,
  address: group.address ?? saved.address,
});

/**
 * What a group sees of a member's contact details. Per detail: the group's own
 * value, else the account's when the member ticked it for that group (the
 * membership's `sharedFields`), else the one `saved` on a contact linked to
 * them, else nothing.
 */
export const sharedContact = ({
  account,
  sharedFields,
  group,
  saved,
}: {
  account: SharedContact;
  sharedFields: readonly SharedField[] | null | undefined;
  group: SharedContact;
  saved: SharedContact;
}): SharedContact => {
  const shown = (field: SharedField) => !!sharedFields?.includes(field);
  return {
    phones: group.phones ?? (shown("phones") ? account.phones : null) ?? saved.phones,
    email: group.email ?? (shown("email") ? account.email : null) ?? saved.email,
    address: group.address ?? (shown("address") ? account.address : null) ?? saved.address,
  };
};

const digits = (phones: readonly ContactPhone[] | null) =>
  (phones ?? []).map(({ number }) => number.replace(/\D/g, "")).join(" ");

/** How a detail is compared: phones by their digits in order, email ignoring case, address ignoring spacing. */
const comparable = (field: SharedField, contact: SharedContact) => {
  if (field === "phones") return digits(contact.phones);
  if (field === "email") return (contact.email ?? "").trim().toLowerCase();
  return (contact.address ?? "").trim().replace(/\s+/g, " ");
};

/** Whether two people's entries of one detail really differ, not only in how they're written. */
export const contactDiffers = (field: SharedField, a: SharedContact, b: SharedContact) =>
  comparable(field, a) !== comparable(field, b);

/** The fields a group actually sees, in order. */
export const visibleSharedFields = (share: SharedContact): SharedField[] =>
  SHARED_FIELDS.filter((field) => {
    const value = share[field];
    return Array.isArray(value) ? value.length > 0 : !!value;
  });

/** Whether the share shows anything at all. */
export const sharesAnything = (share: SharedContact) => visibleSharedFields(share).length > 0;

/** Whether someone's contact details hold anything (a phone, a contact email or an address), shown to a group or not. */
export const hasContactDetails = (contact: ContactValues) => sharesAnything(accountDetails(contact));

/**
 * Only members whose phone the group sees can be emergency contacts or the
 * primary contact: the list never shows someone with no number.
 */
export const canBeEmergencyContact = (share: SharedContact | null | undefined) =>
  !!share?.phones && share.phones.length > 0;
