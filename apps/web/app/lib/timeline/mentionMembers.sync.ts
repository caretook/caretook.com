import type { EntryRole } from "@caretook/data/domain";
import type { MentionMember } from "~/lib/providers/mentionOptions";
import type { SyncDb } from "~/lib/sync";
import type { DeviceRow, timelineEntryMembers } from "~/lib/sync/schema";
import type { MemberRow } from "./timeline.sync";

import { readRole } from "@caretook/data/domain";
import { useMemo } from "react";
import { isLiveEntryKind } from "~/lib/live-notes/liveEntry";
import { useLiveQuery } from "~/lib/sync";
import { linkMember } from "./entryMembers.sync";
import { membersQuery, readRows } from "./timeline.sync";

// Members mentioned in a live document: who the `@` popup offers, and adding
// a picked one to the entry. Loaded with the entry page only.

const NO_MEMBERS: MemberRow[] = [];

/** The group's current members, live, as the editor's `members` (popup rows and chips) take them. */
export function useMentionMembers(groupId: string): readonly MentionMember[] {
  const query = membersQuery(groupId);
  const rows = useLiveQuery<MemberRow>(query.sql, query.params, NO_MEMBERS);
  return useMemo(() => rows.map(({ user_id: userId, name }) => ({ userId, name })), [rows]);
}

/** The role a mentioned member is added in: no role on an event, a note's or lab results' With; elsewhere none (a chip only). */
export const mentionRole = (kind: string): EntryRole | null =>
  kind === "event" ? "going" : isLiveEntryKind(kind) ? "with" : null;

/**
 * Adds a mentioned member to the entry in `role` (`linkMember`), unless a
 * row of theirs already reads as that role (`readRole`: an event's stored
 * With is no role, a note's every role is With), so a second mention adds no
 * second row.
 */
export const addMentionedMember = async (
  db: SyncDb,
  entry: { id: string; kind: string },
  role: EntryRole,
  userId: string,
) => {
  const rows = await readRows<DeviceRow<typeof timelineEntryMembers, "role">>(db, {
    sql: "SELECT role FROM timeline_entry_member WHERE entry_id = ? AND user_id = ? ORDER BY id",
    params: [entry.id, userId.toLowerCase()],
  });
  if (rows.some((row) => !!row.role && readRole(entry.kind, row.role) === role)) return { ok: true as const };
  return linkMember(db, entry.id, role, { userId });
};
