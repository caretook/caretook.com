import type { TimelineEntryKind } from "../timeline/timelineEntry";

import { SYSTEM_WRITTEN_KINDS, TIMELINE_ENTRY_KINDS } from "../timeline/timelineEntry";

// The kinds of item the staff database counts report on /admin/usage counts
// per group (`databaseCountService`). Client-safe: the page heads its columns
// with them. The timeline's own kinds, then the group's lists. Kinds written
// with a medication or a condition (SYSTEM_WRITTEN_KINDS) aren't counted: a
// person added the medication or condition, which is counted.

export type CountedEntryKind = Exclude<TimelineEntryKind, (typeof SYSTEM_WRITTEN_KINDS)[number]>;

const SYSTEM_WRITTEN: readonly TimelineEntryKind[] = SYSTEM_WRITTEN_KINDS;

/** Every timeline kind a person writes, in the timeline's order: a new kind is counted at once. */
export const DATABASE_COUNT_ENTRY_KINDS = TIMELINE_ENTRY_KINDS.filter(
  (kind): kind is CountedEntryKind => !SYSTEM_WRITTEN.includes(kind),
);

export const DATABASE_COUNT_KINDS = [
  ...DATABASE_COUNT_ENTRY_KINDS,
  "todo",
  "medication",
  "provider",
  "document",
] as const;
export type DatabaseCountKind = CountedEntryKind | "todo" | "medication" | "provider" | "document";
