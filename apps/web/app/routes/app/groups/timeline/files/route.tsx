import type { Route } from "./+types/route";

import { canChangeEntry, canHaveFiles } from "@caretook/data/domain";
import { isSymptomDetails } from "@caretook/data/schema";
import { useEffect } from "react";
import { redirect, useLocation } from "react-router";
import { Sheet } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { entrySql, readEntryRows } from "~/lib/timeline/entryPage.sync";
import { toTimelineEntry } from "~/lib/timeline/timeline.sync";
import { withoutSheetParams } from "~/lib/timeline/urls";
import { useLiveQuery } from "~/lib/sync";
import { EntryFiles } from "../../entry/EntryFiles";
import { useCloseSheet } from "../sheet";

// Shared by web + native. `timeline/:entryId/files`: the files of a symptom in
// a sheet over the timeline, for any member (whoever the files' audience
// includes sees them); whoever may change the symptom also adds. A missing,
// deleted or other group's entry, or anything but a symptom, lands on the
// timeline; the sheet closes when the symptom is deleted while it is open.

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const entryRows = await readEntryRows(db, params.entryId, group.id);
  if (entryRows[0]?.kind !== "symptom")
    throw redirect(appUrls.timeline(group.id, withoutSheetParams(new URL(request.url).search)));
  return { entryRows };
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function SymptomFilesSheet({ loaderData, params }: Route.ComponentProps) {
  const group = useGroup();
  const close = useCloseSheet();
  const { search } = useLocation();
  const rows = useLiveQuery(entrySql, [params.entryId, group.id], loaderData.entryRows);
  const entry = rows[0] ? toTimelineEntry(rows[0]) : null;
  const gone = !entry;
  useEffect(() => {
    if (gone) close();
  }, [gone, close]);

  return (
    <Sheet isOpen={!gone} onOpenChange={(open) => !open && close()} title={symptomName(entry)}>
      {entry && canHaveFiles(entry.kind) && (
        <EntryFiles
          bare
          owner={{ entryId: entry.id }}
          canAdd={canChangeEntry({ role: group.role, userId: group.userId, entry })}
          to={(id) => appUrls.symptomFile(group.id, entry.id, id, { search })}
        />
      )}
    </Sheet>
  );
}

const symptomName = (entry: ReturnType<typeof toTimelineEntry> | null) =>
  (entry && isSymptomDetails(entry.details) && entry.details.name) || "";
