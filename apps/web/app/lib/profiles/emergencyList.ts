import type { ContactPhone, EmergencyRef, OutsideContact, OutsideContactInput } from "@caretook/data/schema";
import type { MemberContactLine } from "./memberContact";

import { careText, ENGLISH, listWords, type Words } from "@caretook/data/i18n";
import { emergencyRefKey } from "@caretook/data/schema";
import { activeWords } from "../i18n/useWords";
import { callAction, phoneLabelText, textAction } from "../providers/contactActions";
import { emergencyRefs } from "./emergencyMatches";
import { parsePhones } from "./phones";

// The group's emergency list, as the profile, its
// `profile/emergency` sheet and the Members page's badges show it: one order
// across members (their membership's rank) and outside contacts (people
// without an account), and one member marked as the primary contact. Pure,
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
};

const memberName = (name: string | null, words: Words) =>
  name?.trim() || words.of(careText)("emergency.unnamedMember");

/** One place on the list, ready to show. */
export type EmergencyEntry = {
  /** `member:<userId>` or `outside:<id>` (`emergencyRefKey`). */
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

const outsideEntry = (c: OutsideContact): EmergencyEntry => ({
  key: emergencyRefKey({ kind: "outside", id: c.id }),
  ref: { kind: "outside", id: c.id },
  name: c.name,
  relationship: c.relationship?.trim() || null,
  phones: c.phone.trim() ? [{ label: "", number: c.phone }] : [],
  isPrimary: false,
});

/** The list in order, first to call first (ranks sorted, so a gap left by a removed member doesn't matter). */
export const emergencyEntries = (
  members: readonly EmergencyMemberRow[],
  outside: readonly OutsideContact[],
  words: Words = activeWords(),
): EmergencyEntry[] => {
  const byUser = new Map(members.map((m) => [m.user_id, m]));
  const byId = new Map(outside.map((c) => [c.id, c]));
  return emergencyRefs(members, outside).flatMap((ref) => {
    if (ref.kind === "member") {
      const m = byUser.get(ref.userId);
      return m ? [memberEntry(m, words)] : [];
    }
    const c = byId.get(ref.id);
    return c ? [outsideEntry(c)] : [];
  });
};

/** An entry's numbers as call (and text) links. */
export const emergencyPhoneLines = (
  entry: EmergencyEntry,
  words: Words = activeWords(),
): MemberContactLine[] =>
  entry.phones.flatMap((phone) => {
    const action = callAction(entry.name, phone, words);
    if (!action) return [];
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
 * sharing a phone, until a manager saves the list again (or they're back on it).
 */
export const droppedNotes = (
  members: readonly EmergencyMemberRow[],
  words: Words = activeWords(),
): string[] =>
  members
    .filter((m) => m.emergency_dropped_at && m.emergency_rank == null)
    .map((m) => words.of(careText)("emergency.dropped", { name: memberName(m.name, words) }));

/** The Members page's badges for one member: English without `words`, because that page compares them. */
export const emergencyBadges = (
  m: Pick<EmergencyMemberRow, "emergency_rank" | "is_primary_contact">,
  words: Words = ENGLISH,
) => {
  const t = words.of(careText);
  const badges: string[] = [];
  if (m.is_primary_contact) badges.push(t("emergency.primaryBadge"));
  if (m.emergency_rank != null) badges.push(t("emergency.listedBadge"));
  return badges;
};

// The sheet's draft ----------------------------------------------------------

/** One row of the sheet's list: a member (read-only) or an outside contact (editable). */
export type DraftEntry =
  | { kind: "member"; key: string; userId: string; name: string; phones: ContactPhone[] }
  | { kind: "outside"; key: string; contact: OutsideContactInput & { id: string } };

/** What the sheet edits: the list, and the primary contact's user id (or none). */
export type EmergencyDraft = { entries: DraftEntry[]; primaryUserId: string | null };

/** The sheet's starting draft: the list as stored, then outside contacts not on it yet. */
export const initialDraft = (
  members: readonly EmergencyMemberRow[],
  outside: readonly OutsideContact[],
  words: Words = activeWords(),
): EmergencyDraft => {
  const listed = emergencyEntries(members, outside, words);
  const entries: DraftEntry[] = listed.map((e) =>
    e.ref.kind === "member"
      ? { kind: "member", key: e.key, userId: e.ref.userId, name: e.name, phones: e.phones }
      : {
          kind: "outside",
          key: e.key,
          contact: outsideInput(outside.find((c) => e.ref.kind === "outside" && c.id === e.ref.id)!),
        },
  );
  for (const c of outside) {
    if (c.emergencyRank == null)
      entries.push({ kind: "outside", key: `outside:${c.id}`, contact: outsideInput(c) });
  }
  const primary = members.find((m) => !!m.is_primary_contact);
  return { entries, primaryUserId: primary?.user_id ?? null };
};

const outsideInput = (c: OutsideContact) => ({
  id: c.id,
  name: c.name,
  relationship: c.relationship ?? "",
  phone: c.phone,
});

/** A draft row's name, for buttons and announcements. */
export const draftName = (entry: DraftEntry, words: Words = activeWords()) =>
  entry.kind === "member"
    ? entry.name
    : entry.contact.name.trim() || words.of(careText)("emergency.unnamedContact");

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

/** Members who can be added: sharing a phone, and not on the draft yet, by name. */
export const addableMembers = (
  members: readonly EmergencyMemberRow[],
  draft: EmergencyDraft,
  words: Words = activeWords(),
) => {
  const listed = new Set(draft.entries.flatMap((e) => (e.kind === "member" ? [e.userId] : [])));
  return members
    .filter((m) => !listed.has(m.user_id) && parsePhones(m.share_phones).length > 0)
    .map((m) => ({ userId: m.user_id, name: memberName(m.name, words), phones: parsePhones(m.share_phones) }))
    .sort((a, b) => a.name.localeCompare(b.name));
};

/** Members who can't be added because they share no phone, by name. */
export const membersWithoutPhone = (members: readonly EmergencyMemberRow[], words: Words = activeWords()) =>
  members
    .filter((m) => parsePhones(m.share_phones).length === 0)
    .map((m) => memberName(m.name, words))
    .sort((a, b) => a.localeCompare(b));

/** "Sam and Lee don't share a phone number with the group, so they can't be added." */
export const withoutPhoneText = (names: readonly string[], words: Words = activeWords()) =>
  names.length === 0
    ? null
    : words.of(careText)("emergency.withoutPhone", { count: names.length, names: listWords(names, words) });

/** What the sheet posts (as JSON): the outside contacts, the order, and the primary contact. */
export type EmergencySave = {
  outside: (OutsideContactInput & { id: string })[];
  order: EmergencyRef[];
  primaryUserId: string | null;
};

/** The draft as the three calls take it. A primary contact no longer on the list is cleared. */
export const draftToSave = (draft: EmergencyDraft): EmergencySave => {
  const order: EmergencyRef[] = draft.entries.map((e) =>
    e.kind === "member" ? { kind: "member", userId: e.userId } : { kind: "outside", id: e.contact.id },
  );
  const onList = draft.entries.some((e) => e.kind === "member" && e.userId === draft.primaryUserId);
  return {
    outside: draft.entries.flatMap((e) =>
      e.kind === "outside"
        ? [
            {
              id: e.contact.id,
              name: e.contact.name,
              relationship: e.contact.relationship,
              phone: e.contact.phone,
            },
          ]
        : [],
    ),
    order,
    primaryUserId: onList ? draft.primaryUserId : null,
  };
};

/** The form field the sheet posts its draft in. */
export const EMERGENCY_FIELD = "emergency";

/** An outside contact's field name in issues: `outside.<id>.<field>`. */
export const outsideFieldName = (id: string, field: "name" | "relationship" | "phone") =>
  `outside.${id}.${field}`;

/** The posted draft, or null when it isn't one. */
export const parseEmergencySave = (text: unknown): EmergencySave | null => {
  if (typeof text !== "string") return null;
  try {
    const value = JSON.parse(text) as Partial<EmergencySave>;
    if (!Array.isArray(value.outside) || !Array.isArray(value.order)) return null;
    const primary = typeof value.primaryUserId === "string" ? value.primaryUserId : null;
    return { outside: value.outside, order: value.order, primaryUserId: primary };
  } catch {
    return null;
  }
};
