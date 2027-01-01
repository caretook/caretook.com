import type { Route } from "./+types/route";
import type { CreateResult, SavedBeside } from "~/lib/core/api";
import type { RecipientRow } from "~/lib/medications/medications.sync";

import { medicationPages, scan } from "@caretook/data/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { redirect, useLocation, useNavigate } from "react-router";
import { Sheet, toast } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { recordAction } from "~/lib/app-shell/recentActions";
import { getSync } from "~/lib/sync";
import { medicationDraftFrom } from "~/lib/assistant/quickEntryDraft";
import { getGroup } from "~/lib/app-shell/group";
import { medicationPageState } from "~/lib/medications/medicationOrigin";
import { hasScheduleOffer } from "~/lib/medications/scheduleOffer";
import { newMedicationGuard, sheetTab } from "~/lib/medications/medicationSheets";
import { sessionContext } from "~/lib/auth/session";
import { dropScan, heldLine, heldScan } from "~/lib/scan/scanHandover";
import { markAdded } from "~/lib/scan/waitingScans";
import { resumeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { textOf } from "~/lib/i18n/text";
import { saveHeldTags } from "~/lib/tags/saveHeldTags";
import { useText } from "~/lib/i18n/useText";
import { useZoneNote } from "~/lib/profiles/useZoneNote";
import { createMedication, recipientQuery } from "~/lib/medications/medications.sync";
import { undoNewMedication } from "~/lib/medications/undoNewMedication.sync";
import { checkMedicationConditions, setMedicationConditions } from "~/lib/profiles/medicationConditions.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { MedicationForm } from "~/components/medications";
import { issuesForSlotRows, medicationFromForm } from "~/lib/medications/medicationFormData";
import { loadFormSources, useMedicationFormSources } from "~/lib/medications/medicationFormSources";
import { useCloseMedicationSheet } from "../medicationSheet";
import { dayInZone } from "@caretook/data/domain";

// Shared by web + native. `medications/<tab>/new`: the add sheet, over
// Schedule or the list. A viewer lands on the tab. A save opens the new
// medication's page in the sheet's place, so Back goes to the tab, not the
// form; Cancel, Escape and a tap outside close as any medication sheet does.

export async function clientLoader({ request, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const url = new URL(request.url);
  const decision = newMedicationGuard({
    groupId: group.id,
    tab: sheetTab(group.id, url.pathname),
    search: url.search,
    canWrite: group.canWrite,
  });
  if ("redirect" in decision) throw redirect(decision.redirect);
  const { db } = context.get(sessionContext);
  const [sources, [recipient]] = await Promise.all([
    loadFormSources(db, group.id),
    readRows<RecipientRow>(db, recipientQuery(group.id)),
  ]);
  return { ...sources, recipientTimeZone: recipient?.time_zone ?? null };
}

/**
 * A local write (the medication, its "Started" entry, and a prescriber or
 * pharmacy added with it, in one transaction), then the conditions it's for
 * (checked first, so a refusal saves nothing). Local, so its page finds it
 * at once; PowerSync uploads it. Once the medication is written the save
 * counts: a conditions refusal after it (only a race: checked just before)
 * still opens the page, which shows what it's for, rather than invite a
 * second save of the same medication.
 */
export async function clientAction({ request, context }: Route.ClientActionArgs): Promise<CreateResult> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const form = await request.formData();
  const { input, added, slotRows, conditionIds } = medicationFromForm(form);
  const badConditions = await checkMedicationConditions(db, group.id, conditionIds);
  if (badConditions) return badConditions;
  const result = await createMedication(db, group.id, input, added);
  if (!result.ok) return { ...result, issues: issuesForSlotRows(result.issues, slotRows) };
  // As written, not as asked: a refused condition or tag is on nothing, and is none of the add's own.
  const linked = conditionIds.length ? await setMedicationConditions(db, result.id, conditionIds) : null;
  const { tagIds, newTagIds } = await saveHeldTags(db, group.id, "medication", [result.id], form);
  const beside: SavedBeside = {
    links: { tagIds, conditionIds: linked?.ok ? [...new Set(conditionIds)] : [] },
    made: { ...(result.made ?? { contacts: [], medTimes: [] }), tags: newTagIds },
  };
  return { ok: true, id: result.id, ...(result.entry && { entry: result.entry }), beside };
}

/** The sheet leaves on a save, so its own loader needn't run again. */
export { shouldRevalidate } from "~/lib/core/revalidate";

export default function NewMedicationRoute(props: Route.ComponentProps) {
  const { key } = useLocation();
  // A label handed to a sheet that is already up (Jot's "More details" opened over this very form): coming to
  // the page it is on mounts nothing, so the sheet starts again and takes it, as a newly opened one does.
  const [at, setAt] = useState({ key, turn: 0 });
  if (at.key !== key) setAt({ key, turn: at.turn + (heldScan() ? 1 : 0) });
  return <NewMedicationSheet key={at.turn} {...props} />;
}

function NewMedicationSheet({ loaderData, params }: Route.ComponentProps) {
  const t = useText(medicationPages);
  const close = useCloseMedicationSheet();
  const navigate = useNavigate();
  const location = useLocation();
  const { pathname, search } = location;
  const { groupId } = params;
  // Opened from quick entry ("new med lisinopril 10 mg"): the form starts filled in.
  const [draft] = useState(() => medicationDraftFrom(location.state as unknown));
  // Opened from a label scanned in Jot: the form starts from it, and it is held nowhere once the form is up.
  const [handed] = useState(heldScan);
  const back = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [jotLine] = useState(heldLine);
  useEffect(dropScan, []);
  // Jot left for this form ("More details"): it comes back however the form closes, once the page under is there.
  useEffect(() => {
    if (jotLine === null) return;
    clearTimeout(back.current);
    return () => {
      back.current = setTimeout(resumeQuickEntry);
    };
  }, [jotLine]);
  // The page replaces the sheet's entry; its Back link names the tab underneath, with its search.
  const opened = useCallback(
    (id?: string, entry?: string, beside?: SavedBeside) => {
      if (!id) {
        close();
        return;
      }
      if (jotLine !== null) {
        // Said on its line in Jot, which has the next thing to check; no page opens over that. Its Undo is on
        // that line, as after the check's own Add: the medication goes with its "started" entry, and with the
        // conditions and tags this save put on it, then a contact, med time or tag it made, unless used since: said.
        const action = recordAction({
          groupId,
          quiet: true,
          label: textOf(scan)("list.added", { count: 1 }),
          undo: () =>
            undoNewMedication(getSync(), groupId, { id, entry, beside }, (stays) =>
              toast({ message: stays }),
            ),
        });
        markAdded(jotLine, action);
        close();
        return;
      }
      const tab = appUrls.medicationTab(groupId, sheetTab(groupId, pathname), search);
      void navigate(appUrls.medication(groupId, id), { replace: true, state: medicationPageState(tab) });
    },
    [navigate, groupId, pathname, search, close, jotLine],
  );
  // What a check added is in the tab underneath: the sheet goes. A bottle's has no schedule yet, so Schedule has
  // no row for it, nor may a searched or filtered list: that one lands on the whole list, whose new row offers to
  // set it.
  const scanned = () => {
    const rowShows = sheetTab(groupId, pathname) !== "schedule" && !search;
    if (rowShows || !hasScheduleOffer(groupId)) return close();
    void navigate(appUrls.medicationList(groupId), { replace: true });
  };
  const { providers, names, passes, conditions } = useMedicationFormSources(params.groupId, loaderData);
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const zoneNote = useZoneNote(loaderData.recipientTimeZone);
  // Started on opens on the recipient's today.
  const [today] = useState(() => dayInZone(new Date(), loaderData.recipientTimeZone ?? deviceZone));
  return (
    <Sheet guardChanges isOpen onOpenChange={(open) => !open && close()} title={t("new")}>
      <MedicationForm
        // A new URL is a new form.
        key={search}
        providers={providers}
        passes={passes}
        names={names}
        conditions={conditions}
        zoneNote={zoneNote}
        draft={draft}
        handed={handed}
        today={today}
        onDone={opened}
        onScanned={scanned}
        onCancel={() => close()}
      />
    </Sheet>
  );
}
