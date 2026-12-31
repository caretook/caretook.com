import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";
import type { StatusIntent } from "~/lib/medications/medicationStatusForm";
import type { MedicationRow, RecipientRow } from "~/lib/medications/medications.sync";

import { medicationPages } from "@caretook/data/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { redirect, useLocation } from "react-router";
import { MedicationStatusActions } from "~/components/medications";
import { Sheet } from "~/components/ui";
import { resumeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { getGroup } from "~/lib/app-shell/group";
import { recordEdit } from "~/lib/app-shell/editUndo";
import { keepUnits } from "~/lib/core/keepUnits";
import {
  editMedicationGuard,
  medicationSheetPart,
  openedFromJot,
  sheetTab,
} from "~/lib/medications/medicationSheets";
import { endAddUndo } from "~/lib/medications/addUndo";
import { deleteMedication } from "~/lib/medications/deleteMedication";
import { statusRequestFromForm } from "~/lib/medications/medicationStatusForm";
import { sessionContext } from "~/lib/auth/session";
import { useText } from "~/lib/i18n/useText";
import { useZoneNote } from "~/lib/profiles/useZoneNote";
import { useLiveQuery } from "~/lib/sync";
import {
  changeMedicationStatus,
  medicationQuery,
  recipientQuery,
  toMedication,
  updateMedication,
} from "~/lib/medications/medications.sync";
import {
  checkMedicationConditions,
  loadMedicationConditions,
  setMedicationConditions,
} from "~/lib/profiles/medicationConditions.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { loadIntervalAnchors } from "~/lib/medications/dueDoses.sync";
import { MedicationForm } from "~/components/medications";
import { MedicationTags } from "../MedicationTags";
import { issuesForSlotRows, medicationFromForm } from "~/lib/medications/medicationFormData";
import { loadFormSources, useMedicationFormSources } from "~/lib/medications/medicationFormSources";
import { useCloseMedicationSheet } from "../medicationSheet";
import { medicationTitle } from "@caretook/data/schema";

// Shared by web + native. `medications/<tab>/:medicationId/edit`: the edit
// sheet, over Schedule or the list (opened from a tab or from the
// medication's page, over the list, which it goes back to; its empty sections'
// Add opens it at their fields), with its Tags,
// the status actions (Mark completed, Discontinue, Restart) and Delete. A viewer, and a
// medication that's missing, deleted or in another group, land on the tab.
// A save offers Undo (`recordEdit`).

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const medicationRows = await readRows<MedicationRow>(db, medicationQuery(params.medicationId));
  const url = new URL(request.url);
  const decision = editMedicationGuard({
    groupId: group.id,
    tab: sheetTab(group.id, url.pathname),
    search: url.search,
    canWrite: group.canWrite,
    medication: medicationRows[0] ? toMedication(medicationRows[0]) : null,
  });
  if ("redirect" in decision) throw redirect(decision.redirect);
  const [sources, [recipient], linked, intervalAnchors] = await Promise.all([
    loadFormSources(db, group.id),
    readRows<RecipientRow>(db, recipientQuery(group.id)),
    loadMedicationConditions(db, params.medicationId),
    // Every few hours' Next dose at starts from its last due time or answer.
    loadIntervalAnchors(db, group.id, params.medicationId),
  ]);
  return {
    medication: decision.sheet,
    medicationRows,
    ...sources,
    // What it's for as the sheet opens (the For field's chips).
    conditionIds: linked.map((c) => c.id),
    recipientTimeZone: recipient?.time_zone ?? null,
    intervalAnchors,
  };
}

/** What a medication's edit Undo puts back: the form's fields and the conditions it's for. */
type MedicationEditFields = Parameters<typeof updateMedication>[2] & { conditionIds: string[] };

/**
 * Local writes: the edit (with its change entry, when a tracked field
 * changed) and the conditions it's for (checked first, so a refusal saves
 * nothing), a status action, or Delete. The list's live query shows them,
 * and PowerSync uploads them.
 */
export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ActionResult> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const form = await request.formData();
  const status = statusRequestFromForm(form);
  if (status?.intent === "remove") return deleteMedication(db, params.medicationId);
  if (status) {
    const changed = await changeMedicationStatus(db, params.medicationId, status.change);
    if (changed.ok) endAddUndo(group.id, params.medicationId);
    return changed;
  }
  // The stored schedule: an interval's own amount has no field and is kept.
  const [row] = await readRows<MedicationRow>(db, medicationQuery(params.medicationId));
  const { input, added, slotRows, conditionIds } = medicationFromForm(
    form,
    row ? toMedication(row)?.schedule : undefined,
  );
  const badConditions = await checkMedicationConditions(db, group.id, conditionIds);
  if (badConditions) return badConditions;
  // What it was for before the save, for Undo (by id, sorted: the order chosen doesn't matter).
  const priorConditionIds = (await loadMedicationConditions(db, params.medicationId)).map((c) => c.id).sort();
  const result = await updateMedication(db, params.medicationId, input, added);
  if (!result.ok) return { ...result, issues: issuesForSlotRows(result.issues, slotRows) };
  const linked = await setMedicationConditions(db, params.medicationId, conditionIds);
  const before = row && toMedication(row);
  const [savedRow] = await readRows<MedicationRow>(db, medicationQuery(params.medicationId));
  const saved = savedRow && toMedication(savedRow);
  if (before && saved && before.updatedAt !== saved.updatedAt) endAddUndo(group.id, params.medicationId);
  if (linked.ok && before && saved)
    recordEdit<MedicationEditFields>({
      groupId: group.id,
      name: saved.name,
      key: `medication:${params.medicationId}`,
      before: { ...before, conditionIds: priorConditionIds },
      // The form's fields as stored (the schedule as checked, a provider added with it by its id),
      // and the conditions it's for, which Undo puts back with them.
      after: {
        ...(Object.fromEntries(
          Object.keys(input).map((key) => [key, saved[key as keyof typeof input]]),
        ) as typeof input),
        // Its strength is its ingredients', whichever the form posted: two saves under one Undo go back to the first's.
        strength: undefined,
        ingredients: saved.ingredients,
        conditionIds: [...new Set(conditionIds.filter(Boolean))].sort(),
      },
      // An ordinary edit, with its change entry (an old medication's missing type may come back),
      // then the condition links, each only when the save changed it.
      write: async ({ conditionIds: priorIds, ...prior }) => {
        if (Object.keys(prior).length) {
          const reverted = await updateMedication(db, params.medicationId, prior, {}, !result.tookRefillBack);
          if (!reverted.ok) return reverted;
        }
        return priorIds ? setMedicationConditions(db, params.medicationId, priorIds) : { ok: true };
      },
    });
  return linked;
}

/**
 * The sheet closes on a save or a delete, so its loader doesn't run again
 * (after a delete it would find the medication gone and redirect as well).
 */
export { shouldRevalidate } from "~/lib/core/revalidate";

export default function EditMedicationSheet({ loaderData, params }: Route.ComponentProps) {
  const t = useText(medicationPages);
  const close = useCloseMedicationSheet();
  const { state } = useLocation() as { state: unknown };
  const { providers, names, passes, conditions } = useMedicationFormSources(params.groupId, loaderData);

  // Opened from Jot's line ("More options"), which was left for it: Jot comes back however the sheet closes, once
  // the page under is there.
  const [fromJot] = useState(() => openedFromJot(state));
  const back = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (!fromJot) return;
    clearTimeout(back.current);
    return () => {
      back.current = setTimeout(resumeQuickEntry);
    };
  }, [fromJot]);

  // Live, so the status shown follows a change made here or on another device.
  const query = medicationQuery(params.medicationId);
  const rows = useLiveQuery<MedicationRow>(query.sql, query.params, loaderData.medicationRows);
  const live = rows[0] ? toMedication(rows[0]) : null;
  const gone = !live || !!live.deletedAt;
  const medication = live && !gone ? live : loaderData.medication;

  // Deleted (here or elsewhere): the page it may have come from is gone too, so the tab underneath.
  useEffect(() => {
    if (gone) close(true);
  }, [gone, close]);

  // A status change is a save of its own: the sheet closes, back where it came from.
  const statusDone = useCallback((intent: StatusIntent) => close(intent === "remove"), [close]);

  const zoneNote = useZoneNote(loaderData.recipientTimeZone);

  return (
    <Sheet
      guardChanges={!gone}
      isOpen
      onOpenChange={(open) => !open && close()}
      title={t("edit", { medication: keepUnits(medicationTitle(loaderData.medication, { bare: true })) })}
    >
      <MedicationForm
        key={loaderData.medication.id}
        medication={loaderData.medication}
        providers={providers}
        passes={passes}
        names={names}
        conditions={conditions}
        conditionIds={loaderData.conditionIds}
        zoneNote={zoneNote}
        intervalAnchors={loaderData.intervalAnchors}
        startAt={medicationSheetPart(state)}
        onDone={() => close()}
        onCancel={() => close()}
      />
      {!gone && <MedicationTags medication={medication} />}
      <div className="mt-3">
        <MedicationStatusActions
          medication={medication}
          recipientTimeZone={loaderData.recipientTimeZone}
          layout="buttons"
          onDone={statusDone}
        />
      </div>
    </Sheet>
  );
}
