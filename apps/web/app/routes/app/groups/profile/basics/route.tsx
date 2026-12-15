import type { Route } from "./+types/route";
import type { ProfileSaved } from "~/lib/profiles/profileSave";
import type { BasicsChange } from "../basicsFormData";

import { profilePages } from "@caretook/data/i18n";
import { redirect } from "react-router";
import { Sheet } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { sessionContext } from "~/lib/auth/session";
import {
  loadRecipientProfileRows,
  toRecipientProfile,
  waitForRecipientProfile,
} from "~/lib/profiles/profile.sync";
import { basicsValues, changedRoutineOnly, parseBasics, routineOpened } from "../basicsFormData";
import { BasicsForm } from "../BasicsForm";
import { failedProfileSave } from "~/lib/profiles/profileSave";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { useCloseProfileSheet } from "../profileSheet";
import { editUndoGuard } from "~/lib/app-shell/editUndo";
import { recordProfileEdit } from "../profileUndo";
import { canEditRecipient } from "@caretook/data/domain";

// Shared by web + native. `…/profile/basics`: the sheet over the profile
// where writers edit the name, preferred name, birthday, the medical basics,
// the note for helpers and the daily routine. It starts from the device's copy, and saves
// online through `careGroup.updateRecipient`. A viewer, or a group with no
// recipient, lands on the profile. A save offers Undo (`recordProfileEdit`).

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { user, db } = context.get(sessionContext);
  if (!canEditRecipient(group.role, "basics")) throw redirect(appUrls.profile(group.id));
  const [row] = await loadRecipientProfileRows(db, params.groupId);
  if (!row) throw redirect(appUrls.profile(group.id));
  return { userId: user.id, profile: toRecipientProfile(row) };
}

export async function clientAction({
  request,
  params,
  context,
}: Route.ClientActionArgs): Promise<ProfileSaved> {
  getGroup(context);
  const { db } = context.get(sessionContext);
  const form = await request.formData();
  // Saved as the user the form was shown to, not the session's: its check may have found someone else since.
  const forUser = formString(form, FOR_USER_FIELD);
  const parsed = parseBasics(basicsValues(form));
  if (!parsed.ok) return parsed;
  // Compared with what the form opened with, not the device's copy now: a routine field another member
  // changed while the sheet was open, and this writer left alone, isn't sent back over theirs.
  const change = changedRoutineOnly(parsed.data, routineOpened(form));
  const [row] = await loadRecipientProfileRows(db, params.groupId);
  const save = (fields: Partial<BasicsChange>) =>
    rpc.careGroup.updateRecipient({ groupId: params.groupId, ...fields }, { context: { forUser } });
  const undoable = editUndoGuard(forUser);
  try {
    await save(change);
  } catch (e) {
    return failedProfileSave(e, forUser);
  }
  // The page reads the device's copy: wait for the change to sync back, so it shows when the sheet closes.
  await waitForRecipientProfile(db, params.groupId, change);
  if (row) {
    await recordProfileEdit({
      db,
      groupId: params.groupId,
      key: `care_recipient:${row.id}`,
      before: toRecipientProfile(row),
      after: change,
      write: save,
      undoable,
    });
  }
  return { ok: true };
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function BasicsSheet({ loaderData, params }: Route.ComponentProps) {
  const close = useCloseProfileSheet(params.groupId);
  const group = useGroup();
  const t = useText(profilePages);
  return (
    <Sheet guardChanges isOpen onOpenChange={(open) => !open && close()} title={t("edit.profile")}>
      <BasicsForm
        key={loaderData.userId}
        profile={loaderData.profile}
        role={group.role}
        onDone={close}
        onCancel={close}
      />
    </Sheet>
  );
}
