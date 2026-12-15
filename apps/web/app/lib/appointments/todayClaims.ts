import type { EntryMemberLink, EntryNeed, EntryRole, PeopledEntry } from "@caretook/data/domain";
import type { Words } from "@caretook/data/i18n";
import type { RoleNames } from "~/lib/timeline/entryMembersText";
import type { TimedEntry } from "./upcoming";

import { openRoles, peopleOf, readRole } from "@caretook/data/domain";
import { ENGLISH, timeline } from "@caretook/data/i18n";
import { roleText } from "~/lib/timeline/entryMembersText";
import { entryTiming, upcomingOrder } from "./upcoming";

// The Today card's role lines: the next event the reader holds a role on
// ("Your next: Driver, Tue Dialysis") and, per role, how many events in the
// next week still need someone in it ("Driver needed · 2 events"). Pure, so
// web:unit tests it; `todayClaims.sync.ts` reads the rows.

/** An event as these lines read it. */
export type ClaimEntry = TimedEntry & PeopledEntry & { title?: string | null };

/** A row on an event, or a need of one: which event it's on. */
type OnEntry = { entryId: string };

/** How far ahead the need lines count. */
export const NEED_LINE_DAYS = 7;

const DAY_MS = 86_400_000;

/** Upcoming or in progress, not cancelled: an event that can still use its people. */
const ahead = (entry: ClaimEntry, now: Date) =>
  entry.kind === "event" && !entry.cancelledAt && entryTiming(entry, now) !== "past";

const byEntry = <T extends OnEntry>(rows: readonly T[]) => {
  const found = new Map<string, T[]>();
  for (const row of rows) {
    const there = found.get(row.entryId);
    if (there) there.push(row);
    else found.set(row.entryId, [row]);
  }
  return found;
};

/**
 * The soonest event still ahead (upcoming or in progress, not cancelled) that
 * `userId` holds a role on, with the first role they hold there in display
 * order (as it reads: an event's With is Going); null when there is none.
 * `memberIds`: the group's current members, once known.
 */
export const yourNext = <Entry extends ClaimEntry>(
  entries: readonly Entry[],
  links: readonly (EntryMemberLink & OnEntry)[],
  userId: string,
  now: Date,
  memberIds?: ReadonlySet<string>,
): { entry: Entry; role: EntryRole } | null => {
  const linksOf = byEntry(links);
  for (const entry of entries.filter((one) => ahead(one, now)).sort(upcomingOrder)) {
    const held = peopleOf(entry, linksOf.get(entry.id) ?? [], memberIds).find(({ people }) =>
      people.some((person) => person.type === "member" && person.userId === userId),
    );
    if (held) return { entry, role: held.role };
  }
  return null;
};

/** One role still open on some events in the next week: the role (as it reads) and how many. */
export type NeedLine = { role: EntryRole; count: number };

/**
 * Per role, how many events still ahead and starting within `NEED_LINE_DAYS`
 * of `now` have it open (`openRoles`: needed, nobody in it), in the order the
 * roles first come up, soonest event first. A role nobody needs has no line.
 */
export const needLines = (
  entries: readonly ClaimEntry[],
  needs: readonly (EntryNeed & OnEntry)[],
  links: readonly (EntryMemberLink & OnEntry)[],
  now: Date,
  memberIds?: ReadonlySet<string>,
): NeedLine[] => {
  const needsOf = byEntry(needs);
  const linksOf = byEntry(links);
  const until = now.getTime() + NEED_LINE_DAYS * DAY_MS;
  const counts = new Map<EntryRole, number>();
  const soon = entries.filter((entry) => ahead(entry, now) && new Date(entry.occurredAt).getTime() < until);
  for (const entry of soon.sort(upcomingOrder)) {
    const open = openRoles(entry, needsOf.get(entry.id) ?? [], linksOf.get(entry.id) ?? [], memberIds);
    for (const role of new Set<EntryRole>(open.map((one) => readRole(entry.kind, one))))
      counts.set(role, (counts.get(role) ?? 0) + 1);
  }
  return [...counts].map(([role, count]) => ({ role, count }));
};

/**
 * A need line as it reads: the role named as everywhere else (`roleText`: a
 * built-in's word or the group's own name, as written), then how many events,
 * "Driver needed · 2 events".
 */
export const needLineText = (
  { role, count }: NeedLine,
  roleNames: RoleNames | undefined,
  words: Words = ENGLISH,
): string => words.of(timeline)("today.need", { count, role: roleText(role, roleNames, words) });
