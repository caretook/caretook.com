import type { FakeGoogleCalendar } from "../google";
import type { WorldUser } from "../../test/fixtures";

import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, like, or } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createGroup, createUser, createWorld, ok, system } from "../../test/fixtures";
import { SYSTEM_USER } from "../constants";
import { getDb, withTransaction } from "../db";
import {
  accountSchema,
  adminAuditLogSchema,
  careGroupConsentSchema,
  careGroupInviteSchema,
  careGroupMemberSchema,
  connectorGrantSchema,
  contactMessageSchema,
  emailSuppressionSchema,
  googleCalendarConnectionSchema,
  googleEndedAccessSchema,
  legalAcceptanceSchema,
  notificationOutboxSchema,
  oauthClientSchema,
  sessionSchema,
  timelineEntrySchema,
  todoSchema,
  twoFactorSchema,
  userContactSchema,
  userSchema,
  verificationSchema,
  waitlistEntrySchema,
} from "../db/schema";
import { isError, newError } from "../errors";
import { fakeGoogleCalendar, setCalendarBackgroundRunner, setGoogleCalendarClient } from "../google";
import {
  accountDeletionService,
  careGroupInviteService,
  careGroupMemberService,
  careGroupService,
  connectorGrantService,
  googleCleanupService,
  googleConnectionService,
  timelineEntryService,
  todoService,
  userContactService,
  userService,
} from ".";
import { markSignUpUse } from "./linkSignUpUses";

// Deleting an account: `accountDeletionService`. The groups only they are in
// go whole; a shared one keeps everyone else and what they recorded; what was
// kept by their address is emptied; the evidence stays by bare id. Names and
// addresses are made up.

let google: FakeGoogleCalendar;
let pending: Promise<unknown>[] = [];
/** Wait for the work started after a commit (Google's cleanup). */
const settled = async () => {
  while (pending.length) await Promise.all(pending.splice(0));
};

beforeAll(() => setCalendarBackgroundRunner((work) => pending.push(work)));
afterAll(() => {
  setCalendarBackgroundRunner(null);
  setGoogleCalendarClient(undefined);
});
beforeEach(async () => {
  // Another test's cleanups hold tokens of its own fake.
  await getDb().delete(googleEndedAccessSchema);
  google = fakeGoogleCalendar();
  setGoogleCalendarClient(google);
  pending = [];
});

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");
const newAddress = (label: string) => `${label}-${randomUUID().slice(0, 8)}@example.com`;
const remove = (who: WorldUser) =>
  accountDeletionService.remove(who.ctx, { confirmEmail: ` ${who.user.email.toUpperCase()} ` });
const accountOf = async ({ user }: WorldUser) =>
  (await getDb().select().from(userSchema).where(eq(userSchema.id, user.id)))[0];
const membersOf = async (groupId: string) =>
  (
    await getDb()
      .select({ userId: careGroupMemberSchema.userId })
      .from(careGroupMemberSchema)
      .where(eq(careGroupMemberSchema.groupId, groupId))
  )
    .map((row) => row.userId)
    .sort();
const calendarIds = () =>
  google
    .calendars()
    .map((calendar) => calendar.id)
    .sort();
/** Their Google calendar for the group, by its id. */
const calendarOf = async ({ user }: WorldUser, groupId: string) => {
  const [row] = await getDb()
    .select({ calendarId: googleCalendarConnectionSchema.calendarId })
    .from(googleCalendarConnectionSchema)
    .where(
      and(
        eq(googleCalendarConnectionSchema.userId, user.id),
        eq(googleCalendarConnectionSchema.groupId, groupId),
        isNull(googleCalendarConnectionSchema.disconnectedAt),
      ),
    );
  return row!.calendarId;
};
/** What's still to end at Google, for anyone. */
const cleanups = () =>
  getDb()
    .select({ userId: googleEndedAccessSchema.userId, calendarId: googleEndedAccessSchema.calendarId })
    .from(googleEndedAccessSchema)
    .orderBy(googleEndedAccessSchema.id);
const auditOf = (userId: string) =>
  getDb()
    .select()
    .from(adminAuditLogSchema)
    .where(or(eq(adminAuditLogSchema.targetUserId, userId), eq(adminAuditLogSchema.actorId, userId)));

/** An email in the outbox to `recipient`. */
const mailTo = async (recipient: string, set: Partial<typeof notificationOutboxSchema.$inferInsert> = {}) => {
  const [row] = await getDb()
    .insert(notificationOutboxSchema)
    .values({
      name: "testMessage",
      recipient,
      subject: "A message",
      html: "<p>Hello</p>",
      text: "Hello",
      idempotencyKey: `test:${randomUUID()}`,
      createdBy: SYSTEM_USER.id,
      updatedBy: SYSTEM_USER.id,
      ...set,
    })
    .returning();
  return row!.id;
};
const mailRow = async (id: string) =>
  (
    await getDb()
      .select({
        recipient: notificationOutboxSchema.recipient,
        subject: notificationOutboxSchema.subject,
        html: notificationOutboxSchema.html,
        text: notificationOutboxSchema.text,
        status: notificationOutboxSchema.status,
        lastError: notificationOutboxSchema.lastError,
        sentAt: notificationOutboxSchema.sentAt,
      })
      .from(notificationOutboxSchema)
      .where(eq(notificationOutboxSchema.id, id))
  )[0];

/**
 * An account with a group of their own and, as a caretaker, a shared one, with
 * what hangs off both. Both groups sync to one Google account.
 */
const busyAccount = async () => {
  const w = await createWorld({ members: ["admin", "caretaker"] });
  const { groupId } = w;
  const me = w.u.caretaker;
  const { group: solo } = await createGroup(me);

  const clientId = `client-${randomUUID()}`;
  const redirectUri = "https://assistant.example.com/oauth/callback";
  await getDb()
    .insert(oauthClientSchema)
    .values({
      clientId,
      name: "Test Assistant",
      redirectUris: [redirectUri],
      tokenEndpointAuthMethod: "none",
      scopes: ["group:read", "group:write", "offline_access"],
    });
  ok(
    await careGroupService.update(system, {
      filter: { id: { type: "eq", value: groupId } },
      data: { connectorsEnabled: true },
    }),
  );
  for (const who of [me, w.u.owner])
    ok(await connectorGrantService.grant(who.ctx, { clientId, groupId, scope: "read", redirectUri }));
  for (const [who, inGroup, refreshToken] of [
    [me, groupId, "1//fake-refresh-shared"],
    [me, solo.id, "1//fake-refresh-solo"],
    [w.u.owner, groupId, "1//fake-refresh-owner"],
  ] as const) {
    const started = ok(await googleConnectionService.start(who.ctx, inGroup));
    const state = new URL(started.url).searchParams.get("state")!;
    ok(
      await googleConnectionService.complete(who.ctx, {
        code: google.grant({ refreshToken, account: who.user.id }),
        state,
      }),
    );
    await settled();
  }
  const entry = ok(
    await timelineEntryService.create(me.ctx, {
      groupId,
      kind: "note",
      title: "Ate lunch",
      occurredAt: "2026-11-17T12:00:00-08:00",
      timeZone: "America/Los_Angeles",
    }),
  )!;
  const todo = ok(
    await todoService.create(w.u.owner.ctx, {
      groupId,
      title: "Refill the pill box",
      assigneeId: me.user.id,
    }),
  )!;
  // The todo queued a push to the group's connections, which locks them: it finishes
  // before a test holds those locks in a transaction and waits for `settled` inside it.
  await settled();
  return { ...w, me, solo, entry, todo };
};

describe("deleting an account", () => {
  it("takes the group only they were in, and leaves the shared one its members and records", async () => {
    const w = await busyAccount();
    const { me, groupId } = w;
    const before = await membersOf(groupId);

    expect(codeOf(await remove(me))).toBe("ok");

    expect(await careGroupService.getById(system, w.solo.id)).toBeNull();
    expect(await membersOf(groupId)).toEqual(before.filter((id) => id !== me.user.id));
    // Their entry stays; its author is a bare id nobody answers to ("Former member").
    const [entry] = await getDb()
      .select()
      .from(timelineEntrySchema)
      .where(eq(timelineEntrySchema.id, w.entry.id));
    expect(entry).toMatchObject({ title: "Ate lunch", createdBy: me.user.id, deletedAt: null });
    expect(await accountOf(me)).toBeUndefined();
    // Unassigned, with no name left behind.
    const [todo] = await getDb().select().from(todoSchema).where(eq(todoSchema.id, w.todo.id));
    expect(todo).toMatchObject({ assigneeId: null, assigneeName: null, deletedAt: null });
    const grants = await getDb()
      .select({ userId: connectorGrantSchema.userId })
      .from(connectorGrantSchema)
      .where(and(eq(connectorGrantSchema.groupId, groupId), isNull(connectorGrantSchema.revokedAt)));
    expect(grants).toEqual([{ userId: w.u.owner.user.id }]);
  });

  it("revokes their Google connections, shared and solo, once it commits, and no one else's", async () => {
    const { me } = await busyAccount();
    const revokedInside = await withTransaction(async (tx) => {
      ok(await accountDeletionService.deleteAccount(tx, { userId: me.user.id, actorId: me.user.id }));
      await settled();
      return { tokens: google.revoked() };
    });
    expect(revokedInside).toEqual({ tokens: [] });
    await settled();
    expect(google.revoked().sort()).toEqual(["1//fake-refresh-shared", "1//fake-refresh-solo"]);
    expect(
      await getDb().$count(
        googleCalendarConnectionSchema,
        eq(googleCalendarConnectionSchema.userId, me.user.id),
      ),
    ).toBe(0);
  });

  it("removes their calendars from Google, shared and solo, and no other member's", async () => {
    const w = await busyAccount();
    const mine = [await calendarOf(w.me, w.groupId), await calendarOf(w.me, w.solo.id)];
    const owners = await calendarOf(w.u.owner, w.groupId);
    expect(calendarIds()).toEqual([...mine, owners].sort());

    ok(await remove(w.me));
    await settled();
    // Either token's revoke ends the grant of both, so both calendars went before it.
    expect(calendarIds()).toEqual([owners]);
    expect(await calendarOf(w.u.owner, w.groupId)).toBe(owners);
    expect(await cleanups()).toEqual([]);
  });

  it("queues every calendar in the deletion's transaction, before any token is revoked", async () => {
    const w = await busyAccount();
    const before = calendarIds();
    const mine = [await calendarOf(w.me, w.groupId), await calendarOf(w.me, w.solo.id)].sort();
    await withTransaction(async (tx) => {
      ok(await accountDeletionService.deleteAccount(tx, { userId: w.me.user.id, actorId: w.me.user.id }));
      await settled();
      const queued = await tx.select().from(googleEndedAccessSchema);
      expect(queued.map((row) => row.calendarId).sort()).toEqual(mine);
      expect(calendarIds()).toEqual(before);
      expect(google.revoked()).toEqual([]);
      return null;
    });
    await settled();
    expect(calendarIds()).toEqual(before.filter((id) => !mine.includes(id)));
  });

  it("holds every revoke while one calendar can't be deleted, then finishes", async () => {
    const w = await busyAccount();
    const owners = await calendarOf(w.u.owner, w.groupId);
    const stuck = await calendarOf(w.me, w.solo.id);
    setGoogleCalendarClient({
      ...google,
      refresh: async (token) => {
        const session = await google.refresh(token);
        if (isError(session)) return session;
        return {
          ...session,
          deleteCalendar: (id) =>
            id === stuck
              ? Promise.resolve(newError({ code: "googleCalendar:failed" }))
              : session.deleteCalendar(id),
        };
      },
    });
    ok(await remove(w.me));
    await settled();
    expect(calendarIds()).toEqual([stuck, owners].sort());
    expect(google.revoked()).toEqual([]);
    setGoogleCalendarClient(google);
    ok(await googleCleanupService.sweep({ now: new Date(Date.now() + 3_600_000) }));
    expect(calendarIds()).toEqual([owners]);
    expect(google.revoked()).not.toContain("1//fake-refresh-owner");
    expect(await cleanups()).toEqual([]);
  });

  it("still deletes the account when Google is down, and the sweep finishes without it", async () => {
    const w = await busyAccount();
    const { me, groupId } = w;
    const shared = await calendarOf(me, groupId);
    const solo = await calendarOf(me, w.solo.id);
    const owners = await calendarOf(w.u.owner, groupId);
    google.failCalls(true);
    expect(codeOf(await remove(me))).toBe("ok");
    await settled();
    expect(google.revoked()).toEqual([]);
    expect(calendarIds()).toEqual([shared, solo, owners].sort());
    // The account row is gone; what's left to do at Google isn't.
    expect(await accountOf(me)).toBeUndefined();
    const waiting = await cleanups();
    expect(waiting.map((row) => row.calendarId).sort()).toEqual([shared, solo].sort());
    expect(waiting.map((row) => row.userId)).toEqual([me.user.id, me.user.id]);

    google.failCalls(false);
    ok(await googleCleanupService.sweep({ now: new Date(Date.now() + 3_600_000) }));
    expect(calendarIds()).toEqual([owners]);
    expect(google.revoked().sort()).toEqual(["1//fake-refresh-shared", "1//fake-refresh-solo"]);
    expect(await cleanups()).toEqual([]);
  });

  it("keeps the calendar of a member who only leaves a group, or is removed from it", async () => {
    const w = await createWorld({ members: ["admin", "caretaker"] });
    for (const who of [w.u.admin, w.u.caretaker]) {
      const started = ok(await googleConnectionService.start(who.ctx, w.groupId));
      const state = new URL(started.url).searchParams.get("state")!;
      ok(await googleConnectionService.complete(who.ctx, { code: google.grant(), state }));
      await settled();
    }
    const before = calendarIds();
    expect(before).toHaveLength(2);
    ok(await careGroupMemberService.leave(w.u.admin.ctx, w.groupId));
    const [membership] = await getDb()
      .select({ id: careGroupMemberSchema.id })
      .from(careGroupMemberSchema)
      .where(
        and(
          eq(careGroupMemberSchema.groupId, w.groupId),
          eq(careGroupMemberSchema.userId, w.u.caretaker.user.id),
        ),
      );
    ok(await careGroupMemberService.remove(w.u.owner.ctx, membership!.id));
    await settled();
    expect(google.revoked()).toHaveLength(2);
    expect(calendarIds()).toEqual(before);
    expect(google.calls.deleteCalendar).toBe(0);
  });

  it("revokes the invites they made and deletes those to their inbox, aliases included", async () => {
    const w = await createWorld({ members: ["admin"] });
    const elsewhere = await createWorld({ members: [] });
    const me = w.u.admin;
    const invite = async (by: WorldUser, groupId: string, email: string) =>
      ok(await careGroupInviteService.createEmail(by.ctx, { groupId, email, role: "viewer", attested: true }))
        .invite.id;
    const mine = await invite(me, w.groupId, newAddress("ad-invitee"));
    const toMe = await invite(elsewhere.u.owner, elsewhere.groupId, me.user.email);
    const toAlias = await invite(elsewhere.u.owner, elsewhere.groupId, me.user.email.replace("@", "+care@"));
    const others = await invite(elsewhere.u.owner, elsewhere.groupId, newAddress("ad-other"));

    ok(await remove(me));

    const statusOf = async (id: string) =>
      (await getDb().select().from(careGroupInviteSchema).where(eq(careGroupInviteSchema.id, id)))[0]?.status;
    expect(await statusOf(mine)).toBe("revoked");
    expect(await statusOf(toMe)).toBeUndefined();
    expect(await statusOf(toAlias)).toBeUndefined();
    expect(await statusOf(others)).toBe("pending");
  });

  it("empties the mail to their address and skips what was waiting", async () => {
    const me = await createUser("ad-mail");
    const { email } = me.user;
    const waiting = await mailTo(email.toUpperCase());
    const sending = await mailTo(email, { status: "sending", claimedAt: new Date().toISOString() });
    const sent = await mailTo(email, { status: "sent", sentAt: "2026-11-20T12:00:00.000Z" });
    const failed = await mailTo(email, { status: "failed", lastError: `No such mailbox: ${email}` });
    const other = await mailTo(newAddress("ad-other"));

    ok(await remove(me));

    const empty = { recipient: "", subject: "", html: "", text: "" };
    for (const id of [waiting, sending])
      expect(await mailRow(id)).toMatchObject({
        ...empty,
        status: "skipped",
        lastError: "accountDeleted",
        sentAt: expect.any(String) as string,
      });
    expect(await mailRow(sent)).toMatchObject({ ...empty, status: "sent", lastError: null });
    expect(await mailRow(failed)).toMatchObject({ ...empty, status: "failed", lastError: null });
    expect(await mailRow(other)).toMatchObject({ subject: "A message", status: "pending", lastError: null });
  });

  it("takes the waitlist entry and contact messages under their exact address, and no one else's", async () => {
    const me = await createUser("ad-forms");
    const { email } = me.user;
    const tagged = email.replace("@", "+care@");
    const others = [tagged, newAddress("ad-other")];
    const by = { createdBy: SYSTEM_USER.id, updatedBy: SYSTEM_USER.id };
    const db = getDb();
    const entries = await db
      .insert(waitlistEntrySchema)
      .values([email, ...others].map((address) => ({ email: address, ...by })))
      .returning({ id: waitlistEntrySchema.id });
    const messages = await db
      .insert(contactMessageSchema)
      .values(
        [email, `  ${email.toUpperCase()} `, ...others].map((address) => ({
          name: "Alex Sample",
          email: address,
          topic: "question" as const,
          message: "Does it work offline?",
          ...by,
        })),
      )
      .returning({ id: contactMessageSchema.id });

    ok(await remove(me));

    const left = async (table: typeof waitlistEntrySchema | typeof contactMessageSchema, ids: string[]) =>
      (await db.select({ email: table.email }).from(table).where(inArray(table.id, ids)))
        .map((row) => row.email)
        .sort();
    const idsOf = (rows: { id: string }[]) => rows.map((row) => row.id);
    expect(await left(waitlistEntrySchema, idsOf(entries))).toEqual([...others].sort());
    expect(await left(contactMessageSchema, idsOf(messages))).toEqual([...others].sort());
  });

  it("blanks every cleared suppression of their address and leaves an active one whole", async () => {
    const me = await createUser("ad-bounced");
    const { email } = me.user;
    const db = getDb();
    const cleared = {
      clearedAt: "2026-11-21T12:00:00.000Z",
      clearedBy: randomUUID(),
      clearReason: `Mailbox of ${email} fixed`,
    };
    const suppressed = async (address: string, set: Partial<typeof cleared> = {}) => {
      const [row] = await db
        .insert(emailSuppressionSchema)
        .values({
          address,
          reason: "bounce",
          eventId: `msg_${randomUUID()}`,
          createdAt: "2026-11-20T12:00:00.000Z",
          createdBy: SYSTEM_USER.id,
          updatedBy: cleared.clearedBy,
          ...set,
        })
        .returning();
      return row!;
    };
    const mine = [await suppressed(email, cleared), await suppressed(email, cleared)];
    const kept = [
      await suppressed(email),
      await suppressed(email.replace("@", "+care@"), cleared),
      await suppressed(newAddress("ad-other"), cleared),
    ];

    ok(await remove(me));

    const rowOf = async (id: string) =>
      (await db.select().from(emailSuppressionSchema).where(eq(emailSuppressionSchema.id, id)))[0];
    for (const before of mine)
      expect(await rowOf(before.id)).toEqual({
        ...before,
        address: "",
        clearReason: null,
        updatedBy: SYSTEM_USER.id,
        updatedAt: expect.any(String) as string,
      });
    for (const before of kept) expect(await rowOf(before.id)).toEqual(before);
  });

  it("keeps consent, legal acceptance and the audit log by bare id, and records user.deleted", async () => {
    const w = await createWorld({ members: [] });
    const email = newAddress("ad-joiner");
    const { token } = ok(
      await careGroupInviteService.createEmail(w.u.owner.ctx, {
        groupId: w.groupId,
        email,
        role: "caretaker",
        attested: true,
      }),
    );
    const user = ok(await userService.create(system, { email, name: "Joiner" }))!;
    const me: WorldUser = { user, ctx: { authUser: { id: user.id, roleNames: user.roleNames } } };
    ok(await careGroupInviteService.accept(me.ctx, { token, consent: true, legal: true }));
    await getDb()
      .insert(adminAuditLogSchema)
      .values({ actorId: w.u.owner.user.id, action: "user.view", targetUserId: user.id });

    ok(await remove(me));

    expect(await getDb().$count(careGroupConsentSchema, eq(careGroupConsentSchema.userId, user.id))).toBe(1);
    expect(await getDb().$count(legalAcceptanceSchema, eq(legalAcceptanceSchema.userId, user.id))).toBe(1);
    const audit = await auditOf(user.id);
    expect(audit.map((row) => row.action).sort()).toEqual(["user.deleted", "user.view"]);
    expect(audit.find((row) => row.action === "user.deleted")).toMatchObject({
      actorId: user.id,
      targetUserId: user.id,
      reason: null,
      changes: {},
    });
  });

  it("takes the sessions, sign-in methods, contacts and every pending link or code", async () => {
    const me = await createUser("ad-signins");
    const other = await createUser("ad-other");
    const expiresAt = new Date(Date.now() + 3_600_000);
    const db = getDb();
    const linkId = randomUUID();
    for (const { user, ctx } of [me, other]) {
      await db.insert(sessionSchema).values({ userId: user.id, token: randomUUID(), expiresAt });
      await db
        .insert(accountSchema)
        .values({ userId: user.id, providerId: "credential", accountId: user.id, password: "not-a-hash" });
      await db.insert(twoFactorSchema).values({ userId: user.id, secret: "sealed", backupCodes: "sealed" });
      ok(await userContactService.update(ctx, { phones: [{ label: "Mobile", number: "(555) 010-2299" }] }));
      await db.insert(verificationSchema).values([
        { identifier: `sign-in-otp-${user.email}`, value: "hash:0", expiresAt },
        { identifier: `reset-password:${randomUUID()}`, value: user.id, expiresAt },
        { identifier: `magic-link:${randomUUID()}`, value: JSON.stringify({ email: user.email }), expiresAt },
        { identifier: `2fa-${randomUUID()}`, value: user.id, expiresAt },
      ]);
      await withTransaction((tx) => markSignUpUse(tx, linkId, user.email, expiresAt.toISOString()));
    }
    const left = async ({ user }: WorldUser) => ({
      sessions: await db.$count(sessionSchema, eq(sessionSchema.userId, user.id)),
      methods: await db.$count(accountSchema, eq(accountSchema.userId, user.id)),
      twoFactor: await db.$count(twoFactorSchema, eq(twoFactorSchema.userId, user.id)),
      contacts: await db.$count(userContactSchema, eq(userContactSchema.userId, user.id)),
      links: await db.$count(
        verificationSchema,
        or(
          eq(verificationSchema.value, user.id),
          like(verificationSchema.value, `%${user.email}%`),
          like(verificationSchema.identifier, `%${user.email}`),
        ),
      ),
    });
    const held = { sessions: 1, methods: 1, twoFactor: 1, contacts: 1, links: 4 };
    const signUpUses = () =>
      db.$count(verificationSchema, like(verificationSchema.identifier, `link-signup:${linkId}:%`));
    expect(await left(me)).toEqual(held);
    expect(await signUpUses()).toBe(2);

    ok(await remove(me));

    expect(await left(me)).toEqual({ sessions: 0, methods: 0, twoFactor: 0, contacts: 0, links: 0 });
    expect(await left(other)).toEqual(held);
    expect(await signUpUses()).toBe(1);
    expect(await accountOf(other)).toBeDefined();
  });

  it("records the staff member and their reason when staff delete it", async () => {
    const me = await createUser("ad-staffed");
    const staff = await createUser("ad-staff", "admin");
    ok(
      await withTransaction((tx) =>
        accountDeletionService.deleteAccount(tx, {
          userId: me.user.id,
          actorId: staff.user.id,
          reason: "Asked by email",
        }),
      ),
    );
    expect(await auditOf(me.user.id)).toEqual([
      expect.objectContaining({
        action: "user.deleted",
        actorId: staff.user.id,
        targetUserId: me.user.id,
        reason: "Asked by email",
      }),
    ]);
  });
});

describe("what refuses it", () => {
  it("names the shared groups they're the only owner of, and changes nothing", async () => {
    const w = await createWorld({ members: ["caretaker"] });
    const me = w.u.owner;
    const { group: solo } = await createGroup(me);
    // Owned with someone else: no blocker.
    const coOwner = await createUser("ad-co-owner");
    const { group: coOwned } = await createGroup(me, [{ user: coOwner.user, role: "owner" }]);
    const waiting = await mailTo(me.user.email);
    const groups = [{ id: w.groupId, name: w.recipient.displayName }];

    expect(await accountDeletionService.blockers(me.ctx)).toEqual(groups);
    const refused = await remove(me);
    expect(codeOf(refused)).toBe("accountDeletionService:lastOwner");
    expect(isError(refused) && refused.meta).toMatchObject({ groups });
    expect(await accountOf(me)).toBeDefined();
    for (const { id } of [w.group, solo, coOwned]) expect(await membersOf(id)).toContain(me.user.id);
    expect(await mailRow(waiting)).toMatchObject({ recipient: me.user.email, status: "pending" });
    expect(await auditOf(me.user.id)).toEqual([]);
  });

  it("has no blockers for a member, or the owner of a group only they are in", async () => {
    const w = await createWorld({ members: ["caretaker"] });
    await createGroup(w.u.caretaker);
    expect(await accountDeletionService.blockers(w.u.caretaker.ctx)).toEqual([]);
  });

  it("refuses a wrong email, a staff account and no one signed in", async () => {
    const me = await createUser("ad-wrong");
    for (const confirmEmail of ["", newAddress("ad-wrong"), me.user.email.replace("@", "+x@")])
      expect(codeOf(await accountDeletionService.remove(me.ctx, { confirmEmail }))).toBe(
        "accountDeletionService:wrongEmail",
      );
    expect(await accountOf(me)).toBeDefined();
    for (const role of ["admin", "support"] as const) {
      const staff = await createUser(`ad-${role}`, role);
      // The row decides, whatever an older session says.
      const stale = { ...staff, ctx: { authUser: { id: staff.user.id, roleNames: me.user.roleNames } } };
      for (const who of [staff, stale])
        expect(codeOf(await remove(who))).toBe("accountDeletionService:staffAccount");
      expect(await accountOf(staff)).toBeDefined();
    }
    const nobody = { authUser: null };
    expect(codeOf(await accountDeletionService.remove(nobody, { confirmEmail: "" }))).toBe(
      "permissions:unauthenticated",
    );
    expect(codeOf(await accountDeletionService.blockers(nobody))).toBe("permissions:unauthenticated");
  });

  it("answers notFound for an account already gone", async () => {
    const me = await createUser("ad-gone");
    ok(await remove(me));
    expect(codeOf(await remove(me))).toBe("accountDeletionService:notFound");
  });

  it("takes everything back, Google's revoke included, when the caller's transaction fails", async () => {
    const w = await busyAccount();
    const res = await withTransaction(async (tx) => {
      ok(await accountDeletionService.deleteAccount(tx, { userId: w.me.user.id, actorId: w.me.user.id }));
      return newError({ code: "accountDeletionService:db" });
    });
    expect(codeOf(res)).toBe("accountDeletionService:db");
    await settled();
    expect(google.revoked()).toEqual([]);
    expect(google.calls.deleteCalendar).toBe(0);
    expect(await cleanups()).toEqual([]);
    expect(await accountOf(w.me)).toBeDefined();
    expect(await membersOf(w.groupId)).toContain(w.me.user.id);
    expect(await membersOf(w.solo.id)).toEqual([w.me.user.id]);
    expect(await auditOf(w.me.user.id)).toEqual([]);
  });
});

describe("after a hand-over", () => {
  it("deletes the account once another member is owner and the actor is demoted", async () => {
    const w = await createWorld({ members: ["caretaker"] });
    const me = w.u.owner;
    expect(codeOf(await remove(me))).toBe("accountDeletionService:lastOwner");
    const { id: theirs } = await w.membershipOf(w.u.caretaker);
    const { id: mine } = await w.membershipOf(me);
    ok(await careGroupMemberService.updateRole(me.ctx, { id: theirs, role: "owner" }));
    ok(await careGroupMemberService.updateRole(me.ctx, { id: mine, role: "viewer" }));

    expect(await accountDeletionService.blockers(me.ctx)).toEqual([]);
    expect(codeOf(await remove(me))).toBe("ok");
    expect(await accountOf(me)).toBeUndefined();
    expect(await membersOf(w.groupId)).toEqual([w.u.caretaker.user.id]);
  });
});

describe("two at once", () => {
  it("lets one of two owners go and refuses the other, who is then the last", async () => {
    const w = await createWorld({ members: ["admin", "viewer"] });
    const { id } = await w.membershipOf(w.u.admin);
    ok(await careGroupMemberService.updateRole(w.u.owner.ctx, { id, role: "owner" }));
    const codes = (await Promise.all([remove(w.u.owner), remove(w.u.admin)])).map(codeOf).sort();
    expect(codes).toEqual(["accountDeletionService:lastOwner", "ok"]);
    expect(await membersOf(w.groupId)).toHaveLength(2);
  });

  it("deletes a group with the second of its only two members", async () => {
    const w = await createWorld({ members: ["admin"] });
    const { id } = await w.membershipOf(w.u.admin);
    ok(await careGroupMemberService.updateRole(w.u.owner.ctx, { id, role: "owner" }));
    const codes = (await Promise.all([remove(w.u.owner), remove(w.u.admin)])).map(codeOf);
    expect(codes).toEqual(["ok", "ok"]);
    expect(await careGroupService.getById(system, w.groupId)).toBeNull();
  });
});
