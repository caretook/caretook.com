import type { Refusal } from "~/lib/core/api";
import type { Refused } from "./forUser";
import type { InviteRow } from "./invites";

import { load } from "~/lib/core/api";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { failedSave } from "../api";
import { contactIn } from "./contactField";
import { asShownTo, refusedAs } from "./forUser";
import { emailInviteRoles, inviteRefusal, parseInviteForm } from "./invites";

// How the Members page reads and changes invites. Invites don't sync (they
// carry addresses), so they come from the API: online, for owners and admins only.

/** What an invite action returns: a sent invite says to whom, a new one its id. */
export type InviteActionResult = { ok: true; sentTo?: string; inviteId?: string } | Refusal;

/**
 * The group's waiting and recently declined invites, or none (offline, or not
 * a manager). A lost session, or someone else's, goes to sign-in.
 */
export const loadInvites = async (
  request: Request,
  forUser: string,
  groupId: string,
  myRole: string | null,
  online: boolean,
) => {
  if (!online || !emailInviteRoles(myRole).length) return [] as InviteRow[];
  try {
    return (await load(
      request,
      rpc.invite.listForGroup({ groupId }, { context: { forUser } }),
    )) as InviteRow[];
  } catch (e) {
    // Lost the connection since the page started loading.
    if (e instanceof TypeError) return [];
    throw e;
  }
};

export const INVITE_INTENTS = ["invite", "resendInvite", "revokeInvite"] as const;
export const isInviteIntent = (intent: string) => (INVITE_INTENTS as readonly string[]).includes(intent);

/** The Members page's invite intents (`invite`, `resendInvite`, `revokeInvite`), through the API. */
export const inviteAction = async (
  intent: string,
  form: FormData,
  groupId: string,
  myRole: string | null,
): Promise<InviteActionResult | Refused> => {
  const named = asShownTo(form);
  try {
    if (intent === "invite") {
      const parsed = parseInviteForm(
        {
          email: formString(form, "email"),
          role: formString(form, "role"),
          attested: formString(form, "attested"),
          language: formString(form, "language"),
        },
        myRole,
      );
      if (!parsed.ok) return parsed;
      const sent = await rpc.invite.createEmail(
        { groupId, ...parsed.data, ...contactIn(form), attested: true },
        named,
      );
      return { ok: true, sentTo: sent.email ?? parsed.data.email, inviteId: sent.id };
    }
    const id = formString(form, "inviteId");
    if (intent === "resendInvite") {
      const sent = await rpc.invite.resend({ id }, named);
      return { ok: true, sentTo: sent.email ?? "" };
    }
    await rpc.invite.revoke({ id }, named);
    return { ok: true };
  } catch (e) {
    return refusedAs(e, form, failedSave(e, inviteRefusal));
  }
};
