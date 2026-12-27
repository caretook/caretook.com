import type { EntryMemberRole } from "../../db/schema/timeline/entryMember";
import type { TimelineEntryKind } from "../../db/schema/timeline/timelineEntry";
import type { CustomRole, EntryRole } from "./groupRoles";

import { customRole, customRoleId, isDefaultRole, isNoRole, toEntryRole } from "./groupRoles";

// The people on an entry: which roles fit it, and who holds each. Pure and
// client-safe: the service, the device's writes and the screens all ask these.
// `peopleOf` is the one place that applies the default Gave and Measured
// (whoever logged the entry); nothing stores it.

/** The roles that fit a kind, in display order. */
const KIND_ROLES: Readonly<Partial<Record<TimelineEntryKind, readonly EntryMemberRole[]>>> = {
  event: ["going", "driver", "with", "phoneSupport"],
  note: ["with"],
  symptom: ["with"],
  dose: ["gave", "assisted", "with"],
  vital: ["measured", "assisted", "with"],
  nutrition: ["assisted", "with"],
  labResults: ["with"],
  paperwork: ["with"],
};

/** The role an entry's logger holds when no row names anyone in it. */
export const ENTRY_DEFAULT_ROLES: readonly EntryMemberRole[] = ["gave", "measured"];

/**
 * The upload's flag on a link a reschedule copies to its new event (the
 * device's `_metadata` on that insert): the server writes nothing for a member
 * who left since, so the copy never refuses the move. Anyone else's copy, and
 * every other rule, is as for a fresh link.
 */
export const ENTRY_MEMBER_COPY_METADATA = "entryMember:copy";

/**
 * The upload's flag on a link by which a member takes an open role themselves
 * (the device's `_metadata` on that insert): any role of member may, and the
 * server refuses it once someone else holds the role.
 */
export const ENTRY_MEMBER_CLAIM_METADATA = "entryMember:claim";

/**
 * The upload's flag on a link by which a writer puts another member in a role
 * the device saw open (its `_metadata` on that insert): once someone else has
 * the role, or nobody is needed in it, the server writes nothing.
 */
export const ENTRY_MEMBER_FILL_METADATA = "entryMember:fill";

/**
 * The upload's flag on an Undo of filling a role (the device's `_metadata`
 * on that delete, `_deleted`): a row another user filled too stays, as theirs.
 */
export const ENTRY_MEMBER_UNDO_FILL_METADATA = "entryMember:undoFill";

/**
 * The upload's flag on a Gave or Measured (`ENTRY_DEFAULT_ROLES`) an Undo puts
 * back (the device's `_metadata` on that insert): once someone else was given
 * the role, the server writes nothing. It names the first row the Undo puts
 * back in the role, which decides for the rest: once it's in, they follow.
 */
export const ENTRY_MEMBER_RESTORE_METADATA = "entryMember:restore";
export const entryMemberRestoreMetadata = (firstId: string) => `${ENTRY_MEMBER_RESTORE_METADATA}:${firstId}`;

/** Reads an upload's restore flag: the id it names, unchecked, or null when `metadata` isn't one. */
export const entryMemberRestoreOf = (metadata: string | null | undefined): string | null => {
  const flag = entryMemberRestoreMetadata("");
  return metadata?.startsWith(flag) ? metadata.slice(flag.length).toLowerCase() : null;
};

/** The roles that fit a kind, in display order; a dose that wasn't given has no Gave. */
export const rolesFor = (
  kind: string,
  { doseGiven = true }: { doseGiven?: boolean } = {},
): readonly EntryMemberRole[] => {
  const roles = (KIND_ROLES as Record<string, readonly EntryMemberRole[] | undefined>)[kind] ?? [];
  return kind === "dose" && !doseGiven ? roles.filter((role) => role !== "gave") : roles;
};

/** Whether a group's own roles fit a kind: events only. */
export const takesCustomRoles = (kind: string): boolean => kind === "event";

/** The group's own roles among some stored ones, each once, as they come; none on a kind that takes none. */
const customRolesIn = (kind: string, rows: readonly { role: string }[]): CustomRole[] => {
  if (!takesCustomRoles(kind)) return [];
  return [...new Set(rows.map(({ role }) => toEntryRole(role)))].filter(
    (role): role is CustomRole => role !== null && customRoleId(role) !== null,
  );
};

/** An entry, as these rules read it (`details` parsed, never JSON text). */
export type PeopledEntry = { kind: string; details?: unknown; createdBy: string };

/** The roles that fit this entry. */
export const rolesForEntry = ({ kind, details }: Omit<PeopledEntry, "createdBy">) =>
  rolesFor(kind, { doseGiven: (details as { status?: unknown } | null | undefined)?.status === "given" });

/**
 * The role a stored role reads as: an event's With is `going` (`isNoRole`), and any role on
 * a note is With (a note has no other: an older row in Phone support or a
 * group's own role reads as With); any other is itself. Rows and needs keep
 * the role they were stored with.
 */
export const readRole = <Role extends string>(kind: string, role: Role): Role | "going" | "with" => {
  if (kind === "note") return "with";
  return kind === "event" && role === "with" ? "going" : role;
};

/** One of the group's own roles, as offered: its row's id and name. */
export type OfferedGroupRole = { id: string; name: string };

/**
 * The roles offered for a new choice: those that fit the entry, less any that
 * reads as another; then, on an event, the group's own `groupRoles`
 * by name, any of its own held or needed `onEntry` that the list hasn't (its
 * row not on the device yet), and the `pending` new ones, each once. A role
 * `hidden` in the group is left out unless it's held or needed here (as it
 * reads) or pending, and then keeps its place. No role is always offered.
 */
export function offeredRoles(entry: Omit<PeopledEntry, "createdBy">): readonly EntryMemberRole[];
export function offeredRoles(
  entry: Omit<PeopledEntry, "createdBy">,
  groupRoles: readonly OfferedGroupRole[],
  onEntry?: readonly { role: string }[],
  pending?: readonly CustomRole[],
  hidden?: ReadonlySet<EntryRole>,
): readonly EntryRole[];
export function offeredRoles(
  entry: Omit<PeopledEntry, "createdBy">,
  groupRoles: readonly OfferedGroupRole[] = [],
  onEntry: readonly { role: string }[] = [],
  pending: readonly CustomRole[] = [],
  hidden: ReadonlySet<EntryRole> = new Set(),
): readonly EntryRole[] {
  const here = new Set<string>([...onEntry.map(({ role }) => readRole(entry.kind, role)), ...pending]);
  const shown = (role: EntryRole) => isNoRole(role) || !hidden.has(role) || here.has(role);
  const builtIn = rolesForEntry(entry).filter((role) => readRole(entry.kind, role) === role && shown(role));
  if (!takesCustomRoles(entry.kind)) return builtIn;
  const listed = [...groupRoles]
    .sort(
      (a, b) => a.name.localeCompare(b.name, "en-US", { sensitivity: "base" }) || a.id.localeCompare(b.id),
    )
    .map(({ id }) => customRole(id))
    .filter(shown);
  const own = pending.filter((role) => customRoleId(role) !== null);
  return [...new Set<EntryRole>([...builtIn, ...listed, ...customRolesIn(entry.kind, onEntry), ...own])];
}

/**
 * A saved person (a provider), as an entry shows them. `memberId`: the current member they
 * are linked to, whose every role of theirs then is; null for anyone else.
 */
export type EntryContact = { name: string; type: string; memberId: string | null };

/**
 * A row naming someone on an entry, as these rules read it. `contact` is who
 * `contactId` names, null once they're deleted: whoever reads the rows looks them up.
 */
export type EntryMemberLink = {
  id: string;
  role: string;
  userId: string | null;
  name: string | null;
  contactId: string | null;
  contact: EntryContact | null;
};

/**
 * Someone on an entry: a member (by their account, or by the saved person linked to it), a "Former member" (an account no longer in
 * the group), a saved person (`contact` null once deleted), a typed name, or
 * "Someone" (a name blanked by a delete).
 * `linkIds` are their rows: none for the default, several for a repeated name.
 */
export type EntryPerson = { linkIds: string[] } & (
  | { type: "member" | "former"; userId: string }
  | { type: "contact"; contactId: string; contact: EntryContact | null }
  | { type: "name"; name: string }
  | { type: "someone" }
);

export type EntryPeople = { role: EntryRole; people: EntryPerson[] };

/** Whether someone holds a role they're in: not a former member, a deleted saved person or a blanked name. */
export const isHolding = (person: EntryPerson) =>
  person.type === "member" || person.type === "name" || (person.type === "contact" && !!person.contact);

type Named = Pick<EntryMemberLink, "userId" | "name" | "contactId" | "contact">;

/** The account a row stands for: the one it names, or the member its saved person is linked to. */
export const accountOf = ({ userId, contact }: Pick<Named, "userId" | "contact">) =>
  userId ?? contact?.memberId ?? null;

const keyOf = ({ contactId, name, ...held }: Named) => {
  const userId = accountOf(held);
  if (userId) return `user:${userId.toLowerCase()}`;
  return contactId ? `contact:${contactId.toLowerCase()}` : `name:${(name ?? "").trim().toLowerCase()}`;
};

/**
 * An entry's people by the role their rows read as (`readRole`), in display
 * order (then the group's own roles, as their rows come), each once with every
 * row of theirs. Roles nobody holds are left out, and so is a row whose role
 * doesn't fit the entry (a Gave on a dose no longer given). Gave and Measured are the logger's until a row names someone.
 * `memberIds` are the group's current members; leave it out until they're
 * known, and no one reads as a former member.
 */
export const peopleOf = (
  entry: PeopledEntry,
  links: readonly EntryMemberLink[],
  memberIds?: ReadonlySet<string>,
): EntryPeople[] => {
  const personOf = ({ name, contactId, ...held }: Named, linkIds: string[]): EntryPerson => {
    const { contact } = held;
    const userId = accountOf(held);
    if (userId) {
      const former = memberIds !== undefined && !memberIds.has(userId);
      return { type: former ? ("former" as const) : ("member" as const), userId, linkIds };
    }
    if (contactId) return { type: "contact", contactId, contact, linkIds };
    const typed = name?.trim();
    return typed ? { type: "name" as const, name: typed, linkIds } : { type: "someone" as const, linkIds };
  };
  const roles: EntryRole[] = [...offeredRoles(entry), ...customRolesIn(entry.kind, links)];
  return roles.flatMap((role) => {
    const people = new Map<string, EntryPerson>();
    for (const link of links) {
      if (readRole(entry.kind, link.role) !== role) continue;
      const key = keyOf(link);
      const seen = people.get(key);
      if (seen) seen.linkIds.push(link.id);
      else people.set(key, personOf(link, [link.id]));
    }
    if (!people.size && isDefaultRole(role))
      people.set(
        "logger",
        personOf({ userId: entry.createdBy, name: null, contactId: null, contact: null }, []),
      );
    return people.size ? [{ role, people: [...people.values()] }] : [];
  });
};

/** A role an event needs someone in, as these rules read it. */
export type EntryNeed = { role: string };

/**
 * The needed roles nobody holds yet, as stored (a claim names a stored need),
 * in display order (then the group's own, as their needs come). Only an event
 * needs anyone: a need on any other kind is never open. A current member, a saved person or a typed name fills one,
 * in any role that reads the same; a former member, a deleted saved person and a name blanked by a delete don't.
 * Until the members are known (`memberIds`), any member's row fills one.
 */
export const openRoles = (
  entry: PeopledEntry,
  needs: readonly EntryNeed[],
  links: readonly EntryMemberLink[],
  memberIds?: ReadonlySet<string>,
): EntryRole[] => {
  if (entry.kind !== "event") return [];
  const filled = new Set(
    peopleOf(entry, links, memberIds)
      .filter(({ people }) => people.some(isHolding))
      .map(({ role }) => role),
  );
  const roles: EntryRole[] = [...rolesForEntry(entry), ...customRolesIn(entry.kind, needs)];
  return roles.filter(
    (role) => needs.some((need) => need.role === role) && !filled.has(readRole(entry.kind, role)),
  );
};
