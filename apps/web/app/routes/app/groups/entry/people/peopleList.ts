import type { EntryPerson, EntryRole } from "@caretook/data/domain";
import type { AssignPick } from "~/lib/care-groups/assignOptions";

/** The people in a role, whether a built-in or a group's own. */
export type RolePeople = { role: EntryRole; people: readonly EntryPerson[] };

/** Someone on an entry, once, whatever they do there. */
export type PersonRow = {
  /** The same for the same person, whatever their roles. */
  key: string;
  /** Them, with every one of their rows (`linkIds`), in any role. */
  person: EntryPerson;
  /** What they do, in display order. */
  roles: EntryRole[];
};

/** Someone on an entry or to put on it: a pick of the assign box, or a name typed before. */
export type Someone = AssignPick | { name: string };

/** A member (past or current) or saved person by id, a new one and a typed name in any case, and one "Someone". */
export const personKey = (person: Someone | EntryPerson) => {
  if ("userId" in person) return `user:${person.userId.toLowerCase()}`;
  if ("contactId" in person) return `contact:${person.contactId.toLowerCase()}`;
  if ("newPerson" in person) return `new:${person.newPerson.trim().toLowerCase()}`;
  return "name" in person ? `name:${person.name.trim().toLowerCase()}` : "someone";
};

/** An entry's people by role (in display order), as one row per person, in the order they first appear. */
export const personRows = (byRole: readonly RolePeople[]): PersonRow[] => {
  const rows = new Map<string, PersonRow>();
  for (const { role, people } of byRole)
    for (const person of people) {
      const key = personKey(person);
      const { person: seen, roles } = rows.get(key) ?? { person: { ...person, linkIds: [] }, roles: [] };
      rows.set(key, {
        key,
        person: { ...seen, linkIds: [...seen.linkIds, ...person.linkIds] },
        roles: [...roles, role],
      });
    }
  return [...rows.values()];
};
