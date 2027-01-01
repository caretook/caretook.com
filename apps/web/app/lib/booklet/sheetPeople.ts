import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { isLoggerRole } from "@caretook/data/permissions";
import { initials } from "~/lib/core/initials";

/** How many people a filled sheet has a square for, each time it asks who. */
export const SHEET_PEOPLE = 3;

export type SheetPerson = { id: string; name: string; initials: string };

/**
 * Who the sheets' squares are for, by name: the first members who can add entries. Two with the same initials are
 * told apart by a number ("AL1", "AL2"). Anyone else leaves the squares empty, as the sheets say.
 */
export const sheetPeople = (members: readonly MemberRow[], locale?: string): SheetPerson[] => {
  const people = members
    .flatMap(({ user_id, role, name }) =>
      name?.trim() && isLoggerRole(role)
        ? [{ id: user_id, name: name.trim(), initials: initials(name) }]
        : [],
    )
    .sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: "base" }) || (a.id < b.id ? -1 : 1))
    .slice(0, SHEET_PEOPLE);
  return people.map((person, i) => {
    const same = (one: SheetPerson) => one.initials === person.initials;
    return people.filter(same).length > 1
      ? { ...person, initials: `${person.initials}${people.slice(0, i + 1).filter(same).length}` }
      : person;
  });
};
