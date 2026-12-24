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

/**
 * Add each report as a Lab results entry, all day on its day, written as the entry's own page writes one.
 * All or none: when one is refused, those written are removed and the refusal is returned.
 */
export const addLabReports = async (
  db: SyncDb,
  { groupId, timeZone, reports }: { groupId: string; timeZone: string; reports: readonly LabReport[] },
): Promise<ActionResult> => {
  const written: string[] = [];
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
    if (!saved.ok) {
      if (written.length) await removeEntries(db, written);
      return saved;
    }
  }
  return { ok: true };
};
