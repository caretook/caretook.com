import type { EntryMemberLink, EntryNeed, EntryRole, PeopledEntry } from "@caretook/data/domain";
import type { Words } from "@caretook/data/i18n";
import type { RoleNames } from "~/lib/timeline/entryMembersText";
import type { TimedEntry } from "./upcoming";

import { isNoRole, openRoles, peopleOf, readRole } from "@caretook/data/domain";
import { ENGLISH, entryMembers, listWords, timeline } from "@caretook/data/i18n";
import { roleNameOf } from "~/lib/timeline/entryMembersText";
import { entryTiming, upcomingOrder } from "./upcoming";

// The Today card's role lines: the next event the reader holds a role on
// ("Your next: Driver, Tue Dialysis") and one line for the roles events in the
// next week still need someone in ("Driver and Phone support needed · 2 events"). Pure, so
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
 * order (no role only when it's all they have); null when there is none.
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
    const theirs = peopleOf(entry, linksOf.get(entry.id) ?? [], memberIds).filter(({ people }) =>
      people.some((person) => person.type === "member" && person.userId === userId),
    );
    const held = theirs.find(({ role }) => !isNoRole(role)) ?? theirs[0];
    if (held) return { entry, role: held.role };
  }
  return null;
};

/** The roles still open on events in the next week (as they read) and how many events. */
export type NeedLine = { roles: EntryRole[]; count: number };

/**
 * The one need line: the roles open (`openRoles`: needed, nobody in it) on
 * events still ahead and starting within `NEED_LINE_DAYS` of `now`, in the
 * order they first come up, soonest event first, and how many such events
 * (each once, however many roles it lacks). Null when none needs anyone.
 */
export const needLine = (
  entries: readonly ClaimEntry[],
  needs: readonly (EntryNeed & OnEntry)[],
  links: readonly (EntryMemberLink & OnEntry)[],
  now: Date,
  memberIds?: ReadonlySet<string>,
): NeedLine | null => {
  const needsOf = byEntry(needs);
  const linksOf = byEntry(links);
  const until = now.getTime() + NEED_LINE_DAYS * DAY_MS;
  const roles = new Set<EntryRole>();
  let count = 0;
  const soon = entries.filter((entry) => ahead(entry, now) && new Date(entry.occurredAt).getTime() < until);
  for (const entry of soon.sort(upcomingOrder)) {
    const open = openRoles(entry, needsOf.get(entry.id) ?? [], linksOf.get(entry.id) ?? [], memberIds);
    if (open.length === 0) continue;
    count += 1;
    for (const one of open) roles.add(readRole(entry.kind, one));
  }
  return count ? { roles: [...roles], count } : null;
};

/**
 * The need line as it reads: the roles named as everywhere else (`roleNameOf`:
 * a built-in's word or the group's own name, as written) in one list, then how
 * many events, "Driver needed · 2 events", "Driver and someone needed · 3 events".
 */
export const needLineText = (
  { roles, count }: NeedLine,
  roleNames: RoleNames | undefined,
  words: Words = ENGLISH,
): string => {
  const t = words.of(timeline);
  const named = roles.flatMap((role) => roleNameOf(role, roleNames, words) ?? []);
  if (!named.length) return t("today.needSomeone", { count });
  // Someone with no role goes last: "Driver and someone needed".
  const someone = roles.some(isNoRole) ? [words.of(entryMembers)("noRole.someone")] : [];
  return t("today.need", { count, role: listWords([...named, ...someone], words) });
};
