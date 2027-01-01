import type { LabResult } from "@caretook/data/schema";
import type { ActionResult } from "../core/api";
import type { SyncDb } from "../sync/index";

import { dayStart } from "@caretook/data/domain";
import { scan } from "@caretook/data/i18n";
import { removeEntries } from "../assistant/quickEntry.sync";
import { textOf } from "../i18n/text";
import { materializeLiveEntry } from "../live-notes/liveEntry.sync";
import { datedLabResults, loadLabHistoryRows } from "./labHistory.sync";
import { labsOnDays } from "./labScan";
import { dayKeyIn } from "./timelineDays";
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

/**
 * The group's values as "already here" asks for them, each test on each day it has one, as a scan's review opens:
 * a report scanned twice must not double the history. `except`: the entry in hand, whose own values are its own.
 */
export const labsHere = async (db: SyncDb, groupId: string, except?: string) =>
  labsOnDays(
    datedLabResults(await loadLabHistoryRows(db, groupId))
      .filter(({ entryId }) => entryId !== except)
      .map(({ result, occurredAt, timeZone }) => ({
        name: result.name,
        day: dayKeyIn(occurredAt, timeZone),
      })),
  );

/**
 * What a save of scanned results did, for its Undo: "12 results added", across how many reports where a page had
 * several dates, and the rows in doubt left unticked, which aren't dropped without a word.
 */
export const labsAddedText = ({
  added,
  reports,
  left,
}: {
  added: number;
  reports?: number;
  left: number;
}) => {
  const said = textOf(scan);
  return [
    reports
      ? said("labs.addedAcross", { count: reports, values: added })
      : said("labs.added", { count: added }),
    ...(left ? [said("labs.notAdded", { count: left })] : []),
  ].join(" · ");
};
