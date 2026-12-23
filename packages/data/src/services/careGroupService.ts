import type { CareGroupInsert, CareRecipientInsert, Tx } from "../db";
import type { ServiceContext, ServiceSelectArgs, ServiceUpdateArgs } from "./types";

import { and, eq, inArray, isNotNull, isNull, like, or, sql } from "drizzle-orm";
import { DEFAULT_PAGE_SIZE, isOwnerRole, SYSTEM_USER } from "../constants";
import { dbMayFail, txOrDb, withTransaction } from "../db";
import {
  appInviteSchema,
  careGroupInviteSchema,
  careGroupJoinRequestSchema,
  careGroupSchema,
  confirmsGroupName,
  googleCalendarConnectionSchema,
  isTimeZone,
  notificationOutboxSchema as outbox,
  recipientDocumentSchema,
  storedFileRemovalSchema,
} from "../db/schema";
import { dosePushKeyStart } from "../domain/medications/dosePush";
import { isError, newError } from "../errors";
import { careGroupMemberModel, careGroupModel, careRecipientModel } from "../models";
import { isSystemUser } from "../permissions";
import * as adminAuditService from "./adminAuditService";
import { revokeForGroup } from "./connectorGrantService";
import { disconnectForMember as disconnectGoogle } from "./googleConnectionService";
import { defaultLimit as groupLimitDefault, refusal as groupLimitRefusal } from "./groupLimitService";
import { rebuildShares } from "./memberSharingService";
import { addDefaults as addDefaultPasses } from "./medicationPassService";
import { addDefaults as addDefaultSymptoms } from "./symptomTypeService";

export const schemaName = careGroupModel.schemaName;

type K = typeof schemaName;

export type CareGroupCreateData = CareGroupInsert & {
  /** The care recipient's profile, created in the same transaction. */
  recipient?: Omit<CareRecipientInsert, "groupId">;
};

/**
 * Start a care group. The actor becomes its first owner; the recipient
 * profile, when given, is created with it. All or nothing. A member at the
 * free plan's limit is refused first (`groupLimitService:atLimit`).
 */
export const create = async (ctx: ServiceContext, { recipient, ...data }: CareGroupCreateData) => {
  // The free plan's cap: the setting is read before the
  // transaction opens (B-1036), then checked first inside it, the user's row
  // locked until commit.
  const limited = ctx.authUser && !isSystemUser(ctx.authUser) ? ctx.authUser.id : null;
  const fallback = limited ? await groupLimitDefault() : 0;
  return withTransaction(async (tx) => {
    if (limited) {
      const atLimit = await groupLimitRefusal(tx, limited, fallback);
      if (atLimit) return atLimit;
    }
    const group = await careGroupModel.create({ ...ctx, tx, data });
    if (isError(group)) return group;
    if (!group) return { group: null, recipient: null };
    // Nothing of the founder's account is ticked for the new group yet; this makes what it sees match.
    if (ctx.authUser) {
      const shown = await rebuildShares(tx, ctx.authUser.id, group.id);
      if (isError(shown)) return shown;
    }
    const symptoms = await addDefaultSymptoms(tx, group.id);
    if (symptoms) return symptoms;

    if (!recipient) return { group, recipient: null };
    // Where the recipient lives: the zone of the device that creates the group, unless it says otherwise.
    if (!isTimeZone(recipient.timeZone)) return newError({ code: "careRecipientService:invalidTimeZone" });

    const created = await careRecipientModel.create({
      ...ctx,
      tx,
      data: { ...recipient, groupId: group.id },
    });
    if (isError(created)) return created;
    if (created) {
      const passes = await addDefaultPasses(tx, { groupId: group.id, recipientId: created.id });
      if (passes) return passes;
    }
    return { group, recipient: created };
  }, ctx);
};

export const get = (ctx: ServiceContext, opts: ServiceSelectArgs<K> = {}) =>
  careGroupModel.get({ ...ctx, ...opts });

export const getById = (ctx: ServiceContext, id: string) => careGroupModel.getById(id, ctx);

export const list = (ctx: ServiceContext, opts: ServiceSelectArgs<K> = {}) =>
  careGroupModel.list({ ...ctx, ...opts, paginate: opts.paginate ?? { page: 1, limit: DEFAULT_PAGE_SIZE } });

/** The assistants' settings, which only an owner changes. */
const OWNER_ONLY = ["connectorsEnabled", "connectorsReadOnly", "connectorsFilesEnabled"] as const;

/**
 * Update groups in the actor's scope (owners and admins, in SQL). The
 * Assistants switch (`connectorsEnabled`) is owners' only,
 * one group at a time; turning it off revokes every member's connection in
 * the same transaction, and turning it on restores none. Read only
 * (`connectorsReadOnly`) and letting assistants see files
 * (`connectorsFilesEnabled`) are owners' only the same way and revoke nothing.
 */
export const update = (ctx: ServiceContext, opts: ServiceUpdateArgs<K>) => {
  if (OWNER_ONLY.every((field) => opts.data[field] === undefined))
    return careGroupModel.update({ ...ctx, ...opts });
  const target = opts.filter?.id;
  const groupId = target && "value" in target && target.type === "eq" ? target.value : undefined;
  if (typeof groupId !== "string")
    return Promise.resolve(newError({ code: "careGroupService:connectorsOwnerOnly" }));

  return withTransaction(async (tx) => {
    if (!isSystemUser(ctx.authUser)) {
      const role = ctx.authUser ? await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx }) : null;
      if (isError(role)) return role;
      if (!isOwnerRole(role)) return newError({ code: "careGroupService:connectorsOwnerOnly" });
    }
    const updated = await careGroupModel.update({ ...ctx, ...opts, tx });
    if (isError(updated)) return updated;
    if (opts.data.connectorsEnabled === false) {
      const revoked = await revokeForGroup(tx, groupId);
      if (isError(revoked)) return revoked;
    }
    return updated;
  }, ctx);
};

const dbFails = <T>(run: () => PromiseLike<T>) => dbMayFail(run, "careGroupService:db");

/**
 * The group's mail still waiting to go: skipped (`groupDeleted`) with its
 * body emptied, never sent. Mail being sent expires now and stays `sending`,
 * so a send that succeeds is recorded and no other try is made. The outbox keeps no group id, so a row is the group's by what it
 * carries: a reminder's or a dose ping's key (`reminder:<user>:<group>:…`,
 * `dose:<user>:<group>:…`), a link into the
 * group (`/app/groups/<id>`: join requests, assistants, staff changes,
 * reminders), or an invite of the group's (`groupInvite:<id>:…`,
 * `ownerInvite:<id>:…`). Inside `tx`, before the invites cascade away.
 */
const skipGroupMail = (tx: Tx, groupId: string) =>
  dbFails(async () => {
    const db = txOrDb(tx);
    const invites = await db
      .select({ id: careGroupInviteSchema.id })
      .from(careGroupInviteSchema)
      .where(eq(careGroupInviteSchema.groupId, groupId));
    const inviteKeys = invites.flatMap(({ id }) => [
      like(outbox.idempotencyKey, `groupInvite:${id}:%`),
      like(outbox.idempotencyKey, `ownerInvite:${id}:%`),
    ]);
    // Invites to the group from an app are keyed `appInvite:<inviteId>:<tokenHash>`.
    const appInvites = await db
      .select({ id: appInviteSchema.id })
      .from(appInviteSchema)
      .where(eq(appInviteSchema.groupId, groupId));
    const appInviteKeys = appInvites.map(({ id }) => like(outbox.idempotencyKey, `appInvite:${id}:%`));
    // Join mail is keyed `<kind>:<requestId>:<userId>`; a decline links only to `/app`.
    const requests = await db
      .select({ id: careGroupJoinRequestSchema.id })
      .from(careGroupJoinRequestSchema)
      .where(eq(careGroupJoinRequestSchema.groupId, groupId));
    const joinKeys = requests.flatMap(({ id }) =>
      (["joinRequested", "joinApproved", "joinDeclined"] as const).map((kind) =>
        like(outbox.idempotencyKey, `${kind}:${id}:%`),
      ),
    );
    const pending = eq(outbox.status, "pending");
    // One statement for both statuses: Postgres rechecks a row it waited for,
    // so one that changes between them meanwhile isn't missed.
    await db
      .update(outbox)
      .set({
        status: sql`CASE WHEN ${pending} THEN 'skipped' ELSE ${outbox.status} END`,
        lastError: sql`CASE WHEN ${pending} THEN 'groupDeleted' ELSE ${outbox.lastError} END`,
        // The purge goes by `sent_at`, so a skipped row needs one.
        sentAt: sql`CASE WHEN ${pending} THEN now() ELSE ${outbox.sentAt} END`,
        html: sql`CASE WHEN ${pending} THEN '' ELSE ${outbox.html} END`,
        text: sql`CASE WHEN ${pending} THEN '' ELSE ${outbox.text} END`,
        // LEAST ignores a null: an earlier expiry stays.
        expiresAt: sql`CASE WHEN ${pending} THEN ${outbox.expiresAt} ELSE LEAST(${outbox.expiresAt}, now()) END`,
        updatedBy: SYSTEM_USER.id,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          inArray(outbox.status, ["pending", "sending"]),
          or(
            like(outbox.idempotencyKey, `reminder:%:${groupId}:%`),
            like(outbox.idempotencyKey, `${dosePushKeyStart({ groupId })}%`),
            sql`position(${`/app/groups/${groupId}`} in ${outbox.text}) > 0`,
            ...inviteKeys,
            ...appInviteKeys,
            ...joinKeys,
          ),
        ),
      );
    return null;
  });

/** Who has a live Google connection in the group. */
const googleMembers = (tx: Tx, groupId: string) =>
  dbFails(async () => {
    const rows = await txOrDb(tx)
      .selectDistinct({ userId: googleCalendarConnectionSchema.userId })
      .from(googleCalendarConnectionSchema)
      .where(
        and(
          eq(googleCalendarConnectionSchema.groupId, groupId),
          isNull(googleCalendarConnectionSchema.disconnectedAt),
        ),
      );
    return rows.map((row) => row.userId);
  });

/**
 * Queue every stored object of the group's documents, removed and
 * unconfirmed ones included, for the daily purge (`documentPurgeService`):
 * only their rows hold the storage keys. Inside `tx`, before they cascade away.
 */
const queueStoredFiles = (tx: Tx, groupId: string) =>
  dbFails(async () => {
    const db = txOrDb(tx);
    for (const key of [recipientDocumentSchema.fileKey, recipientDocumentSchema.previewKey])
      await db
        .insert(storedFileRemovalSchema)
        .select(
          db
            .select({
              storageKey: sql<string>`${key}`.as("storage_key"),
              queuedAt: sql<string>`clock_timestamp()`.as("queued_at"),
            })
            .from(recipientDocumentSchema)
            .where(and(eq(recipientDocumentSchema.groupId, groupId), isNotNull(key))),
        )
        .onConflictDoNothing();
    return null;
  });

/**
 * Delete `groupId` inside `tx`, as the system (account
 * deletion reuses it): every assistant grant revoked, every member's Google
 * connection disconnected (its calendar deleted and its access revoked at
 * Google after commit, retried by the cron, never blocking), the group's waiting mail skipped, its
 * stored files queued for the daily purge, `group.deleted` in the audit
 * log (`actorId`, the bare group id, no content), then the group itself:
 * everything in it cascades except the evidence (consent, legal acceptance,
 * the audit log). The caller has locked the group and checked who may.
 */
export const deleteGroup = async (
  tx: Tx,
  { groupId, actorId }: { groupId: string; actorId: string | null },
) => {
  const revoked = await revokeForGroup(tx, groupId);
  if (isError(revoked)) return revoked;
  const connected = await googleMembers(tx, groupId);
  if (isError(connected)) return connected;
  for (const userId of connected) {
    const unsynced = await disconnectGoogle(tx, groupId, userId, { removeCalendar: true });
    if (unsynced) return unsynced;
  }
  const skipped = await skipGroupMail(tx, groupId);
  if (skipped) return skipped;
  const queued = await queueStoredFiles(tx, groupId);
  if (queued) return queued;
  const audited = await adminAuditService.record(tx, {
    actorId,
    action: "group.deleted",
    targetGroupId: groupId,
  });
  if (isError(audited)) return audited;
  const removed = await careGroupModel.remove({
    authUser: SYSTEM_USER,
    tx,
    filter: { id: { type: "eq", value: groupId } },
  });
  if (isError(removed)) return removed;
  return { groupId };
};

/**
 * An owner deletes their care group, typing its name to confirm
 * (`confirmsGroupName`). One transaction: the group locked, the actor's
 * role and the name checked, then `deleteGroup`. A non-member gets
 * `notFound`, any other member `ownerOnly`, a wrong name `wrongName`.
 */
export const remove = (
  ctx: ServiceContext,
  { groupId, confirmName }: { groupId: string; confirmName: string },
) =>
  withTransaction(async (tx) => {
    if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
    const locked = await dbFails(() =>
      txOrDb(tx)
        .select({ name: careGroupSchema.name })
        .from(careGroupSchema)
        .where(eq(careGroupSchema.id, groupId))
        .for("update"),
    );
    if (isError(locked)) return locked;
    const [group] = locked;
    if (!group) return newError({ code: "careGroupService:notFound" });
    if (!isSystemUser(ctx.authUser)) {
      const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
      if (isError(role)) return role;
      if (!role) return newError({ code: "careGroupService:notFound" });
      if (!isOwnerRole(role)) return newError({ code: "careGroupService:ownerOnly" });
    }
    if (!confirmsGroupName(confirmName, group.name)) return newError({ code: "careGroupService:wrongName" });
    return deleteGroup(tx, { groupId, actorId: isSystemUser(ctx.authUser) ? null : ctx.authUser.id });
  }, ctx);

export const upsert = (ctx: ServiceContext, data: CareGroupInsert) => careGroupModel.upsert({ ...ctx, data });
