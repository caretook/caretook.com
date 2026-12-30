import type { MedicationIngredients, MedicationType } from "@caretook/data/schema";
import type { EntryMedication } from "./medicationEntries";
import type { Computed } from "../sync/deviceRow";
import type { DeviceRow, medications } from "../sync/schema";
import type { EntryFilters, LocalQuery } from "../timeline/timeline.sync";

import { parseIngredients, toldApart } from "@caretook/data/schema";
import { activeWords } from "../i18n/useWords";
import { useCallback, useMemo } from "react";
import { useLiveRows } from "../sync/useLiveRows";
import { entryWindow, fromLocalTimestamp, historyWindow } from "../timeline/timeline.sync";
import { isMedicationType } from "./medicationList";

// Medications as the timeline needs them: the names behind its doses and
// changes, and the Dose sheet's choices. Local reads for `useLiveQuery` and
// loaders; the writes are `medications.ts`'s (`logDose`, `updateDose`).

export type EntryMedicationRow = DeviceRow<
  typeof medications,
  "id" | "name" | "ingredients" | "type" | "deleted_at"
>;

/** One the timeline's window names: `held` is 0 for one that isn't on the device. */
export type TimelineMedicationRow = EntryMedicationRow & Computed<{ held: number }>;

/**
 * The medications the timeline's doses and changes name, deleted ones too (a
 * dose keeps its medication's name), and a row for one that isn't on the
 * device (`held` 0), so an id with no row is one this answer came too early
 * for: one query over the same window as the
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
    // Never `AS id`: the window's `ORDER BY … id` would then sort by it, and its limit pick other entries.
    sql: `SELECT named.medication_id AS id, m.name, m.ingredients, m.type, m.deleted_at, m.id IS NOT NULL AS held
          FROM (SELECT json_extract(details, '$.medicationId') AS medication_id ${window.sql}) named
          LEFT JOIN medication m ON m.id = named.medication_id AND m.group_id = ?
          WHERE named.medication_id IS NOT NULL
          GROUP BY named.medication_id`,
    params: [...window.params, groupId],
  };
};

export const toEntryMedication = (row: EntryMedicationRow): EntryMedication => ({
  id: row.id,
  name: row.name ?? "",
  ingredients: parseIngredients(row.ingredients),
  type: isMedicationType(row.type) ? row.type : null,
  deletedAt: row.deleted_at ? fromLocalTimestamp(row.deleted_at) : null,
});

const NO_TIMELINE_ROWS: TimelineMedicationRow[] = [];
const NO_ROWS: EntryMedicationRow[] = [];

/**
 * `timelineMedicationsQuery`'s rows as a lookup by id for `withMedication`:
 * null for one not on the device, undefined for one the rows don't have. The
 * entries and their medications are two watches, so a new dose can show a
 * frame before the answer that has its medication: that one may still be read.
 */
export const timelineMedicationLookup = (rows: TimelineMedicationRow[]) => {
  const byId = new Map(rows.map((row) => [row.id, row.held ? toEntryMedication(row) : null]));
  return (medicationId: string) => byId.get(medicationId);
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
  initial: TimelineMedicationRow[] = NO_TIMELINE_ROWS,
  before?: string | null,
) {
  const query = timelineMedicationsQuery(groupId, filters, limit, cutoff, before);
  const { rows } = useLiveRows<TimelineMedicationRow>(query.sql, query.params, initial);
  // Each medication is the same object while the rows are.
  const medicationOf = useMemo(() => timelineMedicationLookup(rows), [rows]);
  return { medicationOf, rows };
}

/**
 * Every medication in the group, deleted ones too: the names behind doses
 * listed away from the timeline (an event's linked entries, the link pickers).
 * A group has few, so one query for them all.
 */
export const groupEntryMedicationsQuery = (groupId: string): LocalQuery => ({
  sql: "SELECT id, name, ingredients, type, deleted_at FROM medication WHERE group_id = ? ORDER BY id",
  params: [groupId],
});

/**
 * `groupEntryMedicationsQuery`, live, as a lookup by id for `withMedication`:
 * null for one not on the device, undefined until the query answers.
 */
export function useGroupEntryMedications(groupId: string) {
  const query = groupEntryMedicationsQuery(groupId);
  const { rows, fresh } = useLiveRows<EntryMedicationRow>(query.sql, query.params, NO_ROWS);
  const byId = useMemo(() => new Map(rows.map((row) => [row.id, toEntryMedication(row)])), [rows]);
  return useCallback(
    (medicationId: string) => byId.get(medicationId) ?? (fresh ? null : undefined),
    [byId, fresh],
  );
}

export type DoseChoiceRow = DeviceRow<typeof medications, "id" | "name" | "ingredients" | "dose" | "type"> & {
  last_given: string | null;
};

/** A current medication the Dose sheet offers, with the dose it defaults to. */
export type DoseChoice = {
  id: string;
  name: string;
  ingredients: MedicationIngredients | null;
  dose: string | null;
  type: MedicationType | null;
  /** What tells it from another choice of the same short name (`toldApart`). */
  apart?: string | null;
};

/**
 * The group's current medications (not deleted) for the Dose sheet: the
 * most recently given first, then the ones never given, each by name. Each
 * medication's last given dose comes from one pass over the group's given
 * doses, never a pass per medication (B-313).
 */
export const doseChoicesQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT m.id, m.name, m.ingredients, m.dose, m.type, g.last_given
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
  toldApart(
    rows.map((row) => ({
      id: row.id,
      name: row.name ?? "",
      ingredients: parseIngredients(row.ingredients),
      dose: row.dose,
      type: isMedicationType(row.type) ? row.type : null,
    })),
    activeWords(),
  );
