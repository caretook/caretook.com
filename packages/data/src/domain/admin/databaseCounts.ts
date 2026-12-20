import type { TimelineEntryKind } from "../../db/schema/timeline/timelineEntry";

// The kinds of item the staff database counts report on /admin/usage counts
// per group (`databaseCountService`). Client-safe: the page heads its columns
// with them. The timeline's own kinds, then the group's lists. Kinds written
// with a medication or a condition (SYSTEM_WRITTEN_KINDS) aren't counted: a
// person added the medication or condition, which is counted.

export const DATABASE_COUNT_ENTRY_KINDS = [
  "note",
  "event",
  "dose",
  "vital",
  "symptom",
  "nutrition",
  "labResults",
] as const satisfies readonly TimelineEntryKind[];

export const DATABASE_COUNT_KINDS = [
  ...DATABASE_COUNT_ENTRY_KINDS,
  "todo",
  "medication",
  "provider",
  "document",
] as const;
export type DatabaseCountKind = (typeof DATABASE_COUNT_KINDS)[number];
