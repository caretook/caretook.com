import type { Route } from "./+types/route";
import type { Marking } from "~/components/medications";
import type { ActionResult } from "~/lib/core/api";
import type { DoseChoiceRow } from "~/lib/medications/medicationTimeline.sync";
import type { MedicationNameRow } from "~/lib/medications/medications.sync";

import { useCallback, useMemo, useState } from "react";
import { redirect, useLocation } from "react-router";
import { startAtFrom } from "~/lib/timeline/urls";
import { dayInZone } from "@caretook/data/domain";
import { timelineForms } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";
import { activeWords, useWords } from "~/lib/i18n/useWords";
import { textOf } from "~/lib/i18n/text";
import { MarkDoseDialog, offerUndoToast, PassCard, PassUndoStatus } from "~/components/medications";
import { EmptyState, Sheet } from "~/components/ui";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { useCachedSettings } from "~/lib/app-shell/me";
import { useEasyMode } from "~/lib/assistant/useEasyMode";
import { doseDraftFrom } from "~/lib/assistant/quickEntryDraft";
import { sessionContext } from "~/lib/auth/session";
import { loadDueDoses, toDueDoses, toDueDosesInput, useDueDoses } from "~/lib/medications/dueDoses.sync";
import { offerAddedNotice } from "~/lib/medications/addedNotice";
import { doseUndoLabel, otherDayUndoLabel, tapRefusedText } from "~/lib/medications/passUndo";
import {
  logDose,
  logDoseOfNewMedication,
  logDoses,
  medicationNamesQuery,
} from "~/lib/medications/medications.sync";
import { toPasses } from "~/lib/medications/medicationPasses.sync";
import { saveHeldTags } from "~/lib/tags/saveHeldTags";
import { refuse } from "~/lib/core/api";
import { formString } from "~/lib/core/form";
import { doseChoicesQuery, toDoseChoices } from "~/lib/medications/medicationTimeline.sync";
import { loadMemberRows, useMemberNames } from "~/lib/care-groups/memberNames.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import {
  asNeededDosesFromForm,
  asNeededPassOf,
  doseFromForm,
  doseSheetOptions,
  doseSheetRounds,
  doseSheetWarnings,
  NEW_MEDICATION_OPTION,
  quickAddFromForm,
  sheetDose,
} from "../doseFormData";
import { DoseForm } from "../DoseForm";
import { attachEntryFile } from "../FailedFiles";
import { takeFiles } from "../pickedFiles";
import { doseSheetHome } from "~/lib/medications/medicationSheets";
import { useCloseSheet } from "../sheet";
import { newDoseGuard } from "../sheetGuard";
import type { AsNeededRound, DuePass, PlannedDose } from "@caretook/data/schema";
import { asNeededRounds, isAsNeededRound } from "@caretook/data/schema";

// Shared by web + native. `timeline/new/dose` (`?medication=<id>&slot=08:00`
// starts on that medication, for that slot; `?at=<ISO>` at that time): the Dose sheet, over the
// timeline. It shows the rounds due now first (`?pass=<id>` puts that pass's
// round of today that matters now first, whatever its state), each with Given all and each
// medication's Given, Skipped and Refused; then the form, offering the other
// slots due now, each as-needed Med time (one dose of each of its medications
// at the form's time; `?pass=<id>` of one starts the form on it), then the
// group's current medications (the most recently
// given first), and asking before logging a second dose for a slot or one
// past an as-needed maximum. Its last choice, "+ New medication", adds a
// medication (name, dose and type) with the dose; with no current
// medications that's the form. In easy mode the form starts with no
// medication picked (unless the address names one) and the only round above
// it is the one asked for: on a card one tap logs, so the other rounds' doses
// are choices in the form. A viewer lands on the timeline. The
// Medications list mounts it too (`medications/list/dose`, its Log), over
// the list, which it then closes and sends a viewer back to.

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const [choiceRows, due, names, memberRows] = await Promise.all([
    readRows<DoseChoiceRow>(db, doseChoicesQuery(params.groupId)),
    loadDueDoses(db, params.groupId),
    readRows<MedicationNameRow>(db, medicationNamesQuery(params.groupId)),
    loadMemberRows(db, params.groupId),
  ]);
  const choices = toDoseChoices(choiceRows);
  const url = new URL(request.url);
  const decision = newDoseGuard({
    groupId: group.id,
    search: url.search,
    canLog: group.canLog,
    choiceIds: choices.map((c) => c.id),
    home: doseSheetHome(group.id, url.pathname, url.search),
  });
  if ("redirect" in decision) throw redirect(decision.redirect);
  return { choices, due, names, memberRows, ...decision.sheet };
}

/**
 * A local write; live queries show it at once, and PowerSync uploads it. A
 * new medication is written with its dose in one transaction, and offers
 * the "Added … · Add details" notice for when the sheet has closed. The form's
 * tags go on the dose, or on each dose of a round (`saveHeldTags`), and the files
 * picked with one dose on it (`attachEntryFile`), as a symptom's do. A dose or a
 * dose for another day's slot than the one chosen goes to that one, and says so (`sheetDose`). A dose or a
 * round offers Undo as the Schedule tab's one tap does (`offerUndoToast`),
 * wherever the sheet was opened; a new medication's dose has its notice instead.
 */
export async function clientAction({ request, context }: Route.ClientActionArgs): Promise<ActionResult> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const form = await request.formData();
  const files = takeFiles(formString(form, "pickedFiles"));
  // An as-needed Med time: one dose of each of its current medications, as one round.
  const asked = asNeededPassOf(formString(form, "medicationId"));
  if (asked) {
    const rows = await loadDueDoses(db, group.id);
    const rounds = asNeededRounds(toDueDoses(rows, new Date()), toPasses(rows.passes));
    const doses = asNeededDosesFromForm(form, rounds) ?? [];
    if (!doses.length) return refuse(textOf(timelineForms)("dose.emptyRound"));
    const result = await logDoses(db, group.id, doses);
    if (!result.ok) return result;
    await saveHeldTags(db, group.id, "entry", result.ids, form);
    const name = rounds.find((r) => r.passId === asked)!.name;
    offerUndoToast(group.id, doseUndoLabel(name, doseFromForm(form).status, activeWords()), result.ids);
    return { ok: true };
  }
  const quickAdd = quickAddFromForm(form);
  if (!quickAdd) {
    const typed = doseFromForm(form);
    const at = typed.occurredAt ? new Date(typed.occurredAt) : new Date();
    const input = toDueDosesInput(await loadDueDoses(db, group.id, at), at);
    const read = sheetDose(typed, input, input.passes);
    const day = dayInZone(at, input.timeZone);
    if (!read.ok) return refuse(tapRefusedText(read.tap, read.slot, day));
    const { dose, other } = read;
    const result = await logDose(db, group.id, dose);
    if (!result.ok) return result;
    await saveHeldTags(db, group.id, "entry", [result.id], form);
    for (const file of files) await attachEntryFile(db, group.id, result.id, file);
    const choices = toDoseChoices(await readRows<DoseChoiceRow>(db, doseChoicesQuery(group.id)));
    // Not on the list any more: stopped or deleted while the sheet was open.
    const name = choices.find((c) => c.id === dose.medicationId)?.name;
    // Another day's slot than the one chosen (last night's, after midnight) says so, as a card's tap does.
    const label = (medication: string) =>
      other
        ? otherDayUndoLabel(medication, dose.status, other, day)
        : doseUndoLabel(medication, dose.status, activeWords());
    if (name) offerUndoToast(group.id, label(name), [result.id]);
    return { ok: true };
  }
  const result = await logDoseOfNewMedication(db, group.id, quickAdd);
  if (!result.ok) return result;
  await saveHeldTags(db, group.id, "entry", [result.doseId], form);
  offerAddedNotice({
    groupId: group.id,
    medicationId: result.id,
    name: quickAdd.medication.name.trim(),
    from: new URL(request.url).pathname,
  });
  for (const file of files) await attachEntryFile(db, group.id, result.doseId, file);
  return { ok: true };
}

export default function NewDoseSheet({ loaderData, params }: Route.ComponentProps) {
  const { choices, names, medicationId, slot, passId } = loaderData;
  const group = useGroup();
  const t = useText(timelineForms);
  const words = useWords();
  const { easy } = useEasyMode(group.userId, group.id, group, useCachedSettings(group.userId).easyMode);
  // Opened from quick entry's Edit: the card's status, amount, note and time, filled in.
  const location = useLocation();
  const close = useCloseSheet(doseSheetHome(params.groupId, location.pathname, location.search));
  const draft = doseDraftFrom(location.state);
  const nameOf = useMemberNames(params.groupId, group.userId, loaderData.memberRows);
  const [marking, setMarking] = useState<Marking | null>(null);
  const { due, timeZone, passes } = useDueDoses(params.groupId, loaderData.due);
  // The asked Med time's round (any state), then the other named rounds due now, as cards;
  // the as-needed Med times are choices in the form.
  const rounds = useMemo(() => doseSheetRounds(due, passes, passId), [due, passes, passId]);
  const shown = useMemo(() => {
    const cards = rounds.filter((r): r is DuePass => !isAsNeededRound(r));
    // The round asked for leads its Med time's others.
    return easy ? cards.filter((r) => r.passId === passId).slice(0, 1) : cards;
  }, [rounds, easy, passId]);
  const asNeeded = useMemo(() => rounds.filter((r): r is AsNeededRound => isAsNeededRound(r)), [rounds]);
  const { options, asked, initial } = useMemo(() => {
    const sheet = doseSheetOptions(
      choices,
      due,
      { medicationId, slot, passId },
      new Set(shown.map((p) => p.key)),
      asNeeded,
      words,
    );
    // Only writers add a medication as they log its dose (an Easy helper logs doses of current ones).
    return group.canWrite
      ? sheet
      : { ...sheet, options: sheet.options.filter((o) => o.value !== NEW_MEDICATION_OPTION) };
  }, [choices, due, medicationId, slot, passId, shown, asNeeded, group.canWrite, words]);
  const warningsFor = useCallback(
    (planned: PlannedDose) => doseSheetWarnings(due, asNeeded, planned, new Date(), words),
    [due, asNeeded, words],
  );
  const next = shown.find((pass) => pass.open.length > 0)?.key;
  return (
    <Sheet guardChanges isOpen onOpenChange={(open) => !open && close()} title={t("titles.logDose")}>
      <PassUndoStatus groupId={params.groupId} className="mb-2" />
      {shown.length > 0 && (
        <div className="mb-4 space-y-2" data-dose-passes>
          {shown.map((pass) => (
            <PassCard
              key={pass.key}
              pass={pass}
              groupId={params.groupId}
              timeZone={timeZone}
              canWrite={group.canLog}
              nameOf={nameOf}
              defaultExpanded
              next={pass.key === next}
              onMark={(s, status, logId) => setMarking({ slot: s, status, passLogId: logId })}
            />
          ))}
        </div>
      )}
      <MarkDoseDialog marking={marking} groupId={params.groupId} onClose={() => setMarking(null)} />
      {choices.length === 0 && (
        <EmptyState className="mb-2" data-no-medications="">
          {group.canWrite ? t("dose.none") : t("dose.noneToAdd")}
        </EmptyState>
      )}
      {options.length > 0 && (
        <DoseForm
          // A new URL is a new form (the medication, the slot, "When" set to now or `?at=`).
          key={`${medicationId}-${slot}`}
          options={options}
          names={names}
          easy={easy}
          initialOption={easy ? asked : initial}
          warningsFor={warningsFor}
          draft={draft}
          initialAt={startAtFrom(location.search)}
          onDone={close}
          onCancel={close}
        />
      )}
    </Sheet>
  );
}
