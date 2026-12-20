import type { Tx } from "../db";
import type { WaitlistFilter, WaitlistInviteState, WaitlistJoinInput } from "../db/schema";
import type { AppError } from "../errors";
import type { WaitlistEntryModel } from "../models";
import type { ServiceContext, ServiceSelectArgs } from "./types";
import type { Language } from "../db/schema/app-shell/language";

import { DEFAULT_PAGE_SIZE } from "../constants";
import { withTransaction } from "../db";
import {
  auditChanges,
  codeState,
  emailMatches,
  normalizeAccessCode,
  publicEmailZ,
  WAITLIST_INVITE_DAYS,
  waitlistInviteState,
  waitlistJoinZSchema,
} from "../db/schema";
import { isError, newError } from "../errors";
import { accessCodeModel, waitlistEntryModel } from "../models";
import * as accessCodeService from "./accessCodeService";
import * as adminAuditService from "./adminAuditService";
import { isSuppressed } from "./emailSuppressionService";
import { auditActorId, staffRefusal } from "./staffAccess";
import type { SpamVerdict } from "../domain/marketing/publicFormRules";
import { spamVerdict } from "../domain/marketing/publicFormRules";

export const schemaName = waitlistEntryModel.schemaName;

type K = typeof schemaName;

// The waitlist. Anyone may join from the public form, and our demo site's
// server joins an address for its visitor (`joinFromDemo`); staff (global admin) read the list. Joining again with the same address
// (any case) updates the entry, and the answer is the same either way, so the
// form never says who's already on the list.

export type JoinResult =
  { stored: true; entry: WaitlistEntryModel } | { stored: false; verdict: Exclude<SpamVerdict, "ok"> };

/**
 * Join the waitlist from the public form, as the system. A submission that
 * trips a spam rule (the honeypot, or too fast) stores nothing; the caller
 * thanks it all the same.
 */
export const join = async (input: WaitlistJoinInput) => {
  const parsed = waitlistJoinZSchema.safeParse(input);
  if (!parsed.success) {
    return newError({
      code: "publicForms:invalid",
      meta: { issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
    });
  }
  const { website, elapsedMs, ...fields } = parsed.data;
  const verdict = spamVerdict({ website, elapsedMs });
  if (verdict !== "ok") return { stored: false, verdict } satisfies JoinResult;

  const source = fields.source && Object.values(fields.source).some(Boolean) ? fields.source : null;
  const entry = await waitlistEntryModel.upsertByEmail({
    email: fields.email,
    firstName: fields.firstName ?? null,
    caringFor: fields.caringFor ?? null,
    heardFrom: fields.heardFrom ?? null,
    source,
    language: fields.language ?? null,
  });
  if (isError(entry)) return entry;
  return { stored: true, entry } satisfies JoinResult;
};

/**
 * Join the waitlist from the demo site, as the system: the address alone,
 * with the source page `demo`. The caller is our own server, vouched for by a
 * shared secret, never a public form, so the spam rules (the honeypot, the
 * form time) don't apply. A known address keeps its name, caring-for and
 * heard-from; its source becomes `demo`, as the latest join's source wins.
 * `language`: the demo page's they joined from; left out, a known address keeps its own.
 */
export const joinFromDemo = async (email: string, language?: Language) => {
  const parsed = publicEmailZ.safeParse(email);
  if (!parsed.success) {
    return newError({
      code: "publicForms:invalid",
      meta: { issues: parsed.error.issues.map((i) => ({ path: "email", message: i.message })) },
    });
  }
  const entry = await waitlistEntryModel.upsertByEmail({
    email: parsed.data,
    firstName: null,
    caringFor: null,
    heardFrom: null,
    source: { page: "demo" },
    language: language ?? null,
  });
  if (isError(entry)) return entry;
  return { stored: true, entry } satisfies JoinResult;
};

/** Staff: entries, scoped by the permission map (global admin only). */
export const list = (ctx: ServiceContext, opts: ServiceSelectArgs<K> = {}) =>
  waitlistEntryModel.list({
    ...ctx,
    ...opts,
    paginate: opts.paginate ?? { page: 1, limit: DEFAULT_PAGE_SIZE },
  });

export const getById = (ctx: ServiceContext, id: string) => waitlistEntryModel.getById(id, ctx);

/** Staff: one page of the entries matching `filter`, newest first, with the matching count. */
export const search = (
  ctx: ServiceContext,
  filter: Partial<WaitlistFilter> = {},
  page: { page?: number; limit?: number } = {},
) =>
  waitlistEntryModel.search({
    ...ctx,
    filter,
    paginate: { page: page.page ?? 1, limit: page.limit ?? DEFAULT_PAGE_SIZE },
  });

/**
 * Staff: every entry matching `filter`, newest first, in one query (for the
 * CSV export, so it holds exactly what the filtered list counted).
 */
export const exportAll = async (ctx: ServiceContext, filter: Partial<WaitlistFilter> = {}) => {
  const res = await waitlistEntryModel.search({ ...ctx, filter });
  return isError(res) ? res : res.data;
};

/**
 * Staff (`waitlist.read`): where each entry's latest invite stands, by entry
 * id, read from its access code in one query. An entry never invited, or
 * whose code was deleted, has none.
 */
export const inviteStates = async (
  ctx: ServiceContext,
  entries: readonly { id: string; inviteCodeId: string | null }[],
  now: Date = new Date(),
): Promise<Map<string, WaitlistInviteState> | AppError> => {
  const refused = staffRefusal(ctx, "waitlist.read");
  if (refused) return refused;
  const ids = [...new Set(entries.flatMap((e) => (e.inviteCodeId ? [e.inviteCodeId] : [])))];
  if (ids.length === 0) return new Map();
  const codes = await accessCodeModel.list({ ...ctx, filter: { id: { type: "inArray", value: ids } } });
  if (isError(codes)) return codes;
  const stateOf = new Map(codes.data.map((code) => [code.id, waitlistInviteState(code, now)]));
  return new Map(
    entries.flatMap((e) => {
      const state = e.inviteCodeId ? stateOf.get(e.inviteCodeId) : undefined;
      return state ? [[e.id, state] as const] : [];
    }),
  );
};

/**
 * What a waitlist invite's email needs: the address, their first name, the
 * language of the page they joined from (null: English) and the one-use code.
 */
export type WaitlistInviteEmail = {
  to: string;
  firstName: string | null;
  language: Language | null;
  codeId: string;
  code: string;
  expiresAt: string;
};

/** Queues the invite's email in the service's transaction (the API's `waitlistInvite`). */
export type WaitlistInviteMailer = (email: WaitlistInviteEmail, tx: Tx) => Promise<{ id: string } | AppError>;

/** The label of a waitlist invite's access code, in /admin/access-codes. */
export const inviteCodeLabel = (email: string) => `Waitlist invite: ${email}`;

/**
 * Staff (`accessCodes.write`): email the entry `id` a one-use access code
 * for /join, in one transaction with the entry locked: the code (and its
 * `accessCode.create` entry), the queued email, the invited-at and a
 * `waitlist.invite` entry. Sending again first revokes the earlier code if
 * nobody used it. A suppressed address gets nothing (`waitlistService:suppressed`).
 * Returns the queued email's id, for the caller to deliver after commit.
 */
export const invite = (
  ctx: ServiceContext,
  input: { id: string },
  { mail }: { mail: WaitlistInviteMailer },
) =>
  withTransaction(async (tx) => {
    const refused = staffRefusal(ctx, "accessCodes.write");
    if (refused) return refused;
    const entry = await waitlistEntryModel.lockById(input.id, tx);
    if (isError(entry)) return entry;
    if (!entry) return newError({ code: "waitlistService:notFound" });
    const suppressed = await isSuppressed(entry.email);
    if (isError(suppressed)) return suppressed;
    if (suppressed) return newError({ code: "waitlistService:suppressed" });

    const staff = { ...ctx, tx };
    let revoked: string | null = null;
    if (entry.inviteCodeId) {
      const earlier = await accessCodeModel.getById(entry.inviteCodeId, staff);
      if (isError(earlier)) return earlier;
      if (earlier && codeState({ code: earlier }) === "usable") {
        const done = await accessCodeService.revoke(staff, earlier.id);
        if (isError(done)) return done;
        revoked = earlier.code;
      }
    }

    const code = await accessCodeService.create(staff, {
      label: inviteCodeLabel(entry.email),
      expiresInDays: WAITLIST_INVITE_DAYS,
      maxUses: 1,
    });
    if (isError(code)) return code;
    const queued = await mail(
      {
        to: entry.email,
        firstName: entry.firstName,
        language: entry.language,
        codeId: code.id,
        code: code.code,
        expiresAt: code.expiresAt,
      },
      tx,
    );
    if (isError(queued)) return queued;

    const invited = await waitlistEntryModel.markInvited(
      entry.id,
      { invitedAt: new Date().toISOString(), inviteCodeId: code.id },
      tx,
    );
    if (isError(invited)) return invited;
    const recorded = await adminAuditService.record(tx, {
      actorId: auditActorId(ctx),
      action: "waitlist.invite",
      changes: auditChanges(
        { email: null, invitedAt: entry.invitedAt, code: revoked },
        { email: entry.email, invitedAt: invited.invitedAt, code: code.code },
        ["email", "invitedAt", "code"],
      ),
    });
    if (isError(recorded)) return recorded;
    return { entry: invited, queued: queued.id, revoked: revoked !== null };
  }, ctx);

/**
 * Whether `address` is the inbox a waitlist invite's access code `code` was
 * emailed to (the same inbox key: case, Gmail dots and `+tags` match), so a
 * sign-up with that code and address proves the address (B-3103). False for
 * a plain staff code, an earlier invite's revoked code, any other address and
 * a code that isn't one. As the system, in sign-up's transaction: it doesn't
 * say whether the code can still be used (redeeming it does).
 */
export const invitedAddressMatches = async (tx: Tx, { code, address }: { code: string; address: string }) => {
  const normalized = normalizeAccessCode(code);
  if (!normalized) return false;
  const row = await accessCodeModel.getByCode(normalized, { tx });
  if (isError(row)) return row;
  if (!row) return false;
  const entry = await waitlistEntryModel.getByInviteCodeId(row.id, tx);
  if (isError(entry)) return entry;
  return !!entry && emailMatches(entry, { email: address });
};
