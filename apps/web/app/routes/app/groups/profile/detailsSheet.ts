import type { RouterContextProvider } from "react-router";
import type { FieldIssue } from "~/lib/core/api";
import type { SavedDetails } from "~/lib/profiles/recipientDetails";
import type { ProfileSaved } from "~/lib/profiles/profileSave";

import { redirect } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup } from "~/lib/app-shell/group";
import { toRecipientDetails } from "~/lib/profiles/recipientDetails";
import { rpc } from "~/lib/core/rpc";
import { sessionContext } from "~/lib/auth/session";
import { loadRecipientDetailsRows, waitForRecipientDetails } from "~/lib/profiles/recipientDetails.sync";
import { failedProfileSave } from "~/lib/profiles/profileSave";
import { editUndoGuard } from "~/lib/app-shell/editUndo";
import { recordProfileEdit } from "./profileUndo";
import { canEditRecipient } from "@caretook/data/domain";

// The writers' sheets over the profile (`profile/contact`, `profile/insurance`):
// one guard and one save. A viewer (whose device has no details) lands on
// the profile; a writer starts from the device's copy, and saves online
// through `careGroup.updateRecipientDetails`, with Undo (`recordProfileEdit`).

/** A writers' sheet's loader: the details as the device has them, or the profile for anyone else. */
export async function loadDetailsSheet(context: Readonly<RouterContextProvider>, groupId: string) {
  const group = getGroup(context);
  if (!canEditRecipient(group.role, "details")) throw redirect(appUrls.profile(group.id));
  const { user, db } = context.get(sessionContext);
  const [row] = await loadRecipientDetailsRows(db, groupId);
  return { userId: user.id, details: toRecipientDetails(row) };
}

/**
 * Save part of the details online, as the user the sheet was shown to, then
 * wait for it to sync back, so the page shows it when the sheet closes; then
 * offer Undo of the fields it changed. `mapIssues` moves the server's field
 * issues onto the form's rows.
 */
export async function saveDetails(
  context: Readonly<RouterContextProvider>,
  groupId: string,
  forUser: string,
  change: SavedDetails,
  mapIssues?: (issues: FieldIssue[]) => FieldIssue[],
): Promise<ProfileSaved> {
  getGroup(context);
  const { db } = context.get(sessionContext);
  const [row] = await loadRecipientDetailsRows(db, groupId);
  const save = (fields: SavedDetails) =>
    rpc.careGroup.updateRecipientDetails({ groupId, ...fields }, { context: { forUser } });
  const undoable = editUndoGuard(forUser);
  try {
    await save(change);
  } catch (e) {
    return failedProfileSave(e, forUser, mapIssues);
  }
  await waitForRecipientDetails(db, groupId, change);
  await recordProfileEdit<SavedDetails>({
    db,
    groupId,
    // Contact and Insurance save the same row: saves to it join one action.
    key: `care_recipient_details:${groupId}`,
    before: toRecipientDetails(row),
    after: change,
    write: save,
    undoable,
  });
  return { ok: true };
}
