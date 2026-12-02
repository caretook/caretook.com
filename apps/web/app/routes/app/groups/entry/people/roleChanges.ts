import type { CustomRole, EntryRole, OfferedGroupRole } from "@caretook/data/domain";
import type { RolePeople, Someone } from "./peopleList";

import { offeredRoles } from "@caretook/data/domain";
import { personKey } from "./peopleList";

/** What someone holds: each role read, with their rows in it. */
export type HeldRoles = ReadonlyMap<EntryRole, readonly string[]>;

/** The roles someone holds on an entry, from its people by role. */
export const heldRoles = (byRole: readonly RolePeople[], who: Someone): HeldRoles => {
  const key = personKey(who);
  const held = new Map<EntryRole, readonly string[]>();
  for (const { role, people } of byRole) {
    const person = people.find((p) => personKey(p) === key);
    if (person) held.set(role, person.linkIds);
  }
  return held;
};

/** From the roles held to the ones picked: the roles to link, and the rows to unlink (all in a role left). */
export const roleChanges = (held: HeldRoles, picked: readonly EntryRole[]) => ({
  link: picked.filter((role) => !held.has(role)),
  unlink: [...held].flatMap(([role, linkIds]) => (picked.includes(role) ? [] : linkIds)),
});

/** What pressing has done: each role pressed or named here, on or off. */
export type Pressed = ReadonlyMap<EntryRole, boolean>;

/**
 * The roles offered to pick from (`offeredRoles`): any held or needed here
 * (`onEntry`), the `pending` new ones, and every role pressed or named here
 * stay offered even when hidden in the group, so a hidden role typed by name
 * can be picked.
 */
export const rolesOffered = (
  entry: Parameters<typeof offeredRoles>[0],
  {
    groupRoles,
    onEntry,
    hiddenRoles,
  }: {
    groupRoles: readonly OfferedGroupRole[];
    onEntry: readonly { role: string }[];
    hiddenRoles: ReadonlySet<EntryRole>;
  },
  pending: readonly CustomRole[],
  pressed: Pressed,
) =>
  offeredRoles(
    entry,
    groupRoles,
    [...onEntry, ...[...pressed.keys()].map((role) => ({ role }))],
    pending,
    hiddenRoles,
  );

/** The roles picked among those offered: each pressed one as pressed, else as held. */
export const rolesPicked = (offered: readonly EntryRole[], pressed: Pressed, held: HeldRoles) =>
  offered.filter((role) => pressed.get(role) ?? held.has(role));
