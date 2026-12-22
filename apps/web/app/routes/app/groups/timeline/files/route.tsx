import type { Route } from "./+types/route";
import type { MedicationRow } from "~/lib/medications/medications.sync";

import { canChangeEntry, hasFilesSheet } from "@caretook/data/domain";
import { useEffect } from "react";
import { redirect, useLocation } from "react-router";
import { namedMedication } from "~/components/medications";
import { Sheet } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { useWords } from "~/lib/i18n/useWords";
import { medicationIdOf } from "~/lib/medications/medicationEntries";
import { medicationQuery } from "~/lib/medications/medications.sync";
import { entrySummary } from "~/lib/timeline/entryDisplay";
import { entrySql, readEntryRows } from "~/lib/timeline/entryPage.sync";
import { readRows, toTimelineEntry } from "~/lib/timeline/timeline.sync";
import { withoutSheetParams } from "~/lib/timeline/urls";
import { useLiveQuery } from "~/lib/sync";
import { EntryFiles } from "../../entry/EntryFiles";
import { useCloseSheet, useTimelineOutlet } from "../sheet";

// Shared by web + native. `timeline/:entryId/files`: the files of a symptom, vital or dose in
// a sheet over the timeline, headed as its row is, for any member (whoever the files' audience
// includes sees them); whoever may change the entry also adds. A missing,
// deleted or other group's entry, or any other kind, lands on the
// timeline; the sheet closes when the entry is deleted while it is open.

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const entryRows = await readEntryRows(db, params.entryId, group.id);
  if (!hasFilesSheet(entryRows[0]?.kind))
    throw redirect(appUrls.timeline(group.id, withoutSheetParams(new URL(request.url).search)));
  const entry = entryRows[0] && toTimelineEntry(entryRows[0]);
  const medicationId = entry && medicationIdOf(entry);
  const medicationRows = await readRows<MedicationRow>(db, medicationQuery(medicationId ?? ""));
  return { entryRows, medicationRows };
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function EntryFilesSheet({ loaderData, params }: Route.ComponentProps) {
  const group = useGroup();
  const close = useCloseSheet();
  const { search } = useLocation();
  const rows = useLiveQuery(entrySql, [params.entryId, group.id], loaderData.entryRows);
  const entry = rows[0] ? toTimelineEntry(rows[0]) : null;
  const medication = medicationQuery((entry && medicationIdOf(entry)) ?? "");
  const [medicationRow] = useLiveQuery<MedicationRow>(
    medication.sql,
    medication.params,
    loaderData.medicationRows,
  );
  const { units } = useTimelineOutlet();
  const words = useWords();
  const title = () => {
    if (!entry) return "";
    if (entry.kind === "dose") return namedMedication(medicationRow).name;
    const { heading, readings } = entrySummary(entry, units, words);
    return heading || readings.join(", ");
  };
  const gone = !entry;
  useEffect(() => {
    if (gone) close();
  }, [gone, close]);

  return (
    <Sheet isOpen={!gone} onOpenChange={(open) => !open && close()} title={title()}>
      {entry && hasFilesSheet(entry.kind) && (
        <EntryFiles
          bare
          owner={{ entryId: entry.id }}
          canAdd={canChangeEntry({ role: group.role, userId: group.userId, entry })}
          to={(id) => appUrls.timelineFile(group.id, entry.id, id, { search })}
        />
      )}
    </Sheet>
  );
}
