import type { TimelineEntryKind } from "./timelineEntry";

// No table or schema here (timelineEntry.ts re-exports it), so every group page can read the list without them.

/**
 * Kinds written with a medication or a condition, never by hand:
 * `timelineEntryService` refuses to create or edit them (deleting one, as a
 * correction, is allowed).
 */
export const SYSTEM_WRITTEN_KINDS = [
  "medicationChange",
  "conditionChange",
] as const satisfies readonly TimelineEntryKind[];
export const isSystemWrittenKind = (kind: string) =>
  (SYSTEM_WRITTEN_KINDS as readonly string[]).includes(kind);
