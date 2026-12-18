import type { AppInviteEmail, AppInviteMailer } from "@caretook/data";

import { createHash } from "node:crypto";
import { signUpWithTicket } from "@caretook/auth";
import { appInviteService, inviteEmailZ, inviteState, withTransaction } from "@caretook/data";
import { deliverSoon, notify } from "@caretook/notifications";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { iso } from "../dto";
import { unwrap } from "../errors";
import { authedProcedure, limitedProcedure, optionalAuthUser, publicProcedure } from "../procedures";

// `app.invite.*`: email invites to make a Caretook account in an app's name.
// The app's admins list, send, resend and cancel them (anyone else is
// answered as for an unknown app); the person invited previews, signs up or,
// with an account already, accepts, with the token from their email. Each
// email is queued in the invite's transaction and delivered after commit. The
// raw token is only ever in the email: no procedure returns one.

const id = z.uuid();
const slug = z.string().min(1).max(200);
/** Invite tokens are 32 random bytes, base64url. */
const token = z
  .string()
  .min(20)
  .max(200)
  .regex(/^[A-Za-z0-9_-]+$/);

const hashed = (value: string) => createHash("sha256").update(value).digest("base64url");

/**
 * Queues `appInvite` in the service's transaction, in the invitee's saved
 * language, else English; an invite to a care group names it. The idempotency key is `appInvite:<invite id>:<token hash>`.
 */
export const appInviteMailer: AppInviteMailer = ({ invite, token: raw, app, senderName, groupName }, tx) =>
  notify("appInvite", {
    to: invite.email,
    ...(invite.sentBy ? { actor: { id: invite.sentBy } } : {}),
    data: {
      appName: app.name,
      appSlug: app.slug,
      hasLogo: app.hasLogo,
      ...(senderName ? { inviterName: senderName } : {}),
      ...(groupName ? { groupName } : {}),
      token: raw,
    },
    idempotencyKey: `appInvite:${invite.id}:${hashed(raw)}`,
    tx,
  });

/** A sent invite as the app's admins see it: never its token or hash. */
const toSent = (invite: AppInviteEmail["invite"]) => ({
  id: invite.id,
  email: invite.email,
  state: inviteState({ invite }),
  expiresAt: iso(invite.expiresAt),
  createdAt: iso(invite.createdAt),
});

export const appInvite = {
  /** The app's invites, whichever admin sent them, newest first, a page at a time. The app's admins. */
  list: authedProcedure
    .input(z.object({ slug, page: z.number().int().min(1).max(10_000).optional() }))
    .handler(async ({ context, input }) => unwrap(await appInviteService.listForAdmin(context, input))),

  /** Invite `email` to the app (the app's admins), under the app's daily limit. */
  send: limitedProcedure("inviteEmail")
    .input(z.object({ slug, email: inviteEmailZ }))
    .handler(async ({ context, input }) => {
      const sent = unwrap(await appInviteService.sendAsAdmin(context, input, { mail: appInviteMailer }));
      if (sent.queued) deliverSoon(sent.queued);
      return toSent(sent.invite);
    }),

  /** Send a waiting invite again with a new link (the old one stops working). The app's admins. */
  resend: limitedProcedure("inviteEmail")
    .input(z.object({ slug, id }))
    .handler(async ({ context, input }) => {
      const sent = unwrap(
        await appInviteService.resendAsAdmin(
          context,
          { slug: input.slug, inviteId: input.id },
          { mail: appInviteMailer },
        ),
      );
      if (sent.queued) deliverSoon(sent.queued);
      return toSent(sent.invite);
    }),

  /** Withdraw a waiting invite: its link stops working at once. The app's admins. */
  cancel: authedProcedure.input(z.object({ slug, id })).handler(async ({ context, input }) => {
    const cancelled = unwrap(
      await appInviteService.cancelAsAdmin(context, { slug: input.slug, inviteId: input.id }),
    );
    return toSent(cancelled);
  }),

  /**
   * What the link's holder sees: a usable invite gives its address, its
   * sender's name, the app's public view and, to a care group, the group's
   * name and the role; anything else only its state.
   */
  preview: publicProcedure.input(z.object({ token })).handler(async ({ input }) => {
    const found = unwrap(await appInviteService.preview(input.token));
    if (!found) return { state: "notFound" as const };
    if (found.state !== "usable" || !found.app) return { state: found.state };
    return {
      state: "usable" as const,
      email: found.email,
      senderName: found.senderName,
      app: found.app,
      group: found.group,
    };
  }),

  /**
   * Make an account from the invite: the invite's address, verified, with the
   * app's terms accepted (`appTerms`) and the invite accepted; Caretook's
   * terms are asked when it first opens Caretook. The client then signs in
   * with the password. An address with an account: `ticket:accountExists`.
   * `consent`: the person agreed to what a care group shares, which an
   * `admin` invite needs (`appInviteService:noConsent` without it).
   * `forNobody`: the page was shown to nobody signed in, so any session
   * refuses it before anything is looked at or made.
   */
  signUp: publicProcedure
    .input(
      z.object({
        token,
        name: z.string().trim().min(1).max(100),
        email: z.email().max(254),
        password: z.string().min(1).max(256),
        appTerms: z.literal(true),
        consent: z.literal(true).optional(),
        forNobody: z.literal(true).optional(),
      }),
    )
    .handler(async ({ context, input }) => {
      if (input.forNobody && (await optionalAuthUser(context))) throw new ORPCError("UNAUTHORIZED");
      const user = unwrap(
        await signUpWithTicket(
          {
            ticket: {
              kind: "appInvite",
              token: input.token,
              appTerms: input.appTerms,
              ...(input.consent ? { consent: true as const } : {}),
            },
            name: input.name,
            email: input.email,
            password: input.password,
          },
          // Limited per client IP and per email domain, as an email invite's.
          { clientIp: context.clientIp },
        ),
      );
      return { email: user.email, verified: user.emailVerified };
    }),

  /**
   * Accept the invite as the signed-in account, whose address must be the
   * invite's (Continue, for someone who already had an account). Twice is
   * fine. `consent` as for `signUp`.
   */
  accept: authedProcedure
    .input(z.object({ token, consent: z.literal(true).optional() }))
    .handler(async ({ context, input }) => {
      const userId = context.authUser.id;
      const consent = input.consent === true;
      const accepted = unwrap(
        await withTransaction((tx) => appInviteService.accept(tx, { token: input.token, userId, consent })),
      );
      return { appId: accepted.appId };
    }),
};
