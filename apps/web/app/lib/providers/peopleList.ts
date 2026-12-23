import type { ParsedSearch, SharedContact } from "@caretook/data/domain";
import type { Words } from "@caretook/data/i18n";
import type { ProviderType } from "@caretook/data/schema";
import type { MemberDetailRow } from "../care-groups/members.sync";
import type { ListedMember, ListedProvider, TagsByRecord } from "./providerDirectory";

import { members } from "@caretook/data/i18n";
import { memberContactId } from "@caretook/data/schema";
import { roleName } from "../care-groups/roleText";
import { memberShare } from "../profiles/memberContact";
import { linkedContacts } from "../profiles/memberDetails";
import { searchFinds } from "../search/tagMatch";
import { hasTag, MEMBER_KIND } from "./providerDirectory";

// Everyone in the group as one list of people: each member once, with the
// saved contacts linked to them, and every other contact by itself. Pure:
// the People list, the app's search and a member's page read members here.

/** A member as their row and their page show them. */
export type GroupPerson<P extends ListedProvider = ListedProvider> = ListedMember<P> & {
  image: string | null;
  isSelf: boolean;
  /** "Owner · Son": their role, and how they're related when it's written. */
  about: string;
  /** What the group sees of their contact details. */
  share: SharedContact;
};

/** The group's members, each with the contacts among `contacts` linked to them. */
export const groupPeople = <P extends ListedProvider>(
  rows: readonly MemberDetailRow[],
  contacts: readonly P[],
  { userId, words }: { userId: string; words: Words },
): GroupPerson<P>[] => {
  const byId = new Map(contacts.map((contact) => [contact.id, contact]));
  return rows.map((row) => {
    const about = [roleName(row.role, words), row.relationship?.trim()].filter((word) => !!word) as string[];
    return {
      kind: MEMBER_KIND,
      id: row.user_id,
      name: row.name?.trim() || words.of(members)("fallbackName"),
      words: about,
      contacts: linkedContacts(row.contacts).flatMap(({ id }) => byId.get(id) ?? []),
      image: row.image,
      isSelf: row.user_id === userId,
      about: about.join(" · "),
      share: memberShare(row),
    };
  });
};

/** The contacts the members' own rows bring (their name, kind and specialty), for a screen that reads no others. */
export const contactsInRows = (rows: readonly MemberDetailRow[]): ListedProvider[] =>
  rows.flatMap((row) =>
    linkedContacts(row.contacts).map(({ id, name, type, specialty }) => ({
      id,
      name,
      type: type as ProviderType,
      specialty,
      placeIds: [],
      status: "current" as const,
      isPrimary: false,
    })),
  );

/** The members, then every contact that isn't one of theirs: the list's rows, in no order. */
export const peopleList = <P extends ListedProvider>(
  people: readonly GroupPerson<P>[],
  contacts: readonly P[],
): (GroupPerson<P> | P)[] => {
  const linked = new Set(people.flatMap((person) => person.contacts.map(({ id }) => id)));
  return [...people, ...contacts.filter(({ id }) => !linked.has(id))];
};

/** A member's contacts that the group saved: not the one the app made for their notes and tags. */
export const savedByGroup = <C extends { id: string }>(
  groupId: string,
  { id, contacts }: { id: string; contacts: readonly C[] },
) => contacts.filter((contact) => contact.id !== memberContactId(groupId, id));

/** The names the group saved a member's contacts under, where they differ from their own. */
export const savedNames = (
  groupId: string,
  { id, name, contacts }: Pick<GroupPerson, "id" | "name" | "contacts">,
) => [
  ...new Set(
    savedByGroup(groupId, { id, contacts })
      .map((contact) => contact.name.trim())
      .filter((saved) => saved && saved !== name),
  ),
];

/** A member's tags: their contacts', each once. */
export const tagsOfPerson = <T extends { id: string }>(
  { contacts }: Pick<GroupPerson, "contacts">,
  tags: ReadonlyMap<string, readonly T[]> | undefined,
): T[] => [
  ...new Map(contacts.flatMap(({ id }) => tags?.get(id) ?? []).map((tag) => [tag.id, tag])).values(),
];

/**
 * The members a search finds, by name: those its text names (their name, role
 * or relationship, or a linked contact's name or specialty), and those
 * whose contact the index found (`matched`, by contact id: its notes, a
 * number, a tag the text names). With a tag, only who carries it.
 */
export const searchPeople = <P extends ListedProvider>(
  people: readonly GroupPerson<P>[],
  { parsed, tag, matched }: { parsed: ParsedSearch; tag: string | null; matched: ReadonlySet<string> },
  tags: TagsByRecord | undefined,
): GroupPerson<P>[] =>
  people.filter(
    ({ name, words, contacts }) =>
      contacts.some(({ id }) => matched.has(id)) ||
      ((!tag || contacts.some(({ id }) => hasTag(tags, id, tag))) &&
        searchFinds([name, ...words, ...contacts.flatMap((c) => [c.name, c.specialty ?? ""])], parsed)),
  );
