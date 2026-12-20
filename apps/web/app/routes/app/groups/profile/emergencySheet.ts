import type { RouterContextProvider } from "react-router";
import type { ActionResult } from "~/lib/core/api";
import type { EmergencySave } from "~/lib/profiles/emergencyList";
import type { SyncDb } from "~/lib/sync";
import type { ProfileSaved } from "~/lib/profiles/profileSave";

import { profilePages } from "@caretook/data/i18n";
import { outsideContactsZSchema } from "@caretook/data/schema";
import { redirect } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import {
  draftToSave,
  EMERGENCY_FIELD,
  initialDraft,
  outsideFieldName,
  parseEmergencySave,
} from "~/lib/profiles/emergencyList";
import { issuesForRows, phonesFromForm } from "~/lib/core/contactForm";
import { formString } from "~/lib/core/form";
import { getGroup } from "~/lib/app-shell/group";
import { emergencyRefs } from "~/lib/profiles/emergencyMatches";
import { toRecipientDetails } from "~/lib/profiles/recipientDetails";
import { rpc } from "~/lib/core/rpc";
import { sessionContext } from "~/lib/auth/session";
import {
  loadMemberDetailRows,
  waitForEmergencyList,
  waitForMemberDetails,
} from "~/lib/care-groups/members.sync";
import { loadRecipientDetailsRows } from "~/lib/profiles/recipientDetails.sync";
import { textOf } from "~/lib/i18n/text";
import { failedProfileSave } from "~/lib/profiles/profileSave";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { editUndoGuard, sameValue } from "~/lib/app-shell/editUndo";
import { recordProfileEdit } from "./profileUndo";
import { canManageEmergencyContacts } from "@caretook/data/domain";

// The `profile/emergency` sheet's loader and save (owners and admins only).
// The save is up to three online calls, in order: the outside contacts, the
// whole list's order, then the primary contact, each only when it differs from
// the device's copy (a save left as it opened writes nothing). Each names the
// user the sheet was shown to, and the first one refused ends the save. Then it waits for the list
// to sync back, so the profile shows it when the sheet closes, and offers Undo
// (`recordProfileEdit`): the same calls, only for the parts the save changed.

/** The members and outside contacts as the device has them; anyone but a manager lands on the profile. */
export async function loadEmergencySheet(context: Readonly<RouterContextProvider>, groupId: string) {
  const group = getGroup(context);
  if (!canManageEmergencyContacts(group.role)) throw redirect(appUrls.profile(group.id));
  const { user, db } = context.get(sessionContext);
  const [members, [row]] = await Promise.all([
    loadMemberDetailRows(db, groupId),
    loadRecipientDetailsRows(db, groupId),
  ]);
  return { userId: user.id, members, outside: toRecipientDetails(row).outsideContacts };
}

/**
 * The list as the device has it, for Undo: the stored order and primary contact
 * as they are (an outside contact off the list stays off it, a primary contact
 * off the list stays primary), and the outside contacts in the shape and order
 * the sheet sends them, so a save that left them alone doesn't count as a change.
 */
const storedList = async (db: SyncDb, groupId: string): Promise<EmergencySave> => {
  const [members, [row]] = await Promise.all([
    loadMemberDetailRows(db, groupId),
    loadRecipientDetailsRows(db, groupId),
  ]);
  const outside = toRecipientDetails(row).outsideContacts;
  return {
    outside: draftToSave(initialDraft(members, outside)).outside,
    order: emergencyRefs(members, outside),
    primaryUserId: members.find((m) => !!m.is_primary_contact)?.user_id ?? null,
  };
};

/**
 * The save with its outside contacts in the stored order when they are the
 * same contacts with the same fields (the order on the list is `order`'s, so
 * a move alone leaves them as they were and they aren't written again).
 */
const withStoredOutsideOrder = (before: EmergencySave, save: EmergencySave): EmergencySave => {
  const byId = (cs: EmergencySave["outside"]) => [...cs].sort((a, b) => a.id.localeCompare(b.id));
  return sameValue(byId(before.outside), byId(save.outside)) ? { ...save, outside: before.outside } : save;
};

const invalid = (issues: { path: string; message: string }[]): ActionResult => ({
  ok: false,
  error: textOf(profilePages)("errors.check"),
  issues,
});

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
  const save: EmergencySave | null = parseEmergencySave(form.get(EMERGENCY_FIELD));
  if (!save) return { ok: false, error: textOf(profilePages)("errors.wentWrong"), issues: [] };

  // The outside contacts' fields, checked here first so errors show on their rows.
  const parsed = outsideContactsZSchema.safeParse(save.outside);
  if (!parsed.success) {
    return invalid(
      parsed.error.issues.flatMap(({ path, message }) => {
        const [index, field] = path;
        const id = typeof index === "number" ? save.outside[index]?.id : undefined;
        if (!id || (field !== "name" && field !== "relationship" && field !== "phone")) return [];
        return [{ path: outsideFieldName(id, field), message }];
      }),
    );
  }

  const { db } = context.get(sessionContext);
  const forUser = formString(form, FOR_USER_FIELD);
  const named = { context: { forUser } };
  const before = await storedList(db, groupId);
  const after = withStoredOutsideOrder(before, save);
  const undoable = editUndoGuard(forUser);
  const changed = (part: keyof EmergencySave) => !sameValue(before[part], after[part]);
  try {
    if (changed("outside"))
      await rpc.careGroup.updateOutsideContacts({ groupId, contacts: parsed.data }, named);
    if (changed("order")) await rpc.careGroup.setEmergencyContacts({ groupId, contacts: save.order }, named);
    if (changed("primaryUserId"))
      await rpc.careGroup.setPrimaryContact({ groupId, userId: save.primaryUserId }, named);
  } catch (e) {
    return failedProfileSave(e, forUser);
  }
  await waitForEmergencyList(db, groupId, save);
  await recordProfileEdit({
    db,
    groupId,
    key: `emergency_list:${groupId}`,
    before,
    after,
    undoable,
    // In the save's order: outside contacts back before the order names them.
    write: async (prior) => {
      if (prior.outside)
        await rpc.careGroup.updateOutsideContacts({ groupId, contacts: prior.outside }, named);
      if (prior.order) await rpc.careGroup.setEmergencyContacts({ groupId, contacts: prior.order }, named);
      if ("primaryUserId" in prior)
        await rpc.careGroup.setPrimaryContact({ groupId, userId: prior.primaryUserId ?? null }, named);
    },
  });
  return { ok: true };
}
