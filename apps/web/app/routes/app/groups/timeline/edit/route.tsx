import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";
import type { MedicationRow } from "~/lib/medications/medications.sync";
import type { EntryRow } from "~/lib/timeline/timeline.sync";

import { useEffect, useMemo } from "react";
import { redirect } from "react-router";
import { EntryPeople } from "~/components/members/people";
import { QuickTags } from "~/components/tags";
import { KIND_META } from "~/lib/timeline/entryDisplay";
import { formString } from "~/lib/core/form";
import { getGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { medicationIdOf, medicationLabel } from "~/lib/medications/medicationEntries";
import { useLiveQuery } from "~/lib/sync";
import { medicationQuery, updateDose } from "~/lib/medications/medications.sync";
import {
  entryByIdQuery,
  liveEntryQuery,
  readRows,
  toTimelineEntry,
  updateEntry,
} from "~/lib/timeline/timeline.sync";
import { DoseForm } from "../DoseForm";
import { dosePatchFromForm } from "../doseFormData";
import { entryUpdateFromForm, parseUnits } from "../entryFormData";
import { EntryForm } from "../EntryForm";
import { entryLabel } from "~/lib/timeline/entryLabels";
import { Sheet } from "~/components/ui";
import { useCloseSheet, useTimelineOutlet } from "../sheet";
import { editSheetGuard } from "../sheetGuard";
import { canChangeEntry } from "@caretook/data/domain";

// Shared by web + native. `timeline/:entryId/edit`: a symptom's, vital's or
// dose's edit sheet, over the timeline. A note or event goes to its page; a
// medication change, a missing, deleted or other group's entry, or a viewer,
// lands on the timeline. A dose's or vital's people (`EntryPeople`) and the
// tags (`QuickTags`) sit under the form: each tap is its own local write,
// never part of Save.

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const [row] = await readRows<EntryRow>(db, entryByIdQuery(params.entryId));
  const entry = row ? toTimelineEntry(row) : null;
  const decision = editSheetGuard({
    groupId: group.id,
    entry,
    search: new URL(request.url).search,
    // Writers change any entry; an Easy helper only their own.
    canChange: !!entry && canChangeEntry({ role: group.role, userId: group.userId, entry }),
  });
  if ("redirect" in decision) throw redirect(decision.redirect);
  // A dose names its medication ("Removed medication" once it's deleted: the delete took its name).
  const medicationId = medicationIdOf(decision.sheet.entry);
  const [medication] = medicationId ? await readRows<MedicationRow>(db, medicationQuery(medicationId)) : [];
  return {
    ...decision.sheet,
    medicationName: medicationId
      ? medicationLabel(
          medication?.name || medication?.deleted_at
            ? { name: medication.name ?? "", strength: medication.strength, deletedAt: medication.deleted_at }
            : null,
        )
      : null,
  };
}

/** The same local write as before sheets had URLs; live queries show it, and PowerSync uploads it. */
export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ActionResult> {
  getGroup(context);
  const { db } = context.get(sessionContext);
  const form = await request.formData();
  // A dose is written through the medications module (its medication is fixed).
  const [row] = await readRows<EntryRow>(db, entryByIdQuery(params.entryId));
  if (row?.kind === "dose") {
    const result = await updateDose(db, params.entryId, dosePatchFromForm(form));
    return result.ok ? { ok: true } : result;
  }
  // The units the form displayed, so vitals convert back the way they were typed.
  const units = parseUnits(formString(form, "units"));
  return updateEntry(db, params.entryId, entryUpdateFromForm(form, units));
}

export default function EditEntrySheet({ loaderData, params }: Route.ComponentProps) {
  const { entry, medicationName } = loaderData;
  const { units } = useTimelineOutlet();
  const close = useCloseSheet();

  // Deleted on another device (or this one) while open: close, and show the timeline.
  // (`initial` must keep its identity across renders, or the hook resets on each one.)
  const initial = useMemo(() => [{ id: entry.id } as EntryRow], [entry.id]);
  const liveQuery = liveEntryQuery(entry.id, params.groupId);
  const live = useLiveQuery<EntryRow>(liveQuery.sql, liveQuery.params, initial);
  const gone = live.length === 0;
  // As it is now: whether a dose is given decides its roles. The loaded entry until the query answers.
  const now = useMemo(() => (live[0] && toTimelineEntry(live[0])) ?? entry, [live, entry]);
  useEffect(() => {
    if (gone) close();
  }, [gone, close]);

  return (
    <Sheet
      guardChanges
      isOpen={!gone}
      onOpenChange={(open) => !open && close()}
      title={`Edit ${KIND_META[entry.kind].label.toLowerCase()}`}
    >
      {/* The entry as it was when the sheet opened; a new entry is a new form. */}
      {entry.kind === "dose" ? (
        <DoseForm
          key={entry.id}
          entry={entry}
          medicationName={medicationName ?? ""}
          onDone={close}
          onCancel={close}
        />
      ) : (
        <EntryForm key={entry.id} entry={entry} units={units} onDone={close} onCancel={close} />
      )}
      {!gone && (entry.kind === "dose" || entry.kind === "vital") && (
        <div
          className="border-base-300 mt-4 border-t pt-4 empty:hidden"
          data-sheet-aside=""
          data-entry-edit-people=""
        >
          <EntryPeople key={entry.id} entry={now} />
        </div>
      )}
      {!gone && (
        <div className="border-base-300 mt-4 border-t pt-4" data-entry-edit-tags="">
          <QuickTags
            target="entry"
            recordId={entry.id}
            label={entryLabel(entry)}
            createdBy={entry.createdBy}
            max={null}
          />
        </div>
      )}
    </Sheet>
  );
}
