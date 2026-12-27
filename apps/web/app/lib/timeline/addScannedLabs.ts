import type { FileText } from "@caretook/data/domain";
import type { RecentAction } from "../app-shell/recentActions";
import type { SyncDb } from "../sync/index";
import type { LabSavePlan } from "./labScan";

import { scan } from "@caretook/data/i18n";
import { recordAction } from "../app-shell/recentActions";
import { removeEntries } from "../assistant/quickEntry.sync";
import { keepPdf, pdfSaid } from "../documents/keepPdf";
import { textOf } from "../i18n/text";
import { addLabReports, labsAddedText } from "./labReports.sync";

/**
 * Adds a scanned report's results (`planLabSave`, for a new entry) as Lab results entries: one, on the report's
 * day or `today`, or one for each date the page has. One action with its Undo takes them all back. `pdf`: the
 * file they were read from, where the person ticked to keep it: it goes to the newest report's Files.
 */
export async function addScannedLabs(
  db: SyncDb,
  groupId: string,
  plan: Extract<LabSavePlan, { mine: unknown }>,
  {
    timeZone,
    today,
    left,
    pdf,
    text,
    shown,
  }: {
    timeZone: string;
    today: string;
    left: number;
    pdf?: File;
    /** What was read of that file, to store beside it. */
    text?: FileText;
    /** The screen shows the Undo itself (a line in Jot), so there is no toast. */
    shown: (action: RecentAction) => void;
  },
): Promise<{ ok: true } | { failed: string }> {
  const said = textOf(scan);
  const first = { id: crypto.randomUUID(), day: plan.day ?? today, results: plan.mine };
  const reports = [first, ...plan.others.map((one) => ({ ...one, id: crypto.randomUUID() }))];
  const added = await addLabReports(db, { groupId, timeZone, reports });
  if (!added.ok) return { failed: said("kept" in added ? "labs.keptSome" : "review.refused") };
  const file = pdf && (await keepPdf(db, { groupId, entryId: first.id, file: pdf, text }));
  shown(
    recordAction({
      groupId,
      quiet: true,
      label: [
        labsAddedText({ added: plan.added, reports: reports.length > 1 ? reports.length : undefined, left }),
        ...pdfSaid(file),
      ].join(" · "),
      undo: async () => {
        const removed = await removeEntries(
          db,
          reports.map(({ id }) => id),
        );
        if (removed.ok) await file?.drop();
        return removed;
      },
    }),
  );
  return { ok: true };
}
