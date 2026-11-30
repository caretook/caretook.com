import type { EntryMemberLink, EntryPerson, PeopledEntry } from "@caretook/data/domain";

import { ENTRY_DEFAULT_ROLES, peopleOf } from "@caretook/data/domain";
import { ENGLISH, entryMembers as entryMembersText, type Words } from "@caretook/data/i18n";

// What the people on an entry read as: a person's name on their chip, and the
// timeline's line. Only screens that show people import it, so its words load
// with them and not with the app.

/** The group's members, as a person's name needs them, and who is reading. */
export type PeopleReader = {
  /** Every current member's name, by id. */
  members: ReadonlyMap<string, string | null>;
  meId: string;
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

/** Someone's name on screen: a member's, "Former member", a typed name, or "Someone". */
export const personText = (person: EntryPerson, reader: PeopleReader, words: Words = ENGLISH): string => {
  const t = words.of(entryMembersText);
  switch (person.type) {
    case "member":
      return memberText(person.userId, reader, words);
    case "former":
      return t("person.former");
    case "name":
      return person.name;
    case "someone":
      return t("person.someone");
  }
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
): string => {
  const t = words.of(entryMembersText);
  return peopleOf(entry, links, new Set(reader.members.keys()))
    .filter(
      ({ role, people }) =>
        !ENTRY_DEFAULT_ROLES.includes(role) ||
        people.some((p) => !("userId" in p) || p.userId !== entry.createdBy),
    )
    .map(({ role, people }) => {
      const names = people.map((p) => personText(p, reader, words)).join(", ");
      if (role === "gave" || role === "measured") return t(`line.${role}`, { names });
      return t("line.role", { role: t(`roles.${role}`), names });
    })
    .join(" · ");
};
