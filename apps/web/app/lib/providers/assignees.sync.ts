import type { Computed } from "../sync/deviceRow";
import type { ActionResult, Refusal } from "../core/api";
import type { AssignPerson } from "../care-groups/assignOptions";
import type { SyncDb } from "../sync/index";
import type { LocalQuery } from "../timeline/timeline.sync";
import type { ProviderRow } from "./providers.sync";

import { PROVIDER_UNDO_ADD_METADATA } from "@caretook/data/domain";
import { isPersonType, PROVIDER_TYPES } from "@caretook/data/schema";
import { sql } from "drizzle-orm";
import { fromLocalTimestamp } from "../timeline/timeline.sync";
import { linkedMemberSql, providerColumns } from "./providerPlaces.sync";
import { newProviderRow, removeProvider, toProvider } from "./providers.sync";

// Saved people as assignees, on this device: who the assign box offers, and
// saving a typed name as a new person together with what they're given.

export type HelpedBeforeRow = ProviderRow & Computed<{ helped_at: string | null }>;

const PERSON_TYPES = JSON.stringify(PROVIDER_TYPES.filter(isPersonType));

/**
 * The group's current people (never a place, a past or a deleted one, or one linked to a member, who is offered as the member), who was
 * given something last first (`helped_at`), then those never given anything, by
 * name. An entry's role, or one on every visit, counts from when they were put in it, a todo from when it
 * was made: it has no time of its own for the assignment, and its last edit isn't one.
 * `withPast`: the past ones too, after the current.
 */
export const helpedBeforeQuery = (groupId: string, withPast = false): LocalQuery => ({
  sql: `SELECT ${providerColumns("p")}, helped.at AS helped_at
        FROM provider p
        LEFT JOIN (SELECT contact_id, MAX(created_at) AS at FROM (
            SELECT t.contact_id, t.created_at FROM todo t
            WHERE t.group_id = ? AND t.contact_id IS NOT NULL AND t.deleted_at IS NULL
            UNION ALL
            SELECT m.contact_id, m.created_at FROM timeline_entry_member m
            JOIN timeline_entry e ON e.id = m.entry_id AND e.deleted_at IS NULL
            WHERE m.group_id = ? AND m.contact_id IS NOT NULL
            UNION ALL
            SELECT r.contact_id, r.created_at FROM appointment_series_role r
            JOIN appointment_series s ON s.id = r.series_id AND s.deleted_at IS NULL
            WHERE r.group_id = ? AND r.contact_id IS NOT NULL
          ) GROUP BY contact_id) helped ON helped.contact_id = p.id
        WHERE p.group_id = ? AND p.deleted_at IS NULL AND (? OR p.status IS NOT 'past') AND ${linkedMemberSql("p")} IS NULL
          AND p.type IN (SELECT value FROM json_each(?))
        ORDER BY p.status IS 'past', helped_at IS NULL, helped_at DESC, p.name COLLATE NOCASE, p.id`,
  params: [groupId, groupId, groupId, groupId, withPast ? 1 : 0, PERSON_TYPES],
});

export const toAssignPeople = (rows: readonly HelpedBeforeRow[]): AssignPerson[] =>
  rows.flatMap((row) => {
    const person = toProvider(row);
    if (!person) return [];
    const { id, name, type, specialty, phones, status } = person;
    return [
      {
        id,
        name,
        type,
        specialty,
        phones,
        past: status === "past",
        helpedAt: row.helped_at ? fromLocalTimestamp(row.helped_at) : null,
      },
    ];
  });

/** A new person's row, not written yet: the write that gives them something puts it in first. */
export type NewPersonRow = Exclude<Awaited<ReturnType<typeof newProviderRow>>, Refusal>;

/**
 * Save `name` as a new person and give them something, in one local write:
 * `assign` writes the person's row first, then whatever names them, in its
 * own transaction, so neither is ever saved without the other and the upload
 * has the person first. The result also says who was saved.
 */
export const addAndAssign = async <T extends { ok: true }>(
  db: SyncDb,
  groupId: string,
  name: string,
  assign: (person: NewPersonRow) => Promise<T | Refusal>,
): Promise<(T & { person: { id: string; name: string } }) | Refusal> => {
  const row = await newProviderRow(db, groupId, { type: "person", name });
  if ("ok" in row) return row;
  const result = await assign(row);
  return result.ok ? { ...result, person: { id: row.id, name: row.name } } : result;
};

/** What a live person named `name` has when nothing was done with them since `addAndAssign` saved them. */
const untouched = (
  name: string,
) => sql`deleted_at IS NULL AND type = 'person' AND name = ${name} AND specialty IS NULL AND email IS NULL
  AND address IS NULL AND website IS NULL AND COALESCE(phones, '[]') = '[]'
  AND status IS NOT 'past' AND NOT COALESCE(is_primary, 0)
  AND member_user_id IS NULL AND emergency_rank IS NULL
  AND NOT EXISTS (SELECT 1 FROM note_document WHERE id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM record_tag WHERE provider_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM recipient_document WHERE provider_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM provider_place WHERE provider_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM timeline_entry_provider WHERE provider_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM timeline_entry_member WHERE contact_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM appointment_series_role WHERE contact_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM todo WHERE deleted_at IS NULL AND provider.id IN (contact_id, provider_id))
  AND NOT EXISTS (SELECT 1 FROM medication WHERE deleted_at IS NULL AND prescriber_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM care_period WHERE deleted_at IS NULL AND place_provider_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM condition_manager WHERE provider_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM recipient_condition WHERE deleted_at IS NULL AND diagnosed_by_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM appointment_series WHERE deleted_at IS NULL AND instr(provider_ids, provider.id))`;

/**
 * Undo `addAndAssign`: `unassign` takes back what they were given, if it's
 * still theirs, then the person goes too, unless someone has edited them,
 * written, tagged or linked anything on them, or given them something else since.
 */
export const undoAddAndAssign = async (
  db: SyncDb,
  person: { id: string; name: string },
  unassign: () => Promise<ActionResult>,
): Promise<ActionResult> => {
  const result = await unassign();
  if (!result.ok) return result;
  // Judged by the delete itself: an edit or a use may sync in until then. The server judges again,
  // by what this device hasn't synced.
  const removed = await removeProvider(db, person.id, {
    onlyIf: untouched(person.name),
    metadata: PROVIDER_UNDO_ADD_METADATA,
  });
  return removed.ok ? { ok: true } : removed;
};
