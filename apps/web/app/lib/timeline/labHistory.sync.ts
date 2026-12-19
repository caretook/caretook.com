import type { LabResult } from "@caretook/data/schema";
import type { Filled } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { DeviceRow, timelineEntries } from "../sync/schema";
import type { LocalQuery } from "./timeline.sync";

import { labResultZSchema, labTestKey } from "@caretook/data/schema";
import { useMemo } from "react";
import { useLiveQuery } from "../sync/index";
import { fromLocalTimestamp, readRows } from "./timeline.sync";

// One lab test's values over time, from the device's copy: every result on the
// group's live lab reports, kept by the test's key (`labTestKey`), which SQL
// can't work out.

export type LabHistoryRow = Filled<
  DeviceRow<typeof timelineEntries, "id" | "occurred_at" | "time_zone" | "all_day">,
  "occurred_at"
> & { result: string };

/** A result and the report it's on. */
export type DatedLabResult = {
  entryId: string;
  occurredAt: string;
  timeZone: string;
  allDay: boolean;
  result: LabResult;
};

/** Every result on the group's reports (not deleted), newest report first. */
export const labHistoryQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT e.id, e.occurred_at, e.time_zone, e.all_day, r.value AS result
        FROM timeline_entry e, json_each(e.details, '$.results') r
        WHERE e.group_id = ? AND e.kind = 'labResults' AND e.deleted_at IS NULL AND e.occurred_at IS NOT NULL
        ORDER BY e.occurred_at DESC, e.id DESC, r.key`,
  params: [groupId],
});

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** The rows of `test`, in their order; a result this build can't read is skipped. */
export const labHistoryOf = (rows: LabHistoryRow[], test: string): DatedLabResult[] => {
  const key = labTestKey(test);
  return rows.flatMap((row) => {
    const { data: result } = labResultZSchema.safeParse(parse(row.result));
    if (!result || labTestKey(result.name) !== key) return [];
    return [
      {
        entryId: row.id,
        occurredAt: fromLocalTimestamp(row.occurred_at),
        timeZone: row.time_zone ?? "UTC",
        allDay: row.all_day === 1,
        result,
      },
    ];
  });
};

/** A loader's first read, so the page renders complete before the live query takes over. */
export const loadLabHistoryRows = (db: SyncDb, groupId: string) =>
  readRows<LabHistoryRow>(db, labHistoryQuery(groupId));

/** One test's values, newest first, live. `initial` is a loader's `loadLabHistoryRows`. */
export function useLabHistory(groupId: string, test: string, initial: LabHistoryRow[]): DatedLabResult[] {
  const query = labHistoryQuery(groupId);
  const rows = useLiveQuery<LabHistoryRow>(query.sql, query.params, initial);
  return useMemo(() => labHistoryOf(rows, test), [rows, test]);
}
