import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { isLoggerRole } from "@caretook/data/permissions";
import { initials } from "~/lib/core/initials";

/** How many people a filled sheet has a square for, each time it asks who. */
export const SHEET_PEOPLE = 3;

export type SheetPerson = { id: string; name: string; initials: string };

/** Initials that would read as a half of the day beside the Timeline sheet's AM and PM squares. */
const HALVES = new Set(["AM", "PM"]);
/** One letter more than someone's two initials: "AMo" for Alex Moreno, "PiM" for Pia M. */
const longer = (name: string) => {
  const own = initials(name);
  const [first = "", last = ""] = name.split(/\s+/);
  const [, more] = [...last];
  return more ? `${own}${more.toLowerCase()}` : `${[...first].slice(0, 2).join("")}${own[1]}`;
};

/**
 * Who the sheets' squares are for, by name: the first members who can add entries. Those with the same initials are
 * told apart by a number, each of them ("AL1", "AL2"); AM and PM by a letter more ("AMo") where that tells them all
 * apart. Anyone else leaves the squares empty, as the sheets say.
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
  return people.map((person) => {
    const alike = people.filter((one) => one.initials === person.initials);
    const half = HALVES.has(person.initials);
    const letters = new Set(alike.map(({ name }) => longer(name)));
    // "A M" has no letter more to give.
    if (half && letters.size === alike.length && !letters.has(person.initials))
      return { ...person, initials: longer(person.name) };
    return half || alike.length > 1
      ? { ...person, initials: `${person.initials}${alike.indexOf(person) + 1}` }
      : person;
  });
};
