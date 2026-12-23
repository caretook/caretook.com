import type { EntryMemberLink, EntryPerson, EntryRole, PeopledEntry } from "@caretook/data/domain";

import { customRoleId, isDefaultRole, peopleOf, rolesFor } from "@caretook/data/domain";
import { ENGLISH, entryMembers as entryMembersText, shellText, type Words } from "@caretook/data/i18n";
import { ENTRY_MEMBER_ROLES } from "@caretook/data/schema";

// What the people on an entry read as: a person's name on their chip, a role's
// words, and the timeline's line. Only screens that show people import it, so its words load
// with them and not with the app.

/** The names of the group's own roles, by their row's id. */
export type RoleNames = ReadonlyMap<string, string>;

/** The group's members, as a person's name needs them, and who is reading. */
export type PeopleReader = {
  /** Every current member's name, by id. */
  members: ReadonlyMap<string, string | null>;
  meId: string;
  /** Without them, a group's own role reads "Role". */
  roleNames?: RoleNames;
};

/** A role's words: a built-in's, a group's own name for one, or "Role" while its name isn't known. */
export const roleText = (role: EntryRole, names: RoleNames | undefined, words: Words = ENGLISH): string => {
  const t = words.of(entryMembersText);
  const builtIn = ENTRY_MEMBER_ROLES.find((one) => one === role);
  if (builtIn) return t(`roles.${builtIn}`);
  const id = customRoleId(role);
  return (id && names?.get(id)) || t("roles.unknown");
};

/** A member's name on screen: "Rosa Delgado", "Rosa Delgado (you)". */
export const memberText = (
  userId: string,
  { members, meId }: PeopleReader,
  words: Words = ENGLISH,
): string => {
  const t = words.of(entryMembersText);
  const name = members.get(userId) || t("person.unnamed");
  return userId === meId ? t("person.you", { name }) : name;
};

/** Someone's name on screen: a member's, "Former member", a saved person's ("Removed provider" once deleted), a typed name, or "Someone". */
export const personText = (person: EntryPerson, reader: PeopleReader, words: Words = ENGLISH): string => {
  const t = words.of(entryMembersText);
  switch (person.type) {
    case "member":
      return memberText(person.userId, reader, words);
    case "former":
      return t("person.former");
    case "contact":
      return person.contact?.name || words.of(shellText)("removedProvider");
    case "name":
      return person.name;
    case "someone":
      return t("person.someone");
  }
};

/** The people in a role, whether a built-in or a group's own. */
type HeldRole = { role: EntryRole; people: readonly EntryPerson[] };

/** People by role as one line. Gave and Measured are left out when they name only `loggerId`. */
export const lineOf = (
  people: readonly HeldRole[],
  loggerId: string,
  reader: PeopleReader,
  words: Words = ENGLISH,
): string => {
  const t = words.of(entryMembersText);
  return people
    .filter(
      (held) =>
        !isDefaultRole(held.role) || held.people.some((p) => !("userId" in p) || p.userId !== loggerId),
    )
    .map((held) => {
      const { role } = held;
      const names = held.people.map((p) => personText(p, reader, words)).join(", ");
      if (role === "gave" || role === "measured") return t(`line.${role}`, { names });
      return t("line.role", { role: roleText(role, reader.roleNames, words), names });
    })
    .join(" · ");
};

/**
 * An entry's people as the timeline's one line: "Going Mark · Driver Judy",
 * "Given by Mark". Gave and Measured show only when they name someone other
 * than the logger, whose avatar already says so. Empty when there's no one to
 * name.
 */
export const peopleLine = (
  entry: PeopledEntry,
  links: readonly EntryMemberLink[],
  reader: PeopleReader,
  words: Words = ENGLISH,
): string => lineOf(peopleOf(entry, links, new Set(reader.members.keys())), entry.createdBy, reader, words);

/** The same person on two doses: a member or saved person by id, a typed name in any case, and one "Someone". */
const samePersonKey = (person: EntryPerson) => {
  if ("userId" in person) return `user:${person.userId.toLowerCase()}`;
  if (person.type === "contact") return `contact:${person.contactId.toLowerCase()}`;
  return person.type === "name" ? `name:${person.name.toLowerCase()}` : "someone";
};

/** People held over several doses or roles, each person once, with every one of their rows. */
export const distinctPeople = (held: readonly EntryPerson[]): EntryPerson[] => {
  const people = new Map<string, EntryPerson>();
  for (const person of held) {
    const key = samePersonKey(person);
    const seen = people.get(key);
    people.set(key, seen ? { ...seen, linkIds: [...seen.linkIds, ...person.linkIds] } : person);
  }
  return [...people.values()];
};

/**
 * A round's people as one line: each dose's, merged by role, each person once.
 * Gave is left out only when the round's logger (the first dose's, whose
 * avatar its row shows) gave every given dose; otherwise everyone who gave one
 * is named, the logger too. Empty when there's no one to name.
 */
export const passPeopleLine = (
  doses: readonly (PeopledEntry & { id: string })[],
  linksOf: (doseId: string) => readonly EntryMemberLink[],
  reader: PeopleReader,
  words: Words = ENGLISH,
): string => {
  const [first] = doses;
  if (!first) return "";
  const memberIds = new Set(reader.members.keys());
  const held = doses.flatMap((dose) => peopleOf(dose, linksOf(dose.id), memberIds));
  const merged = rolesFor(first.kind).flatMap((role) => {
    const people = distinctPeople(held.flatMap((h) => (h.role === role ? h.people : [])));
    return people.length ? [{ role, people }] : [];
  });
  return lineOf(merged, first.createdBy, reader, words);
};
