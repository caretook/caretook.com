import type { Refusal } from "~/lib/core/api";
import type { Refused } from "./forUser";
import type { JoinRequestRow, LinkRow } from "./linkRules";

import { load } from "~/lib/core/api";
import { formString } from "~/lib/core/form";
import { rpc } from "~/lib/core/rpc";
import { failedSave } from "../api";
import { contactIn } from "./contactField";
import { asShownTo, refusedAs } from "./forUser";
import { inviteRefusal } from "./invites";
import { DEFAULT_INVITE_OPTIONS, linkRoles, parseLinkForm, requestRefusal } from "./linkRules";

// How the Members page reads and changes invite links and join requests.
// Neither syncs (requests carry addresses, links their tokens), so both come
// from the API: online, for owners and admins only. Revoking a link is the
// email invites' `revokeInvite` (inviteApi.ts).

/** A link just made: its invite's id, its token, and the role it gives. */
export type MadeLink = { id: string; token: string; role: string };

export type LinkActionResult = { ok: true; created?: boolean; link?: MadeLink } | Refusal;

/**
 * The group's links and waiting requests, and what the invite controls may
 * offer (admin settings), or none (offline, or not a manager).
 * A lost session, or someone else's, goes to sign-in.
 */
export const loadLinksAndRequests = async (
  request: Request,
  forUser: string,
  groupId: string,
  myRole: string | null,
  online: boolean,
) => {
  const named = { context: { forUser } };
  const none = {
    links: [] as LinkRow[],
    requests: [] as JoinRequestRow[],
    inviteOptions: DEFAULT_INVITE_OPTIONS,
  };
  if (!online || !linkRoles(myRole).length) return none;
  try {
    const [links, requests, inviteOptions] = await load(
      request,
      Promise.all([
        rpc.invite.listLinks({ groupId }, named),
        rpc.joinRequest.list({ groupId }, named),
        rpc.invite.options({ groupId }, named),
      ]),
    );
    return {
      links: links as LinkRow[],
      requests: requests as JoinRequestRow[],
      inviteOptions,
    };
  } catch (e) {
    // Lost the connection since the page started loading.
    if (e instanceof TypeError) return none;
    throw e;
  }
};

export const LINK_INTENTS = ["createLink", "approveRequest", "declineRequest"] as const;
export const isLinkIntent = (intent: string) => (LINK_INTENTS as readonly string[]).includes(intent);

/** The Members page's link and request intents, through the API. */
export const linkAction = async (
  intent: string,
  form: FormData,
  groupId: string,
  myRole: string | null,
): Promise<LinkActionResult | Refused> => {
  const named = asShownTo(form);
  try {
    if (intent === "createLink") {
      const parsed = parseLinkForm(
        {
          role: formString(form, "role"),
          expiresInDays: formString(form, "expiresInDays"),
          maxUses: formString(form, "maxUses"),
        },
        myRole,
      );
      if (!parsed.ok) return parsed;
      const made = await rpc.invite.createLink({ groupId, ...parsed.data, ...contactIn(form) }, named);
      return {
        ok: true,
        created: true,
        link: { id: made.invite.id, token: made.token, role: parsed.data.role },
      };
    }
    const id = formString(form, "requestId");
    if (intent === "approveRequest") await rpc.joinRequest.approve({ id }, named);
    else await rpc.joinRequest.decline({ id }, named);
    return { ok: true };
  } catch (e) {
    return refusedAs(
      e,
      form,
      failedSave(e, (err) => requestRefusal(err) ?? inviteRefusal(err)),
    );
  }
};
