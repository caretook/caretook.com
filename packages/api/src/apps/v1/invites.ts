import type { AppCallContext, AppEndpoint } from "./table";

import { appGroupService, appInviteService, inviteEmailZ, isError, newError } from "@caretook/data";
import { isManagerRole } from "@caretook/data/permissions";
import { appRoleZSchema, ATTESTATION_TEXT } from "@caretook/data/schema";
import { deliverSoon } from "@caretook/notifications";
import { z } from "zod";
import { iso } from "../../dto";
import { needsTwoFactor } from "../../procedures";
import { appInviteMailer } from "../appInvites";
import { callerOf, defineEndpoint } from "./table";

// The apps' API's group invites: a group's owners and admins invite someone
// by email, in the app's name, to an app role or as an admin, and cancel a
// waiting invite. Who may and what is refused is `appInviteService`'s; an
// invite that passes its input, group and two-factor checks counts against
// the sender's hourly invite emails (`inviteEmail`, shared with Caretook's
// own invites), and an `admin` one follows Caretook's two-factor rule for
// managers.

const ADMIN_ROLE = "admin";

/** What an admin can open in Caretook, as the description tells apps to say it. */
const ADMIN_OPENS =
  "An admin is a member of the group in Caretook too: they can open its care records there (the timeline, notes, vitals, medications and providers) and invite and manage its people.";

const inviteInput = z
  .object({
    email: inviteEmailZ,
    role: z
      .union([z.literal(ADMIN_ROLE), appRoleZSchema])
      .describe("`admin`, or one of the app's own roles (a short lower-case word). Never `owner`."),
    attested: z
      .boolean()
      .optional()
      .describe("Required, and `true`, for `admin`: the person inviting confirmed the attestation."),
  })
  .superRefine((input, issues) => {
    if (isManagerRole(input.role) && input.attested !== true) {
      issues.addIssue({
        code: "custom",
        path: ["attested"],
        message: "An admin invite needs `attested: true`",
      });
    }
  });

const sentSchema = z.object({
  id: z.string().describe("The invite's id: cancel it by this."),
  email: z.string(),
  role: z.string(),
  expiresAt: z.string().describe("When its link stops working (ISO 8601)."),
});

const SEND_DESCRIPTION = [
  "Owners and admins only. Caretook emails the invite in the app's name, naming the group and who sent it; the person makes their account from it (or signs in with theirs) and gets the role. The link is only in the email.",
  "",
  `\`admin\`: ${ADMIN_OPENS} Before sending, the app must tell the person inviting so, and have them confirm, in Caretook's words: "${ATTESTATION_TEXT}" Then send \`attested: true\`. The person invited agrees to what the group shares before joining. Once Caretook asks for two-factor sign-in, an admin invite needs it on (403 \`twoFactorRequired\`).`,
  "",
  "409: `alreadyInvited` (an invite to the address waits), `alreadyHasRole` (they have this role or a higher one here), `alreadyInCaretookGroup` (an admin invite to someone already in the group in Caretook: change their role there), `appInviteLimit` (the app's invites for today are used up). 403 `invitesUnavailable`: Caretook isn't sending invites for now. Invites also count against the person's hourly limit on invite emails (a 429).",
].join("\n");

/** The token's person, as the service takes an actor, its app, and the path's group. */
const scopeOf = (ctx: AppCallContext) => {
  const { authUser, app } = callerOf(ctx);
  return { actor: { authUser }, appId: app.id, groupId: ctx.params.groupId! };
};

export const INVITE_ENDPOINTS: readonly AppEndpoint[] = [
  defineEndpoint({
    id: "inviteToGroup",
    method: "POST",
    path: "/groups/{groupId}/invites",
    summary: "Invite someone to a care group by email",
    description: SEND_DESCRIPTION,
    access: "app_groups",
    userLimit: "inviteEmail",
    input: inviteInput,
    output: sentSchema,
    status: 201,
    handler: async ({ email, role, attested }, ctx) => {
      const { actor, appId, groupId } = scopeOf(ctx);
      // A group out of reach is a 404, and another role a 403, before two-factor is named.
      const group = await appGroupService.get(actor, { appId, groupId });
      if (isError(group)) return group;
      if (!isManagerRole(group.role)) return newError({ code: "appGroupService:managersOnly" });
      if (isManagerRole(role) && (await needsTwoFactor(actor.authUser, { asManager: true }))) {
        return newError({ code: "twoFactor:required" });
      }
      const reached = await ctx.countUserLimit();
      if (reached) return reached;
      const sent = await appInviteService.sendToGroup(
        actor,
        { appId, groupId, email, role, ...(attested === undefined ? {} : { attested }) },
        { mail: appInviteMailer },
      );
      if (isError(sent)) return sent;
      if (sent.queued) deliverSoon(sent.queued);
      return {
        id: sent.invite.id,
        email: sent.invite.email,
        role: sent.invite.role ?? role,
        expiresAt: iso(sent.invite.expiresAt),
      };
    },
  }),
  defineEndpoint({
    id: "cancelGroupInvite",
    method: "DELETE",
    path: "/groups/{groupId}/invites/{inviteId}",
    summary: "Cancel a waiting invite to a care group",
    description:
      "Owners and admins only, whoever sent it: its link stops working at once. An invite already used, cancelled or unknown is a 404.",
    access: "app_groups",
    output: null,
    status: 204,
    handler: async (_input, ctx) => {
      const { actor, appId, groupId } = scopeOf(ctx);
      const cancelled = await appInviteService.cancelInGroup(actor, {
        appId,
        groupId,
        inviteId: ctx.params.inviteId!,
      });
      return isError(cancelled) ? cancelled : null;
    },
  }),
];
