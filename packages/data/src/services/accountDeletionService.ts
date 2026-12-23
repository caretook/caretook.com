import type { SQL, SQLWrapper } from "drizzle-orm";
import type { Tx } from "../db";
import type { ServiceContext } from "./types";

import { and, eq, inArray, isNotNull, isNull, ne, not, notInArray, or, sql } from "drizzle-orm";
import { alias, union } from "drizzle-orm/pg-core";
import { OWNER_ROLES, SYSTEM_USER } from "../constants";
import { dbMayFail, txOrDb, withTransaction } from "../db";
import {
  appInviteSchema as appInvite,
  appointmentSeriesSchema as series,
  careGroupInviteSchema,
  careGroupJoinRequestSchema,
  careGroupMemberSchema,
  careGroupSchema,
  contactMessageSchema,
  isAppMadeContact,
  isStaff,
  normalizeAddress,
  notificationOutboxSchema as outbox,
  providerSchema as provider,
  registeredAppGroupSchema as appGroup,
  registeredAppMemberSchema as appMember,
  timelineEntrySchema as entry,
  todoSchema as todo,
  savedOrDefault,
  userSchema,
  verificationSchema,
  waitlistEntrySchema,
} from "../db/schema";
import { EMAIL_KEY_SQL } from "../db/schema/auth/emailKey";
import { isError, newError } from "../errors";
import { providers as providerText } from "../i18n";
import { serverWords } from "../i18n/server";
import { careGroupMemberModel, userModel } from "../models";
import { voidPendingLinks } from "./accountAdminService";
import * as adminAuditService from "./adminAuditService";
import { leaveSteps } from "./careGroupMemberService";
import { deleteGroup } from "./careGroupService";
import { blankCleared } from "./emailSuppressionService";
import { groupDisplayName } from "./groupNames";
import { dropSignUpUses } from "./linkSignUpUses";
import { withDeadlockRetry } from "./retryOnDeadlock";

// Deleting an account: `deleteAccount` is the only code that does it, for the
// person themselves (`remove`) and for staff. Server work, as the system, in
// one transaction; Google is told after commit and never blocks. The evidence
// (consent, legal acceptance, the audit log) stays, by bare id.

/** A shared group the account is the only owner of: handed over or deleted first. */
export type DeletionBlocker = { id: string; name: string };

const dbFails = <T>(run: () => PromiseLike<T>) => dbMayFail(run, "accountDeletionService:db");

const m = careGroupMemberSchema;
const other = alias(careGroupMemberSchema, "other_member");

/** Whether someone else has a role in `groupId` in an app that is on for it. */
const othersInApps = (userId: string) => sql`EXISTS (
  SELECT 1 FROM ${appMember}
  JOIN ${appGroup} ON ${appGroup.appId} = ${appMember.appId} AND ${appGroup.groupId} = ${appMember.groupId}
  WHERE ${appMember.groupId} = ${m.groupId} AND ${appMember.userId} <> ${userId}
    AND ${appGroup.turnedOffAt} IS NULL
)`;

/**
 * Each group of `userId`'s: whether anyone else uses it (in Caretook, or with
 * a role in an app that is on for it), and whether they're its only owner.
 */
export const standings = async (userId: string, tx?: Tx) =>
  dbFails(() =>
    txOrDb(tx)
      .select({
        groupId: m.groupId,
        shared: sql<boolean>`count(${other.id}) > 0 OR ${othersInApps(userId)}`,
        onlyOwner: sql<boolean>`${inArray(m.role, [...OWNER_ROLES])}
          AND count(${other.id}) FILTER (WHERE ${inArray(other.role, [...OWNER_ROLES])}) = 0`,
      })
      .from(m)
      .leftJoin(other, and(eq(other.groupId, m.groupId), ne(other.userId, m.userId)))
      .where(eq(m.userId, userId))
      .groupBy(m.id)
      .orderBy(m.groupId),
  );

type Standing = { groupId: string; shared: boolean; onlyOwner: boolean };

/** The shared groups among `groups` with no other owner, named as their members see them. */
const blockersAmong = async (groups: readonly Standing[], tx?: Tx) => {
  const blockers: DeletionBlocker[] = [];
  for (const { groupId, shared, onlyOwner } of groups) {
    if (!shared || !onlyOwner) continue;
    const name = await groupDisplayName(groupId, tx);
    if (isError(name)) return name;
    blockers.push({ id: groupId, name });
  }
  return blockers;
};

/**
 * What stops the actor deleting their account: the groups with other members
 * where they're the only owner. Each is handed over or deleted first.
 */
export const blockers = async (ctx: ServiceContext) => {
  if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
  const groups = await standings(ctx.authUser.id, ctx.tx);
  if (isError(groups)) return groups;
  return blockersAmong(groups, ctx.tx);
};

/** The account's row, locked until the transaction ends. */
const lockAccount = async (userId: string, tx: Tx) => {
  const rows = await dbFails(() =>
    tx
      .select({
        id: userSchema.id,
        email: userSchema.email,
        emailKey: userSchema.emailKey,
        role: userSchema.role,
      })
      .from(userSchema)
      .where(eq(userSchema.id, userId))
      .for("update"),
  );
  if (isError(rows)) return rows;
  return rows[0] ?? newError({ code: "accountDeletionService:notFound" });
};

const invite = careGroupInviteSchema;
const request = careGroupJoinRequestSchema;

const toInbox = (emailKey: string) => eq(EMAIL_KEY_SQL(outbox.recipient), emailKey);
const invitesTo = (emailKey: string) => eq(EMAIL_KEY_SQL(invite.email), emailKey);
const appInvitesTo = (emailKey: string) => eq(EMAIL_KEY_SQL(appInvite.email), emailKey);
const waitingMail = inArray(outbox.status, ["pending", "sending"]);

const UUID_SQL = sql.raw("'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}'");

/**
 * The groups an outbox row may be about, from every id its key and text
 * carry: a group's own, an invite's (from an app too) or a join request's. At least what
 * deleting a group takes as its mail (`skipGroupMail`), as a lateral `about`.
 */
const aboutGroups = sql`(
  SELECT named.group_id
  FROM regexp_matches(${outbox.idempotencyKey} || ' ' || ${outbox.text}, ${UUID_SQL}, 'g') AS ref(id)
  CROSS JOIN LATERAL (
    SELECT g.id AS group_id FROM ${careGroupSchema} g WHERE g.id = ref.id[1]::uuid
    UNION ALL SELECT i.group_id FROM ${invite} i WHERE i.id = ref.id[1]::uuid
    UNION ALL SELECT r.group_id FROM ${request} r WHERE r.id = ref.id[1]::uuid
    UNION ALL SELECT ai.group_id FROM ${appInvite} ai WHERE ai.id = ref.id[1]::uuid AND ai.group_id IS NOT NULL
  ) named
) about`;

/**
 * The groups the deletion writes in: theirs, those with an invite (from an
 * app too) or a join request that names them, and those their waiting mail is
 * about.
 */
const touchedGroups = ({ id, emailKey }: { id: string; emailKey: string }, tx: Tx) =>
  union(
    tx.select({ id: m.groupId }).from(m).where(eq(m.userId, id)),
    tx
      .select({ id: invite.groupId })
      .from(invite)
      .where(or(invitesTo(emailKey), eq(invite.acceptedBy, id), eq(invite.consentAttestedBy, id))),
    tx
      .select({ id: request.groupId })
      .from(request)
      .where(or(eq(request.userId, id), eq(request.decidedBy, id))),
    tx
      .select({ id: sql<string>`${appInvite.groupId}` })
      .from(appInvite)
      .where(
        and(
          isNotNull(appInvite.groupId),
          or(appInvitesTo(emailKey), eq(appInvite.acceptedBy, id), eq(appInvite.sentBy, id)),
        ),
      ),
    tx
      .select({ id: sql<string>`about.group_id` })
      .from(outbox)
      .crossJoinLateral(aboutGroups)
      .where(and(toInbox(emailKey), waitingMail)),
  );

type Account = { id: string; email: string; emailKey: string };

const ownGroups = (userId: string, tx: Tx) =>
  tx.select({ id: m.groupId }).from(m).where(eq(m.userId, userId));

/**
 * The groups `userId` is in or has records in, those they left too. A deleted
 * series counts: visits of it that the system wrote can still be there.
 */
const recordGroups = (userId: string, tx: Tx) =>
  union(
    ownGroups(userId, tx),
    tx
      .select({ id: entry.groupId })
      .from(entry)
      .where(and(eq(entry.createdBy, userId), isNull(entry.deletedAt))),
    tx
      .select({ id: todo.groupId })
      .from(todo)
      .where(and(eq(todo.createdBy, userId), isNull(todo.deletedAt))),
    tx.select({ id: series.groupId }).from(series).where(eq(series.createdBy, userId)),
  );

const inGroups = (ids: SQLWrapper) => inArray(careGroupSchema.id, ids);

/**
 * Lock the groups `which`, in id order, one at a time so each gets its own
 * strength: `FOR UPDATE` when it's one of `whole`, else `FOR NO KEY UPDATE`.
 */
const holdGroups = ({ which, whole }: { which: SQL; whole: SQL }, tx: Tx) =>
  dbFails(async () => {
    const groups = await tx
      .select({ id: careGroupSchema.id, whole: sql<boolean>`${whole}` })
      .from(careGroupSchema)
      .where(which)
      .orderBy(careGroupSchema.id);
    for (const group of groups)
      await tx
        .select({ id: careGroupSchema.id })
        .from(careGroupSchema)
        .where(eq(careGroupSchema.id, group.id))
        .for(group.whole ? "update" : "no key update");
    return groups;
  });

/**
 * Lock what the deletion reads and changes, in one order for every caller:
 * the account (the caller has it; no membership of theirs can start while it's
 * held), the groups it writes in by id, then the memberships by id. Invites, join requests and
 * mail come after these, so whatever joins someone to a group holds the
 * accounts, then the group, before those (`lockForJoin`).
 *
 * Two deletions that meet on an invite, a request or its mail meet on the
 * group first, and so does a deletion of that group: one waits for the other.
 * Their own groups are held `FOR UPDATE` (none gains a member), another's only
 * `FOR NO KEY UPDATE`, which its members' writes and joins pass. One at a
 * time, so each gets its own strength in the one id order. Returns the ids of
 * all it holds: a row of a group outside them is never waited for.
 */
const lockGroups = async (account: Account, tx: Tx) => {
  const own = inGroups(ownGroups(account.id, tx));
  const groups = await holdGroups({ which: inGroups(touchedGroups(account, tx)), whole: own }, tx);
  if (isError(groups)) return groups;
  const members = await careGroupMemberModel.lockForAccount(
    account.id,
    groups.filter((group) => group.whole).map((group) => group.id),
    tx,
  );
  if (isError(members)) return members;
  return groups.map((group) => group.id);
};

/**
 * Lock what deleting `userId`'s records and then their account reads and
 * changes, before either reads anything, in the deletion's order: the
 * account, then in one pass by id every group either writes in, then the
 * memberships. The groups they're in or have records in are held `FOR
 * UPDATE`, so nothing is added to them meanwhile; the rest as `lockGroups`
 * does. `deleteAccount` then takes locks it already has. Returns the account.
 */
export const lockForDeletion = async (userId: string, tx: Tx) => {
  const account = await lockAccount(userId, tx);
  if (isError(account)) return account;
  const whole = inGroups(recordGroups(userId, tx));
  const which = or(whole, inGroups(touchedGroups(account, tx)))!;
  const groups = await holdGroups({ which, whole }, tx);
  if (isError(groups)) return groups;
  const own = await dbFails(() => ownGroups(userId, tx));
  if (isError(own)) return own;
  const members = await careGroupMemberModel.lockForAccount(
    userId,
    own.map((group) => group.id),
    tx,
  );
  return isError(members) ? members : account;
};

/**
 * Lock, `FOR UPDATE` by id, the groups `userId` is in or has records in, so
 * nothing is added to them while the records are deleted. Needs no account.
 * Null when done.
 */
export const lockRecordGroups = async (userId: string, tx: Tx) => {
  const whole = inGroups(recordGroups(userId, tx));
  const groups = await holdGroups({ which: whole, whole }, tx);
  return isError(groups) ? groups : null;
};

/**
 * The mail to the account's inbox, emptied of the address and what it said;
 * what was still to go (or being sent, which a failed send would retry) is
 * skipped. An error text that names an address goes too. Waiting mail about
 * a group outside `held` is left.
 */
const emptyMail = (emailKey: string, held: string[], tx: Tx) => {
  const elsewhere = sql`EXISTS (SELECT 1 FROM ${aboutGroups}
    WHERE ${notInArray(sql`about.group_id`, held)})`;
  return dbFails(() =>
    tx
      .update(outbox)
      .set({
        recipient: "",
        subject: "",
        html: "",
        text: "",
        lastError: sql`CASE WHEN ${waitingMail} THEN 'accountDeleted'
          WHEN position('@' IN ${outbox.lastError}) > 0 THEN NULL ELSE ${outbox.lastError} END`,
        // The purge goes by `sent_at`, so a skipped row needs one.
        sentAt: sql`CASE WHEN ${waitingMail} THEN now() ELSE ${outbox.sentAt} END`,
        status: sql`CASE WHEN ${waitingMail} THEN 'skipped' ELSE ${outbox.status} END`,
        updatedBy: SYSTEM_USER.id,
        updatedAt: sql`now()`,
      })
      .where(and(toInbox(emailKey), or(not(waitingMail), not(elsewhere)))),
  );
};

/** Whether an invite or mail to the account's inbox is left. Waits for nothing. */
const addressLeft = ({ emailKey }: Account, tx: Tx) =>
  dbFails(async () => {
    const [invites] = await tx.select({ id: invite.id }).from(invite).where(invitesTo(emailKey)).limit(1);
    if (invites) return true;
    const [appInvites] = await tx
      .select({ id: appInvite.id })
      .from(appInvite)
      .where(appInvitesTo(emailKey))
      .limit(1);
    if (appInvites) return true;
    const [mail] = await tx.select({ id: outbox.id }).from(outbox).where(toInbox(emailKey)).limit(1);
    return !!mail;
  });

/**
 * What's kept under the account's exact address with no tie to an account: its
 * waitlist entry and contact messages go, and its cleared suppressions are
 * blanked (`blankCleared`); an active one stays. Null when done.
 */
const clearExactAddress = async (email: string, tx: Tx) => {
  const address = normalizeAddress(email);
  const waiting = await dbFails(() =>
    tx.delete(waitlistEntrySchema).where(eq(waitlistEntrySchema.email, address)),
  );
  if (isError(waiting)) return waiting;
  // Stored as typed, so compared trimmed and lower-cased.
  const messages = await dbFails(() =>
    tx.delete(contactMessageSchema).where(eq(sql`lower(btrim(${contactMessageSchema.email}))`, address)),
  );
  if (isError(messages)) return messages;
  return blankCleared(address, { tx });
};

/**
 * What's kept by the account's address rather than its id, so nothing cascades
 * it: invites (app invites too), mail, pending links and codes, and what
 * `clearExactAddress` names. Invites to a group (from an app too) and waiting
 * mail only of the groups `held`.
 */
const clearAddress = async (account: Account, held: string[], tx: Tx) => {
  const invites = await dbFails(() =>
    tx.delete(invite).where(and(invitesTo(account.emailKey), inArray(invite.groupId, held))),
  );
  if (isError(invites)) return invites;
  const appInvites = await dbFails(() =>
    tx
      .delete(appInvite)
      .where(
        and(appInvitesTo(account.emailKey), or(isNull(appInvite.groupId), inArray(appInvite.groupId, held))),
      ),
  );
  if (isError(appInvites)) return appInvites;
  const mail = await emptyMail(account.emailKey, held, tx);
  if (isError(mail)) return mail;
  const links = await voidPendingLinks(tx, account);
  if (isError(links)) return links;
  // Two-factor challenges hold the account's id, its other codes the address.
  const codes = await dbFails(() =>
    tx.delete(verificationSchema).where(
      or(
        eq(verificationSchema.value, account.id),
        inArray(
          verificationSchema.identifier,
          ["email-verification", "forget-password"].map((kind) => `${kind}-otp-${account.email}`),
        ),
      ),
    ),
  );
  if (isError(codes)) return codes;
  const uses = await dbFails(() => dropSignUpUses(tx, account.email));
  if (isError(uses)) return uses;
  return clearExactAddress(account.email, tx);
};

/**
 * The contacts that name the account, in groups they left too: their phones,
 * email and address go, before the account row does (which empties the name of
 * it). What the group wrote stays: name, relationship, notes, assignments. A
 * contact the app made for them has the account's name, so it goes too:
 * "Former member", in the account's language.
 */
const clearContacts = async (userId: string, tx: Tx) => {
  const cleared = await dbFails(() =>
    tx
      .update(provider)
      .set({ phones: [], email: null, address: null, updatedBy: SYSTEM_USER.id, updatedAt: sql`now()` })
      .where(eq(provider.memberUserId, userId))
      .returning({ id: provider.id, groupId: provider.groupId, memberUserId: provider.memberUserId }),
  );
  if (isError(cleared)) return cleared;
  const appMade = cleared.filter(isAppMadeContact).map((contact) => contact.id);
  if (!appMade.length) return null;
  const accounts = await dbFails(() =>
    tx.select({ preferences: userSchema.preferences }).from(userSchema).where(eq(userSchema.id, userId)),
  );
  if (isError(accounts)) return accounts;
  const words = serverWords(savedOrDefault(accounts[0]?.preferences));
  return dbFails(() =>
    tx
      .update(provider)
      .set({ name: words.of(providerText)("linked.formerMember") })
      .where(and(inArray(provider.id, appMade), isNull(provider.deletedAt))),
  );
};

/**
 * Lock the account's groups, read the blockers again, leave or delete its
 * groups and clear its address, in a savepoint of `tx`. Null when done.
 *
 * An invite or mail to the address can be written in a group that isn't held,
 * before its groups are or after. Waiting for that row, with rows of other
 * groups held, could deadlock with whoever has it and wants those; so it's
 * left, and "again" undoes everything (its locks too, but the account's):
 * the next go holds that group with the others, in order.
 */
const leaveAndClear = async (account: Account, actorId: string | null, outer: Tx) => {
  let again = false;
  const res = await withTransaction(
    async (tx) => {
      const held = await lockGroups(account, tx);
      if (isError(held)) return held;
      const userId = account.id;
      const groups = await standings(userId, tx);
      if (isError(groups)) return groups;
      const blocking = await blockersAmong(groups, tx);
      if (isError(blocking)) return blocking;
      if (blocking.length)
        return newError({ code: "accountDeletionService:lastOwner", meta: { groups: blocking } });

      for (const { groupId, shared } of groups) {
        if (!shared) {
          const deleted = await deleteGroup(tx, { groupId, actorId });
          if (isError(deleted)) return deleted;
          continue;
        }
        const removed = await careGroupMemberModel.remove({
          authUser: SYSTEM_USER,
          tx,
          filter: { groupId: { type: "eq", value: groupId }, userId: { type: "eq", value: userId } },
        });
        if (isError(removed)) return removed;
        // Before the account row goes: its cascade would take the Google connection, and the token to revoke.
        const left = await leaveSteps(tx, { groupId, userId, keepName: false, removeCalendar: true });
        if (left) return left;
      }

      const contacts = await clearContacts(userId, tx);
      if (isError(contacts)) return contacts;
      const cleared = await clearAddress(account, held, tx);
      if (cleared) return cleared;
      const left = await addressLeft(account, tx);
      if (isError(left)) return left;
      again = left;
      return left ? newError({ code: "accountDeletionService:db" }) : null;
    },
    { tx: outer },
  );
  return again ? "again" : res;
};

/**
 * Delete `userId`'s account inside `tx` (from `withTransaction`; an error
 * means the caller rolls it back). Everything is locked, then the blockers
 * are read again: a group they're the only owner of, with others in it, is
 * `lastOwner` (`meta.groups`). A group only they are in goes whole; a shared
 * one they leave, its records staying without them and their open todos
 * unassigned; contacts that name them lose how to reach them. Then what's kept by their address (`clearAddress`; all of it
 * `leaveAndClear`), the audit entry (the actor, the bare id, staff's reason),
 * and the account row, which takes its sessions, sign-in methods, contacts
 * and preferences with it. Their Google calendars, of every group, go after
 * commit; what's queued for that outlives the account. The caller has checked
 * who may.
 */
export const deleteAccount = async (
  tx: Tx,
  { userId, actorId, reason }: { userId: string; actorId: string | null; reason?: string | null },
) => {
  const account = await lockAccount(userId, tx);
  if (isError(account)) return account;
  let left = await leaveAndClear(account, actorId, tx);
  while (left === "again") left = await leaveAndClear(account, actorId, tx);
  if (left) return left;

  const audited = await adminAuditService.record(tx, {
    actorId,
    action: "user.deleted",
    targetUserId: userId,
    reason,
  });
  if (isError(audited)) return audited;
  const removed = await userModel.remove({
    authUser: SYSTEM_USER,
    tx,
    filter: { id: { type: "eq", value: userId } },
  });
  if (isError(removed)) return removed;
  return { userId };
};

/**
 * The actor deletes their own account, typing its email to confirm
 * (`wrongEmail` otherwise). A staff account is refused (`staffAccount`): its
 * role is read from the locked row, not the session. Run again if a deadlock
 * undid it: all it does is in the transaction or, for Google, after its commit.
 */
export const remove = (ctx: ServiceContext, { confirmEmail }: { confirmEmail: string }) =>
  withDeadlockRetry(ctx, async (tx) => {
    if (!ctx.authUser) return newError({ code: "permissions:unauthenticated" });
    const account = await lockAccount(ctx.authUser.id, tx);
    if (isError(account)) return account;
    if (userModel.normalizeEmail(confirmEmail) !== userModel.normalizeEmail(account.email))
      return newError({ code: "accountDeletionService:wrongEmail" });
    if (isStaff([account.role])) return newError({ code: "accountDeletionService:staffAccount" });
    return deleteAccount(tx, { userId: account.id, actorId: account.id });
  });
