import type { RouterContextProvider } from "react-router";
import type { ProfileSaved } from "~/lib/profiles/profileSave";
import type { BasicsChange, BasicsGroup } from "./basicsFormData";

import { canEditRecipient } from "@caretook/data/domain";
import { redirect } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { editUndoGuard } from "~/lib/app-shell/editUndo";
import { getGroup } from "~/lib/app-shell/group";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { sessionContext } from "~/lib/auth/session";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import {
  loadRecipientProfileRows,
  toRecipientProfile,
  waitForRecipientProfile,
} from "~/lib/profiles/profile.sync";
import { failedProfileSave } from "~/lib/profiles/profileSave";
import { basicsValues, changedRoutineOnly, parseBasics, routineOpened } from "./basicsFormData";
import { recordProfileEdit } from "./profileUndo";

// The sheets that save the recipient's own row (`profile/basics`,
// `profile/note`, `profile/routine`): one guard and one save, given the
// sheet's group of fields. A viewer, or a group with no recipient, lands on
// the profile; a writer starts from the device's copy, and saves only that
// group online through `careGroup.updateRecipient`, with Undo
// (`recordProfileEdit`).

/** A sheet's loader: the profile as the device has it, or the profile page for anyone who may not edit it. */
export async function loadRecipientSheet(context: Readonly<RouterContextProvider>, groupId: string) {
  const group = getGroup(context);
  const { user, db } = context.get(sessionContext);
  if (!canEditRecipient(group.role, "basics")) throw redirect(appUrls.profile(group.id));
  const [row] = await loadRecipientProfileRows(db, groupId);
  if (!row) throw redirect(appUrls.profile(group.id));
  return { userId: user.id, profile: toRecipientProfile(row) };
}

/** Save a sheet's fields, as the user it was shown to, then wait for them to sync back, and offer Undo. */
export async function saveRecipientSheet(
  context: Readonly<RouterContextProvider>,
  groupId: string,
  form: FormData,
  fields: BasicsGroup,
): Promise<ProfileSaved> {
  getGroup(context);
  const { db } = context.get(sessionContext);
  // Saved as the user the form was shown to, not the session's: its check may have found someone else since.
  const forUser = formString(form, FOR_USER_FIELD);
  const parsed = parseBasics(basicsValues(form, fields), fields);
  if (!parsed.ok) return parsed;
  // Compared with what the form opened with, not the device's copy now: a routine field another member
  // changed while the sheet was open, and this writer left alone, isn't sent back over theirs.
  const change = changedRoutineOnly(parsed.data, routineOpened(form));
  if (!Object.keys(change).length) return { ok: true };
  const [row] = await loadRecipientProfileRows(db, groupId);
  const save = (changed: Partial<BasicsChange>) =>
    rpc.careGroup.updateRecipient({ groupId, ...changed }, { context: { forUser } });
  const undoable = editUndoGuard(forUser);
  try {
    await save(change);
  } catch (e) {
    return failedProfileSave(e, forUser);
  }
  // The page reads the device's copy: wait for the change to sync back, so it shows when the sheet closes.
  await waitForRecipientProfile(db, groupId, change);
  if (row) {
    await recordProfileEdit({
      db,
      groupId,
      key: `care_recipient:${row.id}`,
      before: toRecipientProfile(row),
      after: change,
      write: save,
      undoable,
    });
  }
  return { ok: true };
}
