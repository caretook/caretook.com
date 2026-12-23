import type { ScrubRule } from "./scrub";

// What an entry's soft delete clears in the rows that hang off it: tables with
// no `deleted_at` of their own, so apart from `SCRUB_SPECS`. The database
// applies it with a trigger on `timeline_entry`, beside the entry's own. The
// rows stay (an Undo puts their words back in place). Pure and client-safe.

/** A child table: its column holding the entry's id, and what a delete leaves of its words. */
export type EntryChildScrub = {
  entryColumn: string;
  columns: Readonly<Record<string, Extract<ScrubRule, "empty">>>;
};

export const ENTRY_CHILD_SCRUBS = {
  // Typed names only: a member's or saved person's row has none, and keeps its id.
  timeline_entry_member: { entryColumn: "entry_id", columns: { name: "empty" } },
  // An entry's here-only roles: a catalog row has no entry.
  group_role: { entryColumn: "entry_id", columns: { name: "empty" } },
} as const satisfies Record<string, EntryChildScrub>;
