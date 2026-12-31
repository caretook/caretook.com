import type { LabResult } from "@caretook/data/schema";
import type { Filled } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { DeviceRow, timelineEntries } from "../sync/schema";
import type { OwnLabTest } from "./labTestPicks";
import type { LocalQuery } from "./timeline.sync";

import { labHistoryKey } from "@caretook/data/domain";
import { labResultZSchema } from "@caretook/data/schema";
import { useMemo } from "react";
import { parseJson } from "../core/json";
import { useLiveQuery } from "../sync/index";
import { fromLocalTimestamp, readRows } from "./timeline.sync";

// Lab results over time, from the device's copy: every result on the group's
// live lab reports, or one test's under any of its names (`labHistoryKey`),
// which SQL can't work out.

export type LabHistoryRow = Filled<
  DeviceRow<typeof timelineEntries, "id" | "occurred_at" | "time_zone" | "all_day" | "created_at">,
  "occurred_at"
> & { result: string };

/** A result and the report it's on. */
export type DatedLabResult = {
  entryId: string;
  occurredAt: string;
  timeZone: string;
  allDay: boolean;
  /** When the report was added (ISO 8601), which may be long after its day; missing when unknown. */
  createdAt?: string;
  result: LabResult;
};

/** Every result on the group's reports (not deleted), newest report first. */
export const labHistoryQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT e.id, e.occurred_at, e.time_zone, e.all_day, e.created_at, r.value AS result
        FROM timeline_entry e, json_each(e.details, '$.results') r
        WHERE e.group_id = ? AND e.kind = 'labResults' AND e.deleted_at IS NULL AND e.occurred_at IS NOT NULL
        ORDER BY e.occurred_at DESC, e.id DESC, r.key`,
  params: [groupId],
});

/** Every test's results, each with its report, in the rows' order; a result this build can't read is skipped. */
export const datedLabResults = (rows: readonly LabHistoryRow[]): DatedLabResult[] =>
  rows.flatMap((row) => {
    const { data: result } = labResultZSchema.safeParse(parseJson(row.result));
    if (!result) return [];
    return [
      {
        entryId: row.id,
        occurredAt: fromLocalTimestamp(row.occurred_at),
        timeZone: row.time_zone ?? "UTC",
        allDay: row.all_day === 1,
        ...(row.created_at ? { createdAt: fromLocalTimestamp(row.created_at) } : {}),
        result,
      },
    ];
  });

/** One test's results (`datedLabResults`) under any of its names, in the rows' order. */
export const labHistoryOf = (rows: readonly LabHistoryRow[], test: string): DatedLabResult[] => {
  const key = labHistoryKey(test);
  return datedLabResults(rows).filter(({ result }) => labHistoryKey(result.name) === key);
};

const NO_ROWS: LabHistoryRow[] = [];
/** The tests of the group's results, newest first, live: what a lab's name is suggested from (`labTestPicks`). */
export function useOwnLabTests(groupId: string): OwnLabTest[] {
  const query = labHistoryQuery(groupId);
  const rows = useLiveQuery<LabHistoryRow>(query.sql, query.params, NO_ROWS);
  return useMemo(() => datedLabResults(rows).map(({ result }) => result), [rows]);
}

/** A loader's first read, so the page renders complete before the live query takes over. */
export const loadLabHistoryRows = (db: SyncDb, groupId: string) =>
  readRows<LabHistoryRow>(db, labHistoryQuery(groupId));

/** One test's values, newest first, live. `initial` is a loader's `loadLabHistoryRows`. */
export function useLabHistory(groupId: string, test: string, initial: LabHistoryRow[]): DatedLabResult[] {
  const query = labHistoryQuery(groupId);
  const rows = useLiveQuery<LabHistoryRow>(query.sql, query.params, initial);
  return useMemo(() => labHistoryOf(rows, test), [rows, test]);
}
