import type { ContactNoticeAnswer } from "@caretook/data/schema";
import type { Answered } from "~/lib/auth/refusedFor";
import type { MemberDetails } from "~/lib/profiles/memberDetails";
import type { SyncDb } from "~/lib/sync";
import type { MemberSaveResult } from "./MemberDetailsForm";

import { members as membersText } from "@caretook/data/i18n";
import { ORPCError } from "@orpc/client";
import { redirect } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { refusedFor } from "~/lib/auth/refusedFor";
import {
  waitForMemberDetails,
  waitForMemberRole,
  waitForMembershipGone,
} from "~/lib/care-groups/members.sync";
import { load, refuse, toActionResult } from "~/lib/core/api";
import { issuesForRows } from "~/lib/core/contactForm";
import { formString } from "~/lib/core/form";
import { parseJson } from "~/lib/core/json";
import { rpc } from "~/lib/core/rpc";
import { errorText } from "~/lib/i18n/errorText";
import { textOf } from "~/lib/i18n/text";
import { detailsFromForm } from "~/lib/profiles/memberDetails";
import { isNetworkError } from "~/lib/sync/networkError";
import { failedSave, failedSaveFor } from "../api";
import { MEMBER_ROLES } from "../groupSettings";
import { type ContactDifference, NOTICE_FIELD, type NoticeAnswered } from "./ContactNotice";
import { asShownTo, FOR_USER_FIELD, refusedAs } from "./forUser";
import { ROLE_FIELD } from "./MemberDetailsForm";

// What is changed of one member, the same from the Members page and from
// their own page: their role and details, your answer to a detail that differs
// from your account's, and removing them or leaving. All through the API.

/** None, for notices the server or the connection didn't give; any other error is thrown on. */
export const noDifferences = (e: unknown): ContactDifference[] => {
  if (e instanceof TypeError || e instanceof ORPCError) return [];
  throw e;
};

/** Your notices in the group: none when they can't be read, as the page is whole without them. */
export const loadDifferences = async (
  request: Request,
  groupId: string,
  forUser: string,
): Promise<ContactDifference[]> => {
  try {
    return await rpc.me.contactNotices({ groupId }, { context: { forUser } });
  } catch (e) {
    // A lost session still goes to sign-in, as every read's does.
    if (e instanceof ORPCError && e.code === "UNAUTHORIZED") return load(request, Promise.reject(e));
    return noDifferences(e);
  }
};

/**
 * The action of a member's intent (`updateDetails`, `answerNotice`,
 * `removeMember`), as the user the page was shown to; null for any other.
 * Leaving goes to the app's home.
 */
export async function memberAction(
  intent: string,
  form: FormData,
  groupId: string,
  db: SyncDb,
): Promise<Answered | Answered<MemberSaveResult> | NoticeAnswered | null> {
  const t = textOf(membersText);
  const forUser = formString(form, FOR_USER_FIELD);
  const named = asShownTo(form);
  try {
    if (intent === "updateDetails") {
      // The details first: they can be refused field by field. A role only if chosen in this sheet.
      const chosen = formString(form, ROLE_FIELD.role);
      const role = MEMBER_ROLES.find((known) => known === chosen);
      const changed = form.has(ROLE_FIELD.role) && chosen !== formString(form, ROLE_FIELD.before);
      if (changed && !role) return { ok: false, error: t("chooseRole"), issues: [] };
      const { refused, saved } = await saveDetails(db, groupId, form);
      if (refused || !changed || !role) return refused ?? { ok: true };
      const userId = formString(form, "userId");
      try {
        await rpc.careGroup.changeRole({ groupId, userId, role }, named);
      } catch (e) {
        // The details are saved all the same: the sheet, still open, counts from them.
        return await refusedFor(e, forUser, { ...failedSave(e, memberRefusal), details: saved });
      }
      await waitForMemberRole(db, { groupId, userId, role });
      return { ok: true };
    }
    if (intent === "answerNotice") {
      const answer = parseJson(formString(form, NOTICE_FIELD)) as ContactNoticeAnswer;
      const { answered } = await rpc.me.answerContactNotice({ groupId, ...answer }, named);
      return answered ? { ok: true } : { ok: true, changed: true };
    }
    if (intent === "removeMember") {
      const userId = formString(form, "userId");
      await rpc.careGroup.removeMember({ groupId, userId }, named);
      if (userId !== forUser) return { ok: true };
      // You left. `/app` reads the local copy, so wait for the group to go
      // from it first (otherwise `/app` would send you straight back here).
      await waitForMembershipGone(db, { groupId, userId });
      throw redirect(appUrls.home());
    }
    return null;
  } catch (e) {
    return failedSaveFor(e, forUser, memberRefusal);
  }
}

/**
 * Save a member's details: only what was changed in the sheet (nothing
 * changed saves nothing), then wait for the row to have them. Answers what
 * refused them, or what the sheet's next save differs from (neither when nothing changed).
 */
const saveDetails = async (
  db: SyncDb,
  groupId: string,
  form: FormData,
): Promise<{ refused?: Answered; saved?: MemberDetails }> => {
  const { input, phoneRows, after } = detailsFromForm(form);
  if (!Object.keys(input).length) return {};
  try {
    const saved = await rpc.careGroup.updateMemberDetails(
      { groupId, userId: formString(form, "userId"), ...input },
      asShownTo(form),
    );
    await waitForMemberDetails(db, groupId, saved);
    return { saved: after };
  } catch (e) {
    const result = isNetworkError(e) ? refuse(textOf(membersText)("offline")) : toActionResult(e);
    if (result.ok || !result.issues.length) return { refused: await refusedAs(e, form, result) };
    const refused = refuse(textOf(membersText)("details.check"), issuesForRows(result.issues, phoneRows));
    return { refused };
  }
};

/**
 * What a refused member change says. The membership rules' own messages are
 * written for people (owner only, the last owner), so they're shown as they
 * are; a member who has already gone is said plainly.
 */
const memberRefusal = (e: unknown): string | null => {
  if (!(e instanceof ORPCError)) return null;
  const code = (e.data as { code?: unknown } | undefined)?.code;
  if (typeof code !== "string" || !code.startsWith("careGroupMemberService:")) return null;
  if (code === "careGroupMemberService:notFound") return textOf(membersText)("list.gone");
  return errorText(e);
};
