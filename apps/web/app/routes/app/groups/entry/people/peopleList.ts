import type { EntryPeople, EntryPerson } from "@caretook/data/domain";
import type { EntryMemberRole } from "@caretook/data/schema";

/** Someone on an entry, once, whatever they do there. */
export type PersonRow = {
  /** The same for the same person, whatever their roles. */
  key: string;
  /** Them, with every one of their rows (`linkIds`), in any role. */
  person: EntryPerson;
  /** What they do, in display order. */
  roles: EntryMemberRole[];
};

/** A member (past or current) by id, a typed name in any case, and one "Someone". */
const keyOf = (person: EntryPerson) => {
  if ("userId" in person) return `user:${person.userId.toLowerCase()}`;
  return person.type === "name" ? `name:${person.name.toLowerCase()}` : "someone";
};

/** An entry's people by role (in display order), as one row per person, in the order they first appear. */
export const personRows = (byRole: readonly EntryPeople[]): PersonRow[] => {
  const rows = new Map<string, PersonRow>();
  for (const { role, people } of byRole)
    for (const person of people) {
      const key = keyOf(person);
      const { person: seen, roles } = rows.get(key) ?? { person: { ...person, linkIds: [] }, roles: [] };
      rows.set(key, {
        key,
        person: { ...seen, linkIds: [...seen.linkIds, ...person.linkIds] },
        roles: [...roles, role],
      });
    }
  return [...rows.values()];
};
