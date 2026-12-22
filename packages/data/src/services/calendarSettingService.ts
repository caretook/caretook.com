import type { z } from "zod";
import type { GroupRoleName } from "../constants";
import type { MemberCalendarSetting, ReminderLead, ShareLevel, Tx } from "../db";
import type { Language } from "../db/schema";
import type { DosePushKind } from "../domain/medications/dosePush";
import type { ServiceContext } from "./types";

import { and, eq, inArray, like, or, sql } from "drizzle-orm";
import { isOwnerRole, SYSTEM_USER } from "../constants";
import { dbMayFail, txOrDb, withTransaction } from "../db";
import {
  calendarSettingsChangeZSchema,
  DEFAULT_REMINDER_LEADS,
  DETAILS_CONSENT_VERSION,
  hasDetailsConsent,
  DEFAULT_LANGUAGE,
  notificationOutboxSchema as outbox,
  savedOrDefault,
  shareLevel,
} from "../db/schema";
import { isError, newError } from "../errors";
import { careGroupMemberModel, careGroupModel, memberCalendarSettingModel, userModel } from "../models";
import { logError } from "../logging";
import { isSystemUser } from "../permissions";
import { readReminderUnsubscribeToken, reminderUnsubscribeToken } from "../utils/unsubscribeToken";
import { enqueue as enqueueCalendarPush } from "./calendarSyncService";
import { invalid } from "./invalid";

// A member's calendar settings for one care group: reminder
// emails, dose pings, the details consent, and their feed. Every member,
// viewers included, reads and writes only their own, through the model's
// `owned` scope; this checks they're in the group, records the consent with
// its version, and refuses details the group's owners forbid. No row reads
// as the defaults (reminders and dose pings off, the preset leads, generic).
//
// The owners' switch (`care_group.details_outside_allowed`) is here too:
// only owners change it. Turning it off makes everyone generic at once
// (shareLevel); members' recorded consent is kept for when it's back on.

export const schemaName = memberCalendarSettingModel.schemaName;

/** What the settings page, and later the feed, reminders and Google, read of a member's settings. */
export type CalendarSettingsView = {
  groupId: string;
  role: GroupRoleName;
  remindersOn: boolean;
  reminderLeads: ReminderLead[];
  /** Dose pings, each its own switch: when doses are due, and when they aren't marked an hour later. */
  doseDueOn: boolean;
  doseUnmarkedOn: boolean;
  detailsConsent: boolean;
  detailsConsentAt: string | null;
  detailsConsentVersion: string | null;
  /** They agreed, but to an older wording: `detailsConsent` is false until they agree again. */
  detailsConsentStale: boolean;
  /** The owners' switch: whether details may leave Caretook at all. */
  groupAllowsDetails: boolean;
  shareLevel: ShareLevel;
  /** The member's feed: whether one is live, and when its URL was last made. */
  feed: { active: boolean; rotatedAt: string | null };
};

const notMember = () => newError({ code: "calendarSettingService:notMember" });

/** The actor's role in `groupId`, or the not-a-member error (staff included). */
const roleIn = async (ctx: ServiceContext, groupId: string, tx?: Tx) => {
  if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
  const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
  if (isError(role)) return role;
  return role ?? notMember();
};

const ownRow = (ctx: ServiceContext, groupId: string, userId: string, tx?: Tx) =>
  memberCalendarSettingModel.get({
    ...ctx,
    tx,
    filter: { groupId: { type: "eq", value: groupId }, userId: { type: "eq", value: userId } },
  });

const groupAllows = async (ctx: ServiceContext, groupId: string, tx?: Tx) => {
  const group = await careGroupModel.getById(groupId, { ...ctx, tx });
  if (isError(group)) return group;
  if (!group) return notMember();
  return group.detailsOutsideAllowed;
};

const toView = (
  groupId: string,
  role: GroupRoleName,
  row: MemberCalendarSetting | null,
  groupAllowsDetails: boolean,
): CalendarSettingsView => {
  const detailsConsent = hasDetailsConsent({
    consentAt: row?.detailsConsentAt,
    consentVersion: row?.detailsConsentVersion,
  });
  return {
    groupId,
    role,
    remindersOn: row?.remindersOn ?? false,
    reminderLeads: row?.reminderLeads ?? [...DEFAULT_REMINDER_LEADS],
    doseDueOn: row?.doseDueOn ?? false,
    doseUnmarkedOn: row?.doseUnmarkedOn ?? false,
    detailsConsent,
    detailsConsentAt: row?.detailsConsentAt ?? null,
    detailsConsentVersion: row?.detailsConsentVersion ?? null,
    detailsConsentStale: !!row?.detailsConsentAt && !detailsConsent,
    groupAllowsDetails,
    shareLevel: shareLevel({ memberConsent: detailsConsent, groupAllowsDetails }),
    feed: { active: !!row?.feedTokenHash, rotatedAt: row?.feedRotatedAt ?? null },
  };
};

/**
 * The `last_error` of a reminder put aside when its member withdrew details
 * consent: skipped with its body emptied, and queued again without details by
 * the next sweep (`sweepReminders`) while its item is still ahead.
 */
export const DETAILS_WITHDRAWN = "detailsWithdrawn";

/** How the keys of `userId`'s reminders in `groupId` start; every member's there with no `userId`. */
const reminderKeys = (groupId: string, userId = "%") => `reminder:${userId}:${groupId}:`;

/** How the keys of `userId`'s dose pings in `groupId` start (`dosePushKey`), of one kind or both. */
const doseKeys = (groupId: string, userId: string, kind?: DosePushKind) =>
  `dose:${userId}:${groupId}:${kind ? `${kind}:` : ""}`;

/**
 * The queued reminders whose key starts with `keyStart` (`reminderKeys`,
 * `doseKeys`) that haven't gone, stopped in `tx`, with the change that ends
 * them (leaving, consent withdrawn, a switch off, details kept in): a
 * waiting one, a failed send's retry included, is skipped (`because`) with its
 * body emptied; one being sent expires now, so a send under way is recorded
 * and delivery, which reads each row again just before its send, starts no
 * other. Consent withdrawn (`DETAILS_WITHDRAWN`) only puts a waiting one aside
 * to go again without details; any other stop also ends one put aside so.
 */
const stopQueuedReminders = async (
  tx: Tx,
  keyStart: string,
  because: typeof DETAILS_WITHDRAWN | "remindersStopped" = "remindersStopped",
) => {
  const done = await dbMayFail(async () => {
    const pending = sql`${outbox.status} = 'pending'`;
    const putAside = and(eq(outbox.status, "skipped"), eq(outbox.lastError, DETAILS_WITHDRAWN));
    // One statement for both statuses: Postgres rechecks a row it waited for,
    // so one claimed meanwhile isn't missed.
    await txOrDb(tx)
      .update(outbox)
      .set({
        status: sql`CASE WHEN ${pending} THEN 'skipped' ELSE ${outbox.status} END`,
        lastError: sql`CASE WHEN ${pending} OR ${putAside} THEN ${because} ELSE ${outbox.lastError} END`,
        // The purge goes by `sent_at`, so a skipped row needs one.
        sentAt: sql`CASE WHEN ${pending} THEN now() ELSE ${outbox.sentAt} END`,
        html: sql`CASE WHEN ${pending} THEN '' ELSE ${outbox.html} END`,
        text: sql`CASE WHEN ${pending} THEN '' ELSE ${outbox.text} END`,
        // LEAST ignores a null: an earlier expiry stays.
        expiresAt: sql`CASE WHEN ${outbox.status} = 'sending' THEN LEAST(${outbox.expiresAt}, now()) ELSE ${outbox.expiresAt} END`,
        updatedBy: SYSTEM_USER.id,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          or(inArray(outbox.status, ["pending", "sending"]), putAside),
          like(outbox.idempotencyKey, `${keyStart}%`),
          // A push never holds details, so withdrawn consent leaves it be.
          because === DETAILS_WITHDRAWN ? eq(outbox.channel, "email") : undefined,
        ),
      );
    return true;
  }, "calendarSettingService:stopReminders");
  return isError(done) ? done : null;
};

const read = async (ctx: ServiceContext, groupId: string, tx?: Tx) => {
  const role = await roleIn(ctx, groupId, tx);
  if (isError(role)) return role;
  const allows = await groupAllows(ctx, groupId, tx);
  if (isError(allows)) return allows;
  const row = await ownRow(ctx, groupId, ctx.authUser!.id, tx);
  if (isError(row)) return row;
  return toView(groupId, role, row, allows);
};

/** The actor's calendar settings for `groupId` (the defaults until they change one). Members only. */
export const get = (ctx: ServiceContext, groupId: string) => read(ctx, groupId);

/**
 * Change the actor's own settings for `groupId`. Fields left out keep their
 * value. Turning details on needs the version of the wording the member saw:
 * anything but the current one records nothing (`consentOutdated`). It records
 * when and that version, unless it's already on for the current wording; off
 * needs no version and clears it. Details the owners forbid are refused
 * (`detailsForbidden`).
 */
export const update = (
  ctx: ServiceContext,
  groupId: string,
  input: z.input<typeof calendarSettingsChangeZSchema>,
) =>
  withTransaction(async (tx) => {
    const parsed = calendarSettingsChangeZSchema.safeParse(input);
    if (!parsed.success) return invalid("calendarSettingService:invalid", parsed.error);
    const change = parsed.data;
    const role = await roleIn(ctx, groupId, tx);
    if (isError(role)) return role;
    const userId = ctx.authUser!.id;
    const allows = await groupAllows(ctx, groupId, tx);
    if (isError(allows)) return allows;
    if (change.detailsConsent && !allows)
      return newError({ code: "calendarSettingService:detailsForbidden" });
    if (change.detailsConsent && change.detailsConsentVersion !== DETAILS_CONSENT_VERSION)
      return newError({ code: "calendarSettingService:consentOutdated" });

    const existing = await ownRow(ctx, groupId, userId, tx);
    if (isError(existing)) return existing;

    const data: Partial<MemberCalendarSetting> = {};
    if (change.remindersOn !== undefined) data.remindersOn = change.remindersOn;
    if (change.reminderLeads !== undefined) data.reminderLeads = change.reminderLeads;
    if (change.doseDueOn !== undefined) data.doseDueOn = change.doseDueOn;
    if (change.doseUnmarkedOn !== undefined) data.doseUnmarkedOn = change.doseUnmarkedOn;
    const agreed = hasDetailsConsent({
      consentAt: existing?.detailsConsentAt,
      consentVersion: existing?.detailsConsentVersion,
    });
    if (change.detailsConsent === true && !agreed) {
      data.detailsConsentAt = new Date().toISOString();
      data.detailsConsentVersion = DETAILS_CONSENT_VERSION;
    }
    if (change.detailsConsent === false) {
      data.detailsConsentAt = null;
      data.detailsConsentVersion = null;
    }

    let row: MemberCalendarSetting | null = existing;
    if (Object.keys(data).length) {
      if (existing) {
        const updated = await memberCalendarSettingModel.update({
          ...ctx,
          tx,
          filter: { id: { type: "eq", value: existing.id } },
          data,
        });
        if (isError(updated)) return updated;
        row = updated[0] ?? existing;
      } else {
        const created = await memberCalendarSettingModel.create({
          ...ctx,
          tx,
          data: { ...data, userId, groupId },
        });
        if (isError(created)) return created;
        row = created;
      }
    }
    // Turning details on or off rewrites what's in their Google calendar.
    if ("detailsConsentAt" in data) {
      const queued = await enqueueCalendarPush(tx, { memberId: userId, inGroup: groupId }, "consent");
      if (queued) return queued;
    }
    // Reminders off: what's queued doesn't go. Details withdrawn: it goes again without them.
    if (change.remindersOn === false || change.detailsConsent === false) {
      const because = change.remindersOn === false ? "remindersStopped" : DETAILS_WITHDRAWN;
      const stopped = await stopQueuedReminders(tx, reminderKeys(groupId, userId), because);
      if (stopped) return stopped;
    }
    // A dose switch off: its own queued pings don't go; the other kind's do.
    const kindsOff = [
      ...(change.doseDueOn === false ? (["due"] as const) : []),
      ...(change.doseUnmarkedOn === false ? (["unmarked"] as const) : []),
    ];
    for (const kind of kindsOff) {
      const stopped = await stopQueuedReminders(tx, doseKeys(groupId, userId, kind));
      if (stopped) return stopped;
    }
    return toView(groupId, role, row, allows);
  }, ctx);

/**
 * The owners' switch: whether members may let details (titles, places,
 * providers) leave Caretook. Owners only (the system too); a non-member
 * gets `notMember`, anyone else `detailsOwnerOnly`.
 */
export const setDetailsAllowed = (ctx: ServiceContext, groupId: string, allowed: boolean) =>
  withTransaction(async (tx) => {
    if (!isSystemUser(ctx.authUser)) {
      const role = await roleIn(ctx, groupId, tx);
      if (isError(role)) return role;
      if (!isOwnerRole(role)) return newError({ code: "calendarSettingService:detailsOwnerOnly" });
    }
    const updated = await careGroupModel.update({
      ...ctx,
      tx,
      filter: { id: { type: "eq", value: groupId } },
      data: { detailsOutsideAllowed: allowed },
    });
    if (isError(updated)) return updated;
    // Everyone's level may change: every Google calendar in the group is rewritten.
    const queued = await enqueueCalendarPush(tx, { groupId }, "consent");
    if (queued) return queued;
    // Details kept in: no member's queued reminder goes, a detailed one included.
    if (!allowed) {
      const stopped = await stopQueuedReminders(tx, reminderKeys(groupId));
      if (stopped) return stopped;
    }
    return { groupId, detailsOutsideAllowed: updated[0]?.detailsOutsideAllowed ?? allowed };
  }, ctx);

/**
 * A member leaving or removed: their settings (the feed with them) and
 * reminder overrides in `groupId` go, and their queued reminders and dose pings stop, in the
 * removal's transaction.
 */
export const removeForMember = async (tx: Tx, groupId: string, userId: string) => {
  const removed = await memberCalendarSettingModel.removeForMember(tx, groupId, userId);
  if (removed) return removed;
  const stopped = await stopQueuedReminders(tx, reminderKeys(groupId, userId));
  return stopped ?? stopQueuedReminders(tx, doseKeys(groupId, userId));
};

/**
 * The one-click unsubscribe token in a member's reminder emails for
 * `groupId`: signed, never stored. Null where it can't be signed
 * (production without INVITE_LINK_KEY).
 */
export const unsubscribeToken = (userId: string, groupId: string) =>
  reminderUnsubscribeToken(userId, groupId);

/** Whether `token` is a reminder unsubscribe token of ours (the page asks before it's used). */
export const isUnsubscribeToken = (token: string) => readReminderUnsubscribeToken(token) !== null;

/**
 * The language of the pages an unsubscribe link opens: its member's saved one, else English (a token
 * that isn't ours, a member gone, or a failed read, which is logged, is English too).
 */
export const unsubscribeLanguage = async (token: string): Promise<Language> => {
  const target = readReminderUnsubscribeToken(token);
  if (!target) return DEFAULT_LANGUAGE;
  const user = await userModel.getWholeById(target.userId, { authUser: SYSTEM_USER });
  if (isError(user)) {
    // The page still opens, in English; the failed read is logged, not lost.
    logError("calendars: unsubscribe language read failed", user);
    return DEFAULT_LANGUAGE;
  }
  return savedOrDefault(user?.preferences);
};

/**
 * A reminder email's unsubscribe link, used: turns reminders off for its
 * member in its group (as the system; no sign-in). Nothing to do for a
 * former member or reminders already off. `badUnsubscribe` for a token that
 * isn't ours.
 */
export const unsubscribeReminders = (token: string) =>
  withTransaction(async (tx) => {
    const target = readReminderUnsubscribeToken(token);
    if (!target) return newError({ code: "calendarSettingService:badUnsubscribe" });
    const ctx: ServiceContext = { authUser: SYSTEM_USER };
    const row = await ownRow(ctx, target.groupId, target.userId, tx);
    if (isError(row)) return row;
    if (row?.remindersOn) {
      const updated = await memberCalendarSettingModel.update({
        ...ctx,
        tx,
        filter: { id: { type: "eq", value: row.id } },
        data: { remindersOn: false },
      });
      if (isError(updated)) return updated;
    }
    // What's queued stops too, a failed send's retry included.
    const stopped = await stopQueuedReminders(tx, reminderKeys(target.groupId, target.userId));
    if (stopped) return stopped;
    return { groupId: target.groupId, remindersOn: false as const };
  });
