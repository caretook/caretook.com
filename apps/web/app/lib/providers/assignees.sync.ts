import type { Computed } from "../sync/deviceRow";
import type { ActionResult, Refusal } from "../core/api";
import type { AssignPerson } from "../care-groups/assignOptions";
import type { SyncDb } from "../sync/index";
import type { LocalQuery } from "../timeline/timeline.sync";
import type { ProviderRow } from "./providers.sync";

import { isPersonType, PROVIDER_TYPES } from "@caretook/data/schema";
import { fromLocalTimestamp, readRows } from "../timeline/timeline.sync";
import { newProviderRow, removeProvider, toProvider } from "./providers.sync";

// Saved people as assignees, on this device: who the assign box offers, and
// saving a typed name as a new person together with what they're given.

export type HelpedBeforeRow = ProviderRow & Computed<{ helped_at: string | null }>;

const PERSON_TYPES = JSON.stringify(PROVIDER_TYPES.filter(isPersonType));

/**
 * The group's current people (never a place, a past or a deleted one), who was
 * given something last first (`helped_at`), then those never given anything, by name.
 */
export const helpedBeforeQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT p.*, (SELECT MAX(t.updated_at) FROM todo t
          WHERE t.group_id = p.group_id AND t.contact_id = p.id AND t.deleted_at IS NULL) AS helped_at
        FROM provider p
        WHERE p.group_id = ? AND p.deleted_at IS NULL AND p.status IS NOT 'past'
          AND p.type IN (SELECT value FROM json_each(?))
        ORDER BY helped_at IS NULL, helped_at DESC, p.name COLLATE NOCASE, p.id`,
  params: [groupId, PERSON_TYPES],
});

export const toAssignPeople = (rows: readonly HelpedBeforeRow[]): AssignPerson[] =>
  rows.flatMap((row) => {
    const person = toProvider(row);
    if (!person) return [];
    const { id, name, type, specialty, phones } = person;
    return [
      {
        id,
        name,
        type,
        specialty,
        phones,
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

/** What a live person has when nothing was done with them since `addAndAssign` saved them. */
const UNTOUCHED = `type = 'person' AND name = ? AND specialty IS NULL AND practice_id IS NULL AND email IS NULL
  AND address IS NULL AND website IS NULL AND COALESCE(phones, '[]') = '[]'
  AND status IS NOT 'past' AND NOT COALESCE(is_primary, 0)
  AND NOT EXISTS (SELECT 1 FROM note_document WHERE id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM record_tag WHERE provider_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM recipient_document WHERE provider_id = provider.id)
  AND NOT EXISTS (SELECT 1 FROM timeline_entry_provider WHERE provider_id = provider.id)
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
  const [row] = await readRows<Pick<ProviderRow, "id">>(db, {
    sql: `SELECT id FROM provider WHERE id = ? AND deleted_at IS NULL AND ${UNTOUCHED}`,
    params: [person.id, person.name],
  });
  if (!row) return { ok: true };
  const removed = await removeProvider(db, person.id);
  return removed.ok ? { ok: true } : removed;
};
