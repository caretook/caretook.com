import type { EntryPeople } from "@caretook/data/domain";
import type { EntryMemberRole } from "@caretook/data/schema";
import type { Someone } from "./peopleList";

import { personKey } from "./peopleList";

/** What someone holds: each role read, with their rows in it. */
export type HeldRoles = ReadonlyMap<EntryMemberRole, readonly string[]>;

/** The roles someone holds on an entry, from its people by role. */
export const heldRoles = (byRole: readonly EntryPeople[], who: Someone): HeldRoles => {
  const key = personKey(who);
  const held = new Map<EntryMemberRole, readonly string[]>();
  for (const { role, people } of byRole) {
    const person = people.find((p) => personKey(p) === key);
    if (person) held.set(role, person.linkIds);
  }
  return held;
};

/** From the roles held to the ones picked: the roles to link, and the rows to unlink (all in a role left). */
export const roleChanges = (held: HeldRoles, picked: readonly EntryMemberRole[]) => ({
  link: picked.filter((role) => !held.has(role)),
  unlink: [...held].flatMap(([role, linkIds]) => (picked.includes(role) ? [] : linkIds)),
});
