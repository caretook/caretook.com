import type { RouterContextProvider } from "react-router";
import type { EmergencyRef } from "@caretook/data/schema";
import type { ProfileSaved } from "~/lib/profiles/profileSave";
import type { StoredEmergencyList } from "~/lib/profiles/emergencyMatches";

import { profilePages } from "@caretook/data/i18n";
import { emergencyListZSchema } from "@caretook/data/schema";
import { redirect } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { atDraftRows, EMERGENCY_FIELD, parseEmergencySave } from "~/lib/profiles/emergencyList";
import {
  loadEmergencyContactRows,
  loadStoredEmergencyList,
  toEmergencyContacts,
} from "~/lib/profiles/emergencyContacts.sync";
import { saveEmergencyList } from "~/lib/profiles/emergencySave";
import { issuesForRows, phonesFromForm } from "~/lib/core/contactForm";
import { invalid } from "~/lib/core/api";
import { formString } from "~/lib/core/form";
import { getGroup } from "~/lib/app-shell/group";
import { rpc } from "~/lib/core/rpc";
import { feltSave } from "~/lib/core/savedTap";
import { sessionContext } from "~/lib/auth/session";
import { loadMemberDetailRows, waitForMemberDetails } from "~/lib/care-groups/members.sync";
import { textOf } from "~/lib/i18n/text";
import { failedProfileSave } from "~/lib/profiles/profileSave";
import { EMERGENCY_ADD_PARAM } from "~/lib/profiles/urls";
import { providerQuery, toProvider, type ProviderRow } from "~/lib/providers/providers.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { editUndoGuard, sameValue } from "~/lib/app-shell/editUndo";
import { recordProfileEdit } from "./profileUndo";
import { canManageEmergencyContacts } from "@caretook/data/domain";

// The `profile/emergency` sheet's loader and save (owners and admins only).
// The save is one online call with the whole list (a save left as it opened
// makes none), new people included, all or nothing. Then it waits for the list
// to sync back, so the profile shows it when the sheet closes, and offers Undo
// (`recordProfileEdit`): the list as it was. Someone saved with the list, or a
// phone saved on them, stays: Undo is of the list.

/**
 * The members and the saved people on the list as the device has them, and
 * who the link asks to add (`?add=`: a contact's page sends someone without a
 * phone here, a member with no saved contact by their account); anyone but a manager lands on the profile.
 */
export async function loadEmergencySheet(
  context: Readonly<RouterContextProvider>,
  groupId: string,
  url: string,
) {
  const group = getGroup(context);
  if (!canManageEmergencyContacts(group.role)) throw redirect(appUrls.profile(group.id));
  const { user, db } = context.get(sessionContext);
  const add = new URL(url).searchParams.get(EMERGENCY_ADD_PARAM);
  const [members, rows, added] = await Promise.all([
    loadMemberDetailRows(db, groupId),
    loadEmergencyContactRows(db, groupId),
    add ? readRows<ProviderRow>(db, providerQuery(add)) : [],
  ]);
  const person = added[0] ? toProvider(added[0]) : null;
  const saved = person?.groupId === groupId && !person.deletedAt ? person : null;
  return {
    userId: user.id,
    members,
    contacts: toEmergencyContacts(rows),
    add: saved,
    addMemberId: saved?.memberId ?? members.find((m) => m.user_id === add)?.user_id ?? null,
  };
}

/** The inline number form's own intent: it saves at once, and leaves the sheet and its list as they are. */
export const PHONE_INTENT = "addPhone";

/** Save a member's phone numbers for this group, then wait for the device to have them, so they can be added. */
export async function saveMemberPhones(
  context: Readonly<RouterContextProvider>,
  groupId: string,
  form: FormData,
): Promise<ProfileSaved> {
  getGroup(context);
  const forUser = formString(form, FOR_USER_FIELD);
  const { phones, phoneRows } = phonesFromForm(form);
  if (!phones.length) {
    const message = textOf(profilePages)("emergency.phoneNeeded");
    return { ok: false, error: message, issues: [{ path: "phones.0.number", message }] };
  }
  try {
    const saved = await rpc.careGroup.updateMemberDetails(
      { groupId, userId: formString(form, "userId"), phones },
      { context: { forUser } },
    );
    await waitForMemberDetails(context.get(sessionContext).db, groupId, saved);
    feltSave("form");
    return { ok: true };
  } catch (e) {
    return failedProfileSave(e, forUser, (issues) => issuesForRows(issues, phoneRows));
  }
}

/** Save the posted list (see the module comment). */
export async function saveEmergencySheet(
  context: Readonly<RouterContextProvider>,
  groupId: string,
  form: FormData,
): Promise<ProfileSaved> {
  getGroup(context);
  const save = parseEmergencySave(form.get(EMERGENCY_FIELD));
  if (!save) return { ok: false, error: textOf(profilePages)("errors.wentWrong"), issues: [] };
  // Checked here first, so what's missing shows on its row.
  const parsed = emergencyListZSchema.safeParse(save);
  if (!parsed.success) {
    const refused = invalid(textOf(profilePages)("errors.check"), parsed.error);
    return { ...refused, issues: atDraftRows(save.people, refused.issues) };
  }

  const { db } = context.get(sessionContext);
  const forUser = formString(form, FOR_USER_FIELD);
  const before = await loadStoredEmergencyList(db, groupId);
  if (sameValue(before.contacts, save.people) && save.primaryUserId === undefined) return { ok: true };
  const undoable = editUndoGuard(forUser);
  let saved: StoredEmergencyList;
  try {
    saved = await saveEmergencyList(db, { groupId, forUser }, save);
  } catch (e) {
    return failedProfileSave(e, forUser, (issues) => atDraftRows(save.people, issues));
  }
  type Fields = { people: EmergencyRef[]; primaryUserId: string | null };
  await recordProfileEdit<Fields>({
    db,
    groupId,
    key: `emergency_list:${groupId}`,
    before: { people: before.contacts, primaryUserId: before.primaryUserId },
    after: { people: saved.contacts, primaryUserId: saved.primaryUserId },
    undoable,
    write: async ({ people, primaryUserId }) => {
      // Only the primary changed: the list stays as it is now, whoever changed it since.
      const list = people ?? (await loadStoredEmergencyList(db, groupId)).contacts;
      return rpc.careGroup.saveEmergencyList(
        { groupId, people: list, primaryUserId },
        { context: { forUser } },
      );
    },
  });
  return { ok: true };
}
