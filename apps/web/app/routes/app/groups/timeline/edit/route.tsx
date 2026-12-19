import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";
import type { MedicationRow } from "~/lib/medications/medications.sync";
import type { EntryRow } from "~/lib/timeline/timeline.sync";

import { useEffect, useMemo } from "react";
import { redirect, useLocation } from "react-router";
import { MEDICATION_TYPES } from "@caretook/data/domain";
import type { NamedMedication } from "~/components/medications";
import { EntryPeople } from "~/components/members/people";
import { QuickTags } from "~/components/tags";
import { timelineForms } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";
import { formString } from "~/lib/core/form";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { appUrls } from "~/lib/app-shell/appUrls";
import { EntryFiles } from "../../entry/EntryFiles";
import { changedPrior, recordEdit } from "~/lib/app-shell/editUndo";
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
import { canChangeEntry, canHaveFiles } from "@caretook/data/domain";
import { isSymptomDetails } from "@caretook/data/schema";

// Shared by web + native. `timeline/:entryId/edit`: a symptom's, vital's,
// nutrition entry's or dose's edit sheet, over the timeline. A note or event goes to its page; a
// medication change, a missing, deleted or other group's entry, or a viewer,
// lands on the timeline. A dose's, vital's or nutrition entry's people (`EntryPeople`) and the
// tags (`QuickTags`) sit under the form: each tap is its own local write,
// never part of Save. A symptom's files (`EntryFiles`) sit there too, each
// opening over the timeline. A symptom's or vital's save offers Undo (`recordEdit`).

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
  const [medicationRow] = medicationId
    ? await readRows<MedicationRow>(db, medicationQuery(medicationId))
    : [];
  // Read only by the Dose sheet.
  return { ...decision.sheet, medication: namedMedication(medicationRow) };
}

/** A dose's medication as its sheet names it; `row` is missing when it isn't on the device. */
function namedMedication(row: MedicationRow | undefined): NamedMedication {
  const removed = !!row?.deleted_at;
  return {
    id: row?.id ?? null,
    name: medicationLabel(
      row?.name || removed
        ? { name: row?.name ?? "", strength: row?.strength ?? null, deletedAt: row?.deleted_at }
        : null,
    ),
    type: MEDICATION_TYPES.find((type) => type === row?.type) ?? null,
    stopped: row?.status === "completed" || row?.status === "discontinued",
    removed,
  };
}

/** The same local write as before sheets had URLs; live queries show it, and PowerSync uploads it. */
export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ActionResult> {
  const group = getGroup(context);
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
  const patch = entryUpdateFromForm(form, units);
  const result = await updateEntry(db, params.entryId, patch);
  const before = result.ok && row ? toTimelineEntry(row) : null;
  if (!before) return result;
  // Save writes the device's zone; on an entry from another zone that alone is
  // no change of the writer's, so a save changing nothing else records nothing.
  // With a real change, Undo puts the zone back too.
  if (Object.keys(changedPrior(before, patch)).every((field) => field === "timeZone")) return result;
  // Undo writes the changed fields back through the same save (a visit stays as it is in its series).
  const [savedRow] = await readRows<EntryRow>(db, entryByIdQuery(params.entryId));
  const saved = (savedRow && toTimelineEntry(savedRow)) ?? before;
  recordEdit({
    groupId: group.id,
    // A symptom by its name; anything else by its label ("vital at 9:30 AM").
    name: (isSymptomDetails(saved.details) && saved.details.name) || entryLabel(saved),
    key: `timeline_entry:${params.entryId}`,
    before,
    after: patch,
    write: (prior) => updateEntry(db, params.entryId, prior),
  });
  return result;
}

export default function EditEntrySheet({ loaderData, params }: Route.ComponentProps) {
  const { entry, medication } = loaderData;
  const { units } = useTimelineOutlet();
  const t = useText(timelineForms);
  const close = useCloseSheet();
  const group = useGroup();
  const { search } = useLocation();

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
      title={
        entry.kind === "dose"
          ? t("titles.editDose")
          : entry.kind === "vital"
            ? t("titles.editVital")
            : entry.kind === "nutrition"
              ? t("titles.editNutrition")
              : t("titles.editSymptom")
      }
    >
      {/* The entry as it was when the sheet opened; a new entry is a new form. */}
      {entry.kind === "dose" ? (
        <DoseForm key={entry.id} entry={entry} medication={medication} onDone={close} onCancel={close} />
      ) : (
        <EntryForm key={entry.id} entry={entry} units={units} onDone={close} onCancel={close} />
      )}
      {!gone && (entry.kind === "dose" || entry.kind === "vital" || entry.kind === "nutrition") && (
        <div className="mt-4 empty:hidden" data-sheet-aside="" data-entry-edit-people="">
          <EntryPeople key={entry.id} entry={now} />
        </div>
      )}
      {!gone && canHaveFiles(entry.kind) && (
        <div className="mt-4 empty:hidden" data-sheet-aside="" data-entry-edit-files="">
          <EntryFiles
            look="sheet"
            key={entry.id}
            entryId={entry.id}
            canAdd={canChangeEntry({ role: group.role, userId: group.userId, entry: now })}
            to={(id) => appUrls.symptomFile(group.id, entry.id, id, { search })}
          />
        </div>
      )}
      {!gone && (
        <div className="mt-4" data-entry-edit-tags="">
          <QuickTags
            look="row"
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
