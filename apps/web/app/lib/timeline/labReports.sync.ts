import type { LabResult } from "@caretook/data/schema";
import type { ActionResult } from "../core/api";
import type { SyncDb } from "../sync/index";

import { dayStart } from "@caretook/data/domain";
import { removeEntries } from "../assistant/quickEntry.sync";
import { materializeLiveEntry } from "../live-notes/liveEntry.sync";
import { updateEntry } from "./timeline.sync";

// Lab reports written whole, a Lab results entry each: a scanned page with several dates is a report a date.

/** A report to add: the entry's id (made by the caller, who may undo it), its day and its values. */
export type LabReport = { id: string; day: string; results: readonly LabResult[] };

/** A refusal after which some of the reports stay written: the removal of what was written was refused too. */
export type LabReportsKept = Extract<ActionResult, { ok: false }> & { kept: readonly string[] };

/**
 * Add each report as a Lab results entry, all day on its day, written as the entry's own page writes one.
 * All or none: when one is refused, or its write throws, those written are removed and the refusal is returned.
 * Where that removal is refused too, the refusal names the entries that stay (`kept`), so nobody is told that
 * nothing was added.
 */
export const addLabReports = async (
  db: SyncDb,
  { groupId, timeZone, reports }: { groupId: string; timeZone: string; reports: readonly LabReport[] },
  refusal: Extract<ActionResult, { ok: false }> = { ok: false, error: "", issues: [] },
): Promise<ActionResult | LabReportsKept> => {
  const written: string[] = [];
  const write = async (): Promise<ActionResult> => {
    for (const { id, day, results } of reports) {
      let saved = await materializeLiveEntry(db, {
        id,
        groupId,
        kind: "labResults",
        title: null,
        occurredAt: new Date(dayStart(day, timeZone)).toISOString(),
        timeZone,
        allDay: true,
      });
      if (saved.ok) {
        written.push(id);
        saved = await updateEntry(db, id, { details: { results: [...results] } }, { detach: true });
      }
      if (!saved.ok) return saved;
    }
    return { ok: true };
  };
  const saved = await write().catch((): ActionResult => refusal);
  if (saved.ok || !written.length) return saved;
  const removed = await removeEntries(db, written).catch((): ActionResult => refusal);
  return removed.ok ? saved : { ...saved, kept: written };
};
