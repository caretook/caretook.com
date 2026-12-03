import type { EntryMemberLink, EntryNeed, PeopledEntry } from "./entryMembers";
import type { EntryRole } from "./groupRoles";

import { openRoles, peopleOf, readRole } from "./entryMembers";

/** A needed role nobody fills: the role it reads as, and the stored need a claim names. */
export type OpenNeed = { role: EntryRole; stored: EntryRole };

/**
 * The people on an entry and the roles it still needs, from its rows.
 * `needed` are the roles marked, by the role read (to show) and as stored
 * (what a claim may name). `open` are those nobody fills, one per role read.
 * `holds` says whether a current member is in any role. The `links` come back
 * as given, and so do the `needs`. `openWithout` are the stored needs nobody
 * would fill less some rows (those a give-back deletes). Without `canNeed` (an event past or
 * cancelled, or needs not read yet), or on any other kind, nothing is needed: no needs, none open.
 * Pass `memberIds` once the members are known; without them every account's
 * row reads as a member's (`peopleOf`), so don't show or `holds` before.
 */
export const readEntryPeople = <Link extends EntryMemberLink & { claimed: boolean }, Need extends EntryNeed>({
  entry,
  links,
  needs,
  memberIds,
  canNeed,
}: {
  entry: PeopledEntry;
  links: readonly Link[];
  needs: readonly Need[];
  memberIds?: ReadonlySet<string>;
  canNeed: boolean;
}) => {
  const given = canNeed && entry.kind === "event" ? needs : [];
  const roles = peopleOf(entry, links, memberIds);
  const open = new Map<EntryRole, OpenNeed>();
  for (const stored of openRoles(entry, given, links, memberIds)) {
    const role = readRole(entry.kind, stored);
    if (!open.has(role)) open.set(role, { role, stored });
  }
  return {
    roles,
    needed: {
      read: new Set<string>(given.map(({ role }) => readRole(entry.kind, role))),
      stored: new Set<string>(given.map(({ role }) => role)),
    },
    open: [...open.values()],
    holds: (userId: string) =>
      roles.some(({ people }) =>
        people.some((person) => person.type === "member" && person.userId === userId),
      ),
    openWithout: (linkIds: readonly string[]): EntryRole[] =>
      openRoles(
        entry,
        given,
        links.filter(({ id }) => !linkIds.includes(id)),
        memberIds,
      ),
    links,
    needs: given,
  };
};

/** The people on an entry and the roles it still needs, as `readEntryPeople` reads them. */
export type EntryPeopleRead = ReturnType<typeof readEntryPeople>;
