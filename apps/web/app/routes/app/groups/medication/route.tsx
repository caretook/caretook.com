import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";
import type { StatusIntent } from "~/lib/medications/medicationStatusForm";
import type { MedicationRow } from "~/lib/medications/medications.sync";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { medicationPrint } from "@caretook/data/i18n";
import {
  AlsoIn,
  MedicationStatusActions,
  UndoToastProvider,
  useMedicationLog,
} from "~/components/medications";
import { EditorAvatars, LiveNotesEditor } from "~/components/notes";
import { LinkedTodos } from "~/components/todos";
import { PageBack } from "~/components/shell";
import { Message, Notice, Page, Section, useLostFocus } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { useRecordView } from "~/lib/core/recentlyViewed";
import { medicationOriginFromState } from "~/lib/medications/medicationOrigin";
import { MEDICATION_SHEET_STATE } from "~/lib/medications/medicationSheets";
import { deleteMedication } from "~/lib/medications/deleteMedication";
import { statusRequestFromForm } from "~/lib/medications/medicationStatusForm";
import { sessionContext } from "~/lib/auth/session";
import { getSync, useLiveQuery } from "~/lib/sync";
import { useDueDoses } from "~/lib/medications/dueDoses.sync";
import { useMedicationConditions } from "~/lib/profiles/medicationConditions.sync";
import { useSchedulePasses } from "~/lib/medications/medicationPasses.sync";
import { useMentionProviders } from "~/lib/providers/mentionProviders.sync";
import { endAddUndo } from "~/lib/medications/addUndo";
import { changeMedicationStatus, medicationQuery, toMedication } from "~/lib/medications/medications.sync";
import { EntryFiles } from "../entry/EntryFiles";
import { useRecordPhoto } from "../entry/useAddPhoto";
import { loadMedication } from "./loadMedication";
import { MedicationDetails, MedicationRefills } from "./MedicationDetails";
import { MedicationExtraDoses } from "./MedicationExtraDoses";
import { MedicationIngredients } from "./MedicationIngredients";
import { MedicationHeader } from "./MedicationHeader";
import { MedicationHistory } from "./MedicationHistory";
import { MedicationPapers } from "./MedicationPapers";
import { MedicationProviders } from "./MedicationProviders";
import { useMedicationNotes } from "./useMedicationNotes";
import { medicationTitle, shownIngredients } from "@caretook/data/schema";

// Shared by web + native. A medication's page: what it is and how it's
// taken, its prescriber and pharmacy, refills, its shared live notes ("crush
// into applesauce"), the papers that name it, and its history (doses and changes, newest first). All
// local and live, like the provider page; the notes are the medication's
// document (its id is the medication's), created on the first real change.

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: pageTitle(loaderData ? medicationTitle(loaderData.medication) : null) }];
}

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  getGroup(context);
  const { db } = context.get(sessionContext);
  return loadMedication(db, params.groupId, params.medicationId);
}

/**
 * The header's status actions (Mark completed, Discontinue, Restart,
 * Delete): local writes, with their change entries; the page's live queries
 * show them, and PowerSync uploads them.
 */
export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ActionResult> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const status = statusRequestFromForm(await request.formData());
  if (!status) return { ok: false, error: textOf(medicationPrint)("page.nothingToDo"), issues: [] };
  if (status.intent === "remove") return deleteMedication(db, params.medicationId);
  const changed = await changeMedicationStatus(db, params.medicationId, status.change);
  if (changed.ok) endAddUndo(group.id, params.medicationId);
  return changed;
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function Medication(props: Route.ComponentProps) {
  // Another medication is another page (and another document): start fresh.
  // A dose logged with one tap offers Undo as a toast, as on Schedule.
  return (
    <UndoToastProvider value={true}>
      <MedicationPage key={props.loaderData.medication.id} {...props} />
    </UndoToastProvider>
  );
}

function MedicationPage({ loaderData, params }: Route.ComponentProps) {
  const { groupId, medicationId } = params;
  const t = useText(medicationPrint);
  const words = useWords();
  // Live: a role changed on another device shows without a reload.
  const { canWrite, userId } = useGroup();
  // Read once: after sign-out closes the database, this page may render once more before it goes.
  const [db] = useState(getSync);
  const listUrl = appUrls.medicationList(groupId);
  // Back goes where the page was opened from (Schedule, the timeline, a
  // search…, with its filters), else the list. A delete still goes to the list.
  const location = useLocation();
  const back = medicationOriginFromState(groupId, location.state as unknown, words);

  // The medication, live: other members' edits, and deletion.
  const query = medicationQuery(medicationId);
  const rows = useLiveQuery<MedicationRow>(query.sql, query.params, loaderData.medicationRows);
  const live = rows[0] ? toMedication(rows[0]) : null;
  const medication = live ?? loaderData.medication;
  const deleted = !live || !!live.deletedAt || live.groupId !== groupId;
  // Deleted by someone else: focus that was on what goes with it goes to the notice.
  const deletedNotice = useLostFocus(deleted);
  // Recently viewed (B-947): the todo link box suggests it.
  useRecordView(userId, "medication", deleted ? null : medicationId);
  const passes = useSchedulePasses(groupId, loaderData.passRows);
  // Today's doses: the header's double-dose lines, and an as-needed Log's warnings.
  const { due, ready: dueReady } = useDueDoses(groupId);
  // The list's Log, outlined on the tinted page; the Dose sheet it may open closes back here.
  const log = useMedicationLog({ medication, passes, canWrite, due, dueReady, variant: "outlined" });

  const conditions = useMedicationConditions(medicationId, loaderData.conditionRows);
  const { ensureSaved, saveError } = useMedicationNotes(medicationId, loaderData.hasDocument);
  const photo = useRecordPhoto("medication", medicationId, canWrite);
  // The group's providers, for mentions in the notes (chips only: nothing links here).
  const mentionProviders = useMentionProviders(groupId);
  const title = medicationTitle(medication);
  const navigate = useNavigate();
  // Deleted from here: back to the list (the page would only say it's gone).
  // Keyed on the live row, not the write's result: the row can show the
  // delete first, which unmounts the actions before they hear the result.
  // A refused one wasn't deleted from here: a later delete by someone else
  // keeps the page, which says so.
  const removedHere = useRef(false);
  const statusSent = useCallback((intent: StatusIntent) => {
    if (intent === "remove") removedHere.current = true;
  }, []);
  const statusRefused = useCallback((intent: StatusIntent) => {
    if (intent === "remove") removedHere.current = false;
  }, []);
  useEffect(() => {
    if (deleted && removedHere.current) void navigate(listUrl, { replace: true });
  }, [deleted, navigate, listUrl]);

  return (
    <Page bands width="frame">
      <Section>
        <PageBack to={back.url} label={back.label} />

        <MedicationHeader
          medication={medication}
          showTags={!deleted}
          note={
            !deleted &&
            !shownIngredients(medication).length && (
              <AlsoIn className="pt-1" medication={medication} initialRows={loaderData.currentRows} link />
            )
          }
          editors={
            !deleted && <EditorAvatars documentId={medicationId} groupId={groupId} viewerId={db.userId} />
          }
          actions={
            canWrite &&
            !deleted && (
              <>
                {log.control}
                <MedicationStatusActions
                  medication={medication}
                  recipientTimeZone={loaderData.recipientTimeZone}
                  layout="menu"
                  editHref={appUrls.editMedication(groupId, medicationId, "list")}
                  // Closing the sheet comes back here.
                  editState={MEDICATION_SHEET_STATE}
                  manageTags
                  onSubmit={statusSent}
                  onRefused={statusRefused}
                />
              </>
            )
          }
        />
        {!deleted && log.error && <Message tone="error">{log.error}</Message>}
        {!deleted && <MedicationExtraDoses medicationId={medicationId} due={due} ready={dueReady} />}
      </Section>

      {deleted ? (
        <Section>
          <Notice ref={deletedNotice} tone="error" action={{ label: t("page.backToList"), to: listUrl }}>
            {t("page.deleted")}
          </Notice>
        </Section>
      ) : (
        <>
          <MedicationIngredients medication={medication} currentRows={loaderData.currentRows} />

          <MedicationDetails
            groupId={groupId}
            medication={medication}
            conditions={conditions}
            passes={passes}
            recipientTimeZone={loaderData.recipientTimeZone}
            canWrite={canWrite}
          />

          <MedicationProviders
            groupId={groupId}
            prescriberId={medication.prescriberId}
            pharmacyId={medication.pharmacyId}
            initialRows={loaderData.providerRows}
            medicationId={medicationId}
            canWrite={canWrite}
          />

          <MedicationRefills medication={medication} canWrite={canWrite} />

          <Section
            title={t("page.notes.title")}
            id="notes"
            description={canWrite ? t("page.notes.canWrite") : t("page.notes.readOnly")}
          >
            {saveError && <Message tone="error">{saveError}</Message>}
            <LiveNotesEditor
              key={medicationId}
              label={t("page.notes.label", { title })}
              db={db}
              documentId={medicationId}
              groupId={groupId}
              canWrite={canWrite}
              initial={loaderData.initial}
              ensureSaved={ensureSaved}
              providers={mentionProviders}
              owner={photo.owner}
              onAddPhoto={photo.onAddPhoto}
            />
            {photo.input && <input {...photo.input} />}
            <EntryFiles owner={photo.owner} canAdd={canWrite} look="flush" />
          </Section>

          <LinkedTodos link={{ medicationId }} band />

          <MedicationPapers medicationId={medicationId} />

          <MedicationHistory
            groupId={groupId}
            medicationId={medicationId}
            initialRows={loaderData.historyRows}
            initialMembers={loaderData.memberRows}
            passes={passes}
          />
        </>
      )}
    </Page>
  );
}
