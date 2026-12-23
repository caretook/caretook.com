import type { ContactPhone, EmergencyListInput, EmergencyRef } from "@caretook/data/schema";
import type { FieldIssue } from "../core/api";
import type { EmergencyContact } from "./emergencyMatches";
import type { MemberContactLine } from "./memberContact";

import { careText, ENGLISH, labelWords, type Words } from "@caretook/data/i18n";
import { providerType } from "@caretook/data/labels/providers";
import { relationshipOf } from "@caretook/data/domain";
import { emergencyRefKey } from "@caretook/data/schema";
import { activeWords } from "../i18n/useWords";
import { callAction, isFax, phoneLabelText, textAction } from "../providers/contactActions";
import { emergencyRefs } from "./emergencyMatches";
import { linkedContacts } from "./memberDetails";
import { parsePhones } from "./phones";

// The group's emergency list, as the profile, its
// `profile/emergency` sheet and the Members page's badges show it: one order
// across members (their membership's rank) and saved people (their own), and
// one member marked as the primary contact. Pure,
// so web:unit tests it. Its words come with the pages that show them, so what
// the local tables load (`emergencyMatches`) is apart.

/** A membership's emergency columns as the device has them (`is_primary_contact` is 1 or 0). */
export type EmergencyMemberRow = {
  user_id: string;
  name: string | null;
  relationship: string | null;
  emergency_rank: number | null;
  is_primary_contact: number | boolean | null;
  emergency_dropped_at: string | null;
  /** The phones they share with the group (JSON text), or null. */
  share_phones: string | null;
  /** The saved people linked to them, as JSON (`linkedContacts`), whose place counts as theirs. */
  contacts: string | null;
};

const memberName = (name: string | null, words: Words) =>
  name?.trim() || words.of(careText)("emergency.unnamedMember");

/** One place on the list, ready to show. */
export type EmergencyEntry = {
  /** `member:<userId>` or `contact:<id>` (`emergencyRefKey`). */
  key: string;
  ref: EmergencyRef;
  name: string;
  relationship: string | null;
  phones: ContactPhone[];
  isPrimary: boolean;
};

const memberEntry = (m: EmergencyMemberRow, words: Words): EmergencyEntry => ({
  key: emergencyRefKey({ kind: "member", userId: m.user_id }),
  ref: { kind: "member", userId: m.user_id },
  name: memberName(m.name, words),
  relationship: m.relationship?.trim() || null,
  phones: parsePhones(m.share_phones),
  isPrimary: !!m.is_primary_contact,
});

/** How a saved person is related to the care recipient, in words (`relationshipOf`). */
export const contactRelationship = (
  contact: Pick<EmergencyContact, "type" | "specialty">,
  words: Words = activeWords(),
) => {
  const related = relationshipOf(contact);
  if (!related) return null;
  return "written" in related ? related.written : labelWords({ providerType }, related.kind, words);
};

const contactEntry = (c: EmergencyContact, words: Words): EmergencyEntry => ({
  key: emergencyRefKey({ kind: "contact", contactId: c.id }),
  ref: { kind: "contact", contactId: c.id },
  name: c.name,
  relationship: contactRelationship(c, words),
  phones: c.phones,
  isPrimary: false,
});

/** The list in order, first to call first (ranks sorted, so a gap left by a removed member doesn't matter). */
export const emergencyEntries = (
  members: readonly EmergencyMemberRow[],
  contacts: readonly EmergencyContact[],
  words: Words = activeWords(),
): EmergencyEntry[] => {
  const byUser = new Map(members.map((m) => [m.user_id, m]));
  const byId = new Map(contacts.map((c) => [c.id, c]));
  return emergencyRefs(members, contacts).flatMap((ref) => {
    if (ref.kind === "member") {
      const m = byUser.get(ref.userId);
      return m ? [memberEntry(m, words)] : [];
    }
    const c = byId.get(ref.contactId);
    return c ? [contactEntry(c, words)] : [];
  });
};

/**
 * The saved people `entries` list, as themselves or as the member they are
 * linked to: a printed page that lists who to call first leaves them out of
 * the rest.
 */
export const listedContactIds = (
  entries: readonly Pick<EmergencyEntry, "ref">[],
  members: readonly Pick<EmergencyMemberRow, "user_id" | "contacts">[],
): ReadonlySet<string> =>
  new Set(
    entries.flatMap(({ ref }) =>
      ref.kind === "contact"
        ? [ref.contactId]
        : linkedContacts(members.find((m) => m.user_id === ref.userId)?.contacts).map((c) => c.id),
    ),
  );

/** Whether a member has a place on the list: their membership's, or that of a saved person linked to them. */
const isListed = (m: Pick<EmergencyMemberRow, "emergency_rank" | "contacts">) =>
  m.emergency_rank != null || linkedContacts(m.contacts).some((c) => c.emergencyRank != null);

/** An entry's numbers as call (and text) links, a fax as text. */
export const emergencyPhoneLines = (
  entry: EmergencyEntry,
  words: Words = activeWords(),
): MemberContactLine[] =>
  entry.phones.flatMap((phone) => {
    const action = callAction(entry.name, phone, words);
    if (!action && !isFax(phone, words)) return [];
    return [
      {
        field: "phones" as const,
        action,
        text: phone.number.trim(),
        caption: phoneLabelText(phone.label, words) || null,
        sms: textAction(entry.name, phone, words),
      },
    ];
  });

/**
 * The managers' note: members who fell off the list because they stopped
 * with a phone in the group, until a manager saves the list again (or they're back on it).
 */
export const droppedNotes = (
  members: readonly EmergencyMemberRow[],
  words: Words = activeWords(),
): string[] =>
  members
    .filter((m) => m.emergency_dropped_at && !isListed(m))
    .map((m) => words.of(careText)("emergency.dropped", { name: memberName(m.name, words) }));

/** The Members page's badges for one member: English without `words`, because that page compares them. */
export const emergencyBadges = (
  m: Pick<EmergencyMemberRow, "emergency_rank" | "is_primary_contact" | "contacts">,
  words: Words = ENGLISH,
) => {
  const t = words.of(careText);
  const badges: string[] = [];
  if (m.is_primary_contact) badges.push(t("emergency.primaryBadge"));
  if (isListed(m)) badges.push(t("emergency.listedBadge"));
  return badges;
};

// The sheet's draft ----------------------------------------------------------

/** One row of the sheet's list: a member or a saved person (with a phone to type when they have none), or someone new. */
export type DraftEntry =
  | { kind: "member"; key: string; userId: string; name: string; phones: ContactPhone[] }
  | {
      kind: "contact";
      key: string;
      contactId: string;
      name: string;
      relationship: string | null;
      phones: ContactPhone[];
      /** Typed here, saved on them with the list; unused when they have one. */
      phone: string;
    }
  | { kind: "new"; key: string; id: string; name: string; relationship: string; phone: string };

/** A field the sheet asks for: both of someone new, the phone alone of a saved person without one. */
export type DraftField = "relationship" | "phone";

/** What the sheet edits: the list, and the primary contact's user id (or none). */
export type EmergencyDraft = { entries: DraftEntry[]; primaryUserId: string | null };

export const memberDraft = (m: { userId: string; name: string; phones: ContactPhone[] }): DraftEntry => ({
  kind: "member",
  key: emergencyRefKey({ kind: "member", userId: m.userId }),
  ...m,
});

export const contactDraft = (
  c: Pick<EmergencyContact, "id" | "name" | "type" | "specialty" | "phones">,
  words: Words = activeWords(),
): DraftEntry => ({
  kind: "contact",
  key: emergencyRefKey({ kind: "contact", contactId: c.id }),
  contactId: c.id,
  name: c.name,
  relationship: contactRelationship(c, words),
  phones: c.phones,
  phone: "",
});

/** Someone new, by the name typed in the add box. `id` is theirs once saved. */
export const newDraft = (id: string, name: string): DraftEntry => ({
  kind: "new",
  key: emergencyRefKey({ kind: "contact", contactId: id }),
  id,
  name,
  relationship: "",
  phone: "",
});

/** The sheet's starting draft: the list as stored. */
export const initialDraft = (
  members: readonly EmergencyMemberRow[],
  contacts: readonly EmergencyContact[],
  words: Words = activeWords(),
): EmergencyDraft => ({
  entries: emergencyEntries(members, contacts, words).map(({ key, ref, name, relationship, phones }) =>
    ref.kind === "member"
      ? { kind: "member", key, userId: ref.userId, name, phones }
      : { kind: "contact", key, contactId: ref.contactId, name, relationship, phones, phone: "" },
  ),
  primaryUserId: members.find((m) => !!m.is_primary_contact)?.user_id ?? null,
});

/** A draft row's name, for buttons and announcements. */
export const draftName = (entry: DraftEntry, words: Words = activeWords()) =>
  entry.name.trim() || words.of(careText)("emergency.unnamedContact");

/** The draft with the row at `index` moved by `delta` (−1 up, +1 down); unchanged at the ends. */
export const moveEntry = <T>(entries: readonly T[], index: number, delta: -1 | 1): T[] => {
  const to = index + delta;
  if (index < 0 || index >= entries.length || to < 0 || to >= entries.length) return [...entries];
  const next = [...entries];
  const [moved] = next.splice(index, 1);
  next.splice(to, 0, moved!);
  return next;
};

/** What a screen reader hears after a move: "Rosa Example moved to 2 of 3." */
export const movedText = (name: string, position: number, total: number, words: Words = activeWords()) =>
  words.of(careText)("emergency.moved", { name, position, total });

/** The members, named, each with the phones the group sees. */
export const emergencyMembers = (members: readonly EmergencyMemberRow[], words: Words = activeWords()) =>
  members.map((m) => ({
    userId: m.user_id,
    name: memberName(m.name, words),
    phones: parsePhones(m.share_phones),
  }));

/** What the sheet posts (as JSON): the list, and the primary contact (left out: as they are). */
export type EmergencySave = EmergencyListInput;

/**
 * The draft as the save takes it. A primary contact not on the list is
 * cleared, unless they were stored so and nobody picked another (`start`).
 */
export const draftToSave = (draft: EmergencyDraft, start: EmergencyDraft): EmergencySave => {
  const people = draft.entries.map((e): EmergencySave["people"][number] => {
    if (e.kind === "member") return { kind: "member", userId: e.userId };
    if (e.kind === "new")
      return { kind: "new", id: e.id, name: e.name, relationship: e.relationship, phone: e.phone };
    return { kind: "contact", contactId: e.contactId, ...(!e.phones.length && { phone: e.phone }) };
  });
  if (draft.primaryUserId === start.primaryUserId) return { people };
  const onList = draft.entries.some((e) => e.kind === "member" && e.userId === draft.primaryUserId);
  return { people, primaryUserId: onList ? draft.primaryUserId : null };
};

/** The form field the sheet posts its draft in. */
export const EMERGENCY_FIELD = "emergency";

/** Where a row's refused field is in the issues: by its key, as rows may have moved since the save. */
export const draftFieldPath = (key: string, field: string) => `${key}.${field}`;

/** The issues of a refused list, each about one of its `people` moved to their row's field (their phone's, when it's about them whole). */
export const atDraftRows = (people: EmergencySave["people"], issues: readonly FieldIssue[]): FieldIssue[] =>
  issues.map((issue) => {
    const [, index, field = "phone"] = /^(?:people\.)?(\d+)(?:\.(\w+))?$/.exec(issue.path) ?? [];
    const person = index ? people[Number(index)] : undefined;
    if (!person) return issue;
    const key = emergencyRefKey(
      person.kind === "member"
        ? person
        : { kind: "contact", contactId: person.kind === "new" ? person.id : person.contactId },
    );
    return { ...issue, path: draftFieldPath(key, field) };
  });

/** The posted draft, or null when it isn't one; the save's schema checks what's in it. */
export const parseEmergencySave = (text: unknown): EmergencySave | null => {
  if (typeof text !== "string") return null;
  try {
    const value = JSON.parse(text) as Partial<EmergencySave>;
    return Array.isArray(value.people) ? (value as EmergencySave) : null;
  } catch {
    return null;
  }
};
