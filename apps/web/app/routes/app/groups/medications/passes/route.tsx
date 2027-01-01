import type { Route } from "./+types/route";
import type { ShouldRevalidateFunctionArgs } from "react-router";
import type { ActionResult } from "~/lib/core/api";
import type { MedicationSchedule } from "@caretook/data/schema";
import type {
  LocalPass,
  PassEdit,
  PassRow,
  PassScheduleRewrite,
} from "~/lib/medications/medicationPasses.sync";
import type { SyncDb } from "~/lib/sync";
import type { IntervalAnchors } from "~/lib/medications/medicationFormData";

import { medicationPages } from "@caretook/data/i18n";
import { useState } from "react";
import { Outlet } from "react-router";
import { HelpPageLink } from "~/components/shell";
import { Sheet } from "~/components/ui";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { isFirstLoad } from "~/lib/core/revalidate";
import { recordEdit } from "~/lib/app-shell/editUndo";
import { sessionContext } from "~/lib/auth/session";
import { loadMemberRows, useMemberNames } from "~/lib/care-groups/memberNames.sync";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { loadDueDoses } from "~/lib/medications/dueDoses.sync";
import { onlyMedicationSheetChanged } from "~/lib/medications/medicationSheets";
import { deletePass } from "~/lib/medications/deletePass";
import { createPass, editPass, passQuery, toPass } from "~/lib/medications/medicationPasses.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { passActionFromForm } from "./passActions";
import { PassForm } from "./PassForm";
import { PassList } from "./PassList";
import { byRound, loadPasses, usePasses, usePassZoneNote, useTodayPasses } from "./usePasses";

// Shared by web + native. `medications/passes`, the Medications page's
// Passes tab (the header above it is the layout's): the group's medication
// passes (Morning, Evening…) in the day's order, with the medications in
// each and today's state of each, read from the device's local copy (live,
// so it works offline and follows other members' changes). Writers log a
// pass (Given all, as on Schedule), rename, retime, take medications out of
// and put others in (the edit sheet's), and delete them here (a
// delete at once, with Undo, and an edit's save offers Undo too (`recordEdit`); local
// writes; see lib/medications/medicationPasses.sync.ts)
// and add one in the add-pass sheet (`new`, a child route, opened from the
// header's `+`). Viewers read only.

export const meta = () => {
  const t = textOf(medicationPages);
  return [{ title: pageTitle(t("passes.title"), t("title")) }];
};

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  getGroup(context);
  const { db } = context.get(sessionContext);
  const [passes, due, memberRows] = await Promise.all([
    loadPasses(db, params.groupId),
    loadDueDoses(db, params.groupId),
    loadMemberRows(db, params.groupId),
  ]);
  return { ...passes, due, memberRows };
}

export async function clientAction({ request, context }: Route.ClientActionArgs): Promise<ActionResult> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const action = passActionFromForm(await request.formData());
  if (!action) return { ok: false, error: textOf(medicationPages)("nothingToDo"), issues: [] };
  switch (action.intent) {
    case "create":
      return createPass(db, group.id, { name: action.name, time: action.time, timing: action.timing });
    case "update":
      return editWithUndo(db, group.id, action.passId, {
        pass: { name: action.name, time: action.time, timing: action.timing },
        ...(action.medications && { medications: action.medications }),
      });
    case "remove":
      return deletePass(db, action.passId);
  }
}

/** The Undo's key for a medication's schedule, beside the pass's own fields. */
const SCHEDULE_KEY = "schedule:";

/**
 * A Med time's edit (`editPass`: all or nothing), then "Saved: <name>" with
 * Undo for the fields it changed (the form posts only those), at their values
 * as stored, and for every medication schedule it rewrote: one edit putting
 * them all back.
 */
const editWithUndo = async (
  db: SyncDb,
  groupId: string,
  passId: string,
  edit: PassEdit,
): Promise<ActionResult> => {
  const result = await editPass(db, passId, edit);
  if (!result.ok) return result;
  const [savedRow] = await readRows<PassRow>(db, passQuery(passId));
  const saved = savedRow && toPass(savedRow);
  if (!saved) return result;
  const patch = edit.pass ?? {};
  // A timing moves the time with it (an interval's is its first dose's), so Undo puts both back.
  const posted = (["name", "time", "timing"] as const).filter(
    (key) => patch[key] !== undefined || (key === "time" && patch.timing !== undefined),
  );
  const schedules = (pick: (r: PassScheduleRewrite) => MedicationSchedule) =>
    Object.fromEntries(result.rewrites.map((r) => [`${SCHEDULE_KEY}${r.medicationId}`, pick(r)]));
  recordEdit({
    groupId,
    name: saved.name,
    key: `medication_pass:${passId}`,
    before: { ...result.prior, ...schedules((r) => r.prior) },
    after: {
      ...Object.fromEntries(posted.map((key) => [key, saved[key]])),
      ...schedules((r) => r.schedule),
    },
    write: (prior) =>
      editPass(db, passId, {
        pass: Object.fromEntries(Object.entries(prior).filter(([key]) => !key.startsWith(SCHEDULE_KEY))),
        schedules: Object.entries(prior).flatMap(([key, schedule]) =>
          key.startsWith(SCHEDULE_KEY)
            ? [{ medicationId: key.slice(SCHEDULE_KEY.length), schedule: schedule as MedicationSchedule }]
            : [],
        ),
      }),
  });
  return { ok: true };
};

/** Live queries keep the screen current, the add-pass sheet's opening and closing too: only another group reruns the loader. */
export function shouldRevalidate({
  formMethod,
  currentUrl,
  nextUrl,
  nextParams,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (formMethod) return false;
  if (isFirstLoad()) return true;
  if (currentUrl.pathname === nextUrl.pathname) return false;
  if (nextParams.groupId && onlyMedicationSheetChanged(nextParams.groupId, currentUrl, nextUrl)) return false;
  return defaultShouldRevalidate;
}

const descriptionKey = (canWrite: boolean, zone: boolean) =>
  canWrite
    ? zone
      ? "passes.description.zone"
      : "passes.description.base"
    : zone
      ? "passes.description.viewZone"
      : "passes.description.viewBase";

export default function MedicationPasses({ loaderData, params }: Route.ComponentProps) {
  const t = useText(medicationPages);
  const group = useGroup();
  const passes = usePasses(params.groupId, loaderData);
  const { today, timeZone, anchorsOf } = useTodayPasses(params.groupId, loaderData.due);
  const nameOf = useMemberNames(params.groupId, group.userId, loaderData.memberRows);
  // The edit sheet's pass (adding is the `new` route's sheet), with its anchors
  // as of when it opened, so a tick changes no default under the user's hands.
  const [editing, setEditing] = useState<{ pass: LocalPass; anchors: IntervalAnchors } | null>(null);
  const edit = (pass: LocalPass) => {
    const memberIds = passes.find((row) => row.pass.id === pass.id)?.memberIds ?? [];
    setEditing({ pass, anchors: anchorsOf(pass, memberIds) });
  };
  // The edited pass's medications, live.
  const editingRow = editing && passes.find((row) => row.pass.id === editing.pass.id);
  const zoneNote = usePassZoneNote();
  const close = () => setEditing(null);

  return (
    <div className="space-y-4" data-passes-page>
      <p className="text-muted text-sm" data-passes-description>
        {t(descriptionKey(group.canWrite, !!zoneNote), { note: zoneNote ?? "" })}
      </p>

      <PassList
        groupId={params.groupId}
        passes={byRound(passes, today)}
        today={today}
        timeZone={timeZone}
        canWrite={group.canWrite}
        nameOf={nameOf}
        onEdit={edit}
      />
      <HelpPageLink page="medTimes" />

      {editing && (
        <Sheet
          guardChanges
          isOpen
          onOpenChange={(open) => !open && close()}
          title={t("passes.edit", { name: editing.pass.name })}
        >
          <PassForm
            pass={editing.pass}
            anchors={editing.anchors}
            medications={editingRow?.medications ?? []}
            others={editingRow?.others ?? []}
            canWrite={group.canWrite}
            zoneNote={zoneNote}
            onDone={close}
            onCancel={close}
          />
        </Sheet>
      )}

      {/* The add-pass sheet. */}
      <Outlet />
    </div>
  );
}
