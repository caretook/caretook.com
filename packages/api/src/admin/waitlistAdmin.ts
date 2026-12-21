import type { WaitlistEntryModel, WaitlistInviteMailer } from "@caretook/data";
import type { WaitlistInviteState } from "@caretook/data/schema";

import { waitlistFilterZSchema, waitlistService } from "@caretook/data";
import { deliverSoon, notify } from "@caretook/notifications";
import { z } from "zod";
import { iso } from "../dto";
import { unwrap } from "../errors";
import { staffProcedure } from "../procedures";

// `admin.waitlist.*`: the waitlist for Caretook staff
// (admin and support; a group's owner gets a 403 like anyone else). Each row
// is exactly what the visitor typed into the form, plus when they joined
// and when staff last invited them and where that invite stands (unused,
// used, expired or revoked): no ids of who wrote it, nothing else
// about them. Staff who make access codes (`accessCodes.write`) send an
// invite: a one-use code in the `waitlistInvite` email, in the language of
// the page they joined from (English when none is known).

/** Rows per page on /admin/waitlist. */
export const WAITLIST_PAGE_SIZE = 50;

/** An entry as staff see it; `invite` is where its latest invite stands (`waitlistService.inviteStates`). */
export const toWaitlistEntry = (entry: WaitlistEntryModel, invite: WaitlistInviteState | null = null) => ({
  id: entry.id,
  email: entry.email,
  firstName: entry.firstName,
  caringFor: entry.caringFor,
  heardFrom: entry.heardFrom,
  source: entry.source,
  createdAt: iso(entry.createdAt),
  invitedAt: entry.invitedAt ? iso(entry.invitedAt) : null,
  invite,
});

/** The entries with where each one's invite stands. */
const withInvites = async (
  context: Parameters<typeof waitlistService.inviteStates>[0],
  entries: WaitlistEntryModel[],
) => {
  const states = unwrap(await waitlistService.inviteStates(context, entries));
  return entries.map((entry) => toWaitlistEntry(entry, states.get(entry.id) ?? null));
};
export type WaitlistEntryDto = ReturnType<typeof toWaitlistEntry>;

/** Queues `waitlistInvite` in the service's transaction, once per code. */
const inviteMailer =
  (actorId: string): WaitlistInviteMailer =>
  ({ to, firstName, language, codeId, code, expiresAt }, tx) =>
    notify("waitlistInvite", {
      to,
      // In the language of the page they joined from, unless their account has one saved.
      ...(language ? { fallbackLanguage: language } : {}),
      actor: { id: actorId },
      data: { code, ...(firstName ? { firstName } : {}) },
      idempotencyKey: `waitlistInvite:${codeId}`,
      expiresAt,
      tx,
    });

export const waitlistAdmin = {
  /** One page of the matching entries, newest first, and how many match in all. */
  list: staffProcedure("waitlist.read")
    .input(waitlistFilterZSchema.extend({ page: z.number().int().min(1).max(100_000).default(1) }))
    .handler(async ({ context, input: { page, ...filter } }) => {
      const res = unwrap(await waitlistService.search(context, filter, { page, limit: WAITLIST_PAGE_SIZE }));
      return {
        count: res.count,
        page,
        pageSize: WAITLIST_PAGE_SIZE,
        entries: await withInvites(context, res.data),
      };
    }),

  /** Every matching entry, newest first: what the CSV export holds. */
  export: staffProcedure("waitlist.read")
    .input(waitlistFilterZSchema)
    .handler(async ({ context, input }) =>
      withInvites(context, unwrap(await waitlistService.exportAll(context, input))),
    ),
  /**
   * Email the entry a one-use access code; sending again revokes the earlier
   * code if unused. A suppressed address gets nothing (a 409 saying so).
   */
  invite: staffProcedure("accessCodes.write")
    .input(z.object({ id: z.uuid() }))
    .handler(async ({ context, input }) => {
      const sent = unwrap(
        await waitlistService.invite(context, input, { mail: inviteMailer(context.authUser.id) }),
      );
      deliverSoon(sent.queued);
      return { ...toWaitlistEntry(sent.entry, "unused"), revoked: sent.revoked };
    }),
};
