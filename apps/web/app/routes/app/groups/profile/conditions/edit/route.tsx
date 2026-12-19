import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";
import type { ConditionProviderRows } from "~/lib/profiles/conditionProviders.sync";
import type { LocalCondition } from "~/lib/profiles/conditions.sync";
import type { LocalProvider } from "~/lib/providers/providers.sync";
import type { SyncDb } from "~/lib/sync";

import { profilePages, setup } from "@caretook/data/i18n";
import { useState } from "react";
import { redirect } from "react-router";
import { Sheet } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { recordEdit } from "~/lib/app-shell/editUndo";
import { getGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import {
  loadConditionProviders,
  loadFormProviders,
  useConditionProviders,
  useFormProviders,
} from "~/lib/profiles/conditionProviders.sync";
import {
  conditionManagerIds,
  loadConditionNames,
  loadConditionRows,
  toCondition,
  updateCondition,
  useCondition,
  useConditionNames,
} from "~/lib/profiles/conditions.sync";
import { useCloseProfileSheet } from "../../profileSheet";
import { conditionActionFromForm } from "~/lib/profiles/conditionActions";
import { ConditionForm } from "../ConditionForm";
import { ConditionGone } from "../ConditionGone";

// Shared by web + native. `…/profile/conditions/:conditionId/edit`: writers
// change a condition's name, since, a past one's end, note, who diagnosed it and who manages
// it (its status is the view's
// Resolve and Reactivate). A local write, so it works offline; a save offers
// Undo (`recordEdit`), which writes the old values back. A viewer lands
// on the condition; a missing or deleted one on the profile.

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const rows = await loadConditionRows(db, group.id, params.conditionId);
  const condition = rows[0] ? toCondition(rows[0]) : null;
  if (!condition) throw redirect(appUrls.profile(group.id));
  if (!group.canWrite) throw redirect(appUrls.condition(group.id, condition.id));
  const [nameRows, providerRows, linked] = await Promise.all([
    loadConditionNames(db, group.id),
    loadFormProviders(db, group.id),
    loadConditionProviders(db, condition.id, condition.diagnosedById),
  ]);
  return { rows, nameRows, providerRows, linked };
}

export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ActionResult> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const action = conditionActionFromForm(await request.formData());
  if (action?.intent !== "update" || action.conditionId !== params.conditionId)
    return { ok: false, error: textOf(profilePages)("errors.nothingToDo"), issues: [] };
  const { intent: _, conditionId, providers, ...content } = action;
  const before = await editable(db, group.id, conditionId);
  const result = await updateCondition(db, conditionId, content, providers);
  if (!result.ok || !before) return result;
  // Undo writes the changed fields back through the same save (its own change entry, as any edit).
  const saved = (await editable(db, group.id, conditionId)) ?? before;
  recordEdit({
    groupId: group.id,
    name: saved.name,
    key: `recipient_condition:${conditionId}`,
    before,
    after: {
      name: saved.name,
      sinceYear: saved.sinceYear,
      sinceMonth: saved.sinceMonth,
      endYear: saved.endYear,
      endMonth: saved.endMonth,
      note: saved.note,
      diagnosedById: saved.diagnosedById,
      // Who manages it only when the form had the picker.
      managerIds: providers.managerIds && saved.managerIds,
    },
    write: async ({ managerIds, endYear, endMonth, ...prior }) => {
      // Made active since, it has no end to put back: naming one would refuse the whole Undo.
      const now = await editable(db, group.id, conditionId);
      const end = now?.status === "active" ? {} : { endYear, endMonth };
      return updateCondition(db, conditionId, { ...prior, ...end }, managerIds ? { managerIds } : {});
    },
  });
  return result;
}

/** A condition as the form edits it, with who manages it (ids in order), or null once it's gone. */
const editable = async (db: SyncDb, groupId: string, conditionId: string) => {
  const [row] = await loadConditionRows(db, groupId, conditionId);
  const condition = row ? toCondition(row) : null;
  if (!condition) return null;
  return { ...condition, managerIds: await conditionManagerIds(db, conditionId) };
};

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function EditConditionSheet({ loaderData, params }: Route.ComponentProps) {
  const t = useText(setup);
  const close = useCloseProfileSheet(params.groupId);
  const condition = useCondition(params.groupId, params.conditionId, loaderData.rows);
  const names = useConditionNames(params.groupId, loaderData.nameRows);
  const providers = useFormProviders(params.groupId, loaderData.providerRows);
  return (
    <Sheet
      guardChanges
      isOpen
      onOpenChange={(open) => !open && close()}
      title={
        condition ? t("conditions.sheet.edit", { name: condition.name }) : t("conditions.sheet.editFallback")
      }
    >
      {condition ? (
        <EditForm
          condition={condition}
          names={names}
          providers={providers}
          linked={loaderData.linked}
          close={close}
        />
      ) : (
        <ConditionGone onClose={close} />
      )}
    </Sheet>
  );
}

/** The form, with who manages it as it opens (read once: the form owns the choice after that). */
function EditForm({
  condition,
  names,
  providers,
  linked,
  close,
}: {
  condition: LocalCondition;
  names: string[];
  providers: LocalProvider[];
  linked: ConditionProviderRows;
  close: () => void;
}) {
  const { managers } = useConditionProviders(condition, linked);
  const [managerIds] = useState(() => managers.map((m) => m.id));
  return (
    <ConditionForm
      condition={condition}
      groupNames={names}
      providers={providers}
      managerIds={managerIds}
      onDone={close}
      onCancel={close}
    />
  );
}
