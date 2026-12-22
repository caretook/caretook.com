import type { MedicationType } from "@caretook/data/schema";
import type { EntryMedication } from "./medicationEntries";
import type { DeviceRow, medications } from "../sync/schema";
import type { EntryFilters, LocalQuery } from "../timeline/timeline.sync";

import { useCallback, useMemo } from "react";
import { useLiveRows } from "../sync/useLiveRows";
import { entryWindow, fromLocalTimestamp, historyWindow } from "../timeline/timeline.sync";
import { isMedicationType } from "./medicationList";

// Medications as the timeline needs them: the names behind its doses and
// changes, and the Dose sheet's choices. Local reads for `useLiveQuery` and
// loaders; the writes are `medications.ts`'s (`logDose`, `updateDose`).

export type EntryMedicationRow = DeviceRow<
  typeof medications,
  "id" | "name" | "strength" | "type" | "deleted_at"
>;

/**
 * The medications the timeline's doses and changes name, deleted ones too (a
 * dose keeps its medication's name): one query over the same window as the
 * entries, never one per row. With a `cutoff` that's the timeline's history
 * (`historyWindow`, which ends at now); without one, `entryWindow`.
 */
export const timelineMedicationsQuery = (
  groupId: string,
  filters: EntryFilters,
  limit: number,
  cutoff?: string,
  before?: string | null,
): LocalQuery => {
  const window = cutoff
    ? historyWindow(groupId, filters, limit, cutoff, before)
    : entryWindow(groupId, filters, limit);
  return {
    sql: `SELECT m.id, m.name, m.strength, m.type, m.deleted_at FROM medication m
          WHERE m.group_id = ?
            AND m.id IN (SELECT json_extract(details, '$.medicationId') ${window.sql})`,
    params: [groupId, ...window.params],
  };
};

export const toEntryMedication = (row: EntryMedicationRow): EntryMedication => ({
  id: row.id,
  name: row.name ?? "",
  strength: row.strength,
  type: isMedicationType(row.type) ? row.type : null,
  deletedAt: row.deleted_at ? fromLocalTimestamp(row.deleted_at) : null,
});

const NO_ROWS: EntryMedicationRow[] = [];

/**
 * A lookup by id for `withMedication`: null for one not on the device,
 * undefined while the rows are another query's (`fresh` is false), so it may
 * still be read. Each medication is the same object while the rows are.
 */
const useLookup = (rows: EntryMedicationRow[], fresh: boolean) => {
  const byId = useMemo(() => new Map(rows.map((row) => [row.id, toEntryMedication(row)])), [rows]);
  return useCallback(
    (medicationId: string) => byId.get(medicationId) ?? (fresh ? null : undefined),
    [byId, fresh],
  );
};

/**
 * The timeline's medications, live, by id (`timelineMedicationsQuery`), and
 * the rows behind them. `initial` is what to show until the query answers
 * (a kept window's rows when the timeline comes back to it; else none).
 */
export function useTimelineMedications(
  groupId: string,
  filters: EntryFilters,
  limit: number,
  cutoff?: string,
  initial: EntryMedicationRow[] = NO_ROWS,
  before?: string | null,
) {
  const query = timelineMedicationsQuery(groupId, filters, limit, cutoff, before);
  const { rows, fresh } = useLiveRows<EntryMedicationRow>(query.sql, query.params, initial);
  const medicationOf = useLookup(rows, fresh);
  return { medicationOf, rows };
}

/**
 * Every medication in the group, deleted ones too: the names behind doses
 * listed away from the timeline (an event's linked entries, the link pickers).
 * A group has few, so one query for them all.
 */
export const groupEntryMedicationsQuery = (groupId: string): LocalQuery => ({
  sql: "SELECT id, name, strength, type, deleted_at FROM medication WHERE group_id = ? ORDER BY id",
  params: [groupId],
});

/** `groupEntryMedicationsQuery`, live, as a lookup by id for `withMedication`. */
export function useGroupEntryMedications(groupId: string) {
  const query = groupEntryMedicationsQuery(groupId);
  const { rows, fresh } = useLiveRows<EntryMedicationRow>(query.sql, query.params, NO_ROWS);
  return useLookup(rows, fresh);
}

export type DoseChoiceRow = DeviceRow<typeof medications, "id" | "name" | "strength" | "dose" | "type"> & {
  last_given: string | null;
};

/** A current medication the Dose sheet offers, with the dose it defaults to. */
export type DoseChoice = {
  id: string;
  name: string;
  strength: string | null;
  dose: string | null;
  type: MedicationType | null;
};

/**
 * The group's current medications (not deleted) for the Dose sheet: the
 * most recently given first, then the ones never given, each by name. Each
 * medication's last given dose comes from one pass over the group's given
 * doses, never a pass per medication (B-313).
 */
export const doseChoicesQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT m.id, m.name, m.strength, m.dose, m.type, g.last_given
        FROM medication m
        LEFT JOIN (
          SELECT json_extract(e.details, '$.medicationId') AS medication_id, MAX(e.occurred_at) AS last_given
          FROM timeline_entry e
          WHERE e.group_id = ? AND e.kind = 'dose' AND e.deleted_at IS NULL
            AND json_extract(e.details, '$.status') = 'given'
          GROUP BY medication_id
        ) g ON g.medication_id = m.id
        WHERE m.group_id = ? AND m.deleted_at IS NULL AND m.status = 'current' AND m.name IS NOT NULL
        ORDER BY g.last_given IS NULL, g.last_given DESC, m.name COLLATE NOCASE, m.id`,
  params: [groupId, groupId],
});

export const toDoseChoices = (rows: DoseChoiceRow[]): DoseChoice[] =>
  rows.map((row) => ({
    id: row.id,
    name: row.name ?? "",
    strength: row.strength,
    dose: row.dose,
    type: isMedicationType(row.type) ? row.type : null,
  }));
