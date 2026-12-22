import type { FileStore } from "../files";
import type { FakeGoogleCalendar } from "../google";

import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createGroup, createUser, createWorld, ok, system } from "../../test/fixtures";
import { SYSTEM_USER } from "../constants";
import { getDb, withTransaction } from "../db";
import {
  adminAuditLogSchema,
  careGroupConsentSchema,
  careGroupJoinRequestSchema,
  connectorGrantSchema,
  googleCalendarConnectionSchema,
  googleEndedAccessSchema,
  notificationOutboxSchema,
  oauthClientSchema,
  oauthConsentSchema,
  recipientDocumentSchema,
  storedFileRemovalSchema,
} from "../db/schema";
import { isError, newError } from "../errors";
import { fakeGoogleCalendar, setCalendarBackgroundRunner, setGoogleCalendarClient } from "../google";
import {
  careGroupInviteService,
  careGroupService,
  connectorGrantService,
  documentPurgeService,
  googleCleanupService,
  googleConnectionService,
  providerService,
  timelineEntryService,
  todoService,
  userService,
} from ".";

// Deleting a care group: `careGroupService.remove`,
// an owner typing the group's name. Everything in the group goes; the
// evidence (consent, the audit log) stays by bare id; assistants and Google
// are cut off, its Google calendars deleted; waiting mail is skipped; its
// stored files are queued and the daily purge removes them. Names and addresses are made up.

let google: FakeGoogleCalendar;
let pending: Promise<unknown>[] = [];
/** Wait for the work started after a commit (Google's cleanup). */
const settled = async () => {
  while (pending.length) {
    const batch = pending;
    pending = [];
    await Promise.all(batch);
  }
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

const setup = async () => {
  const world = await createWorld({ members: ["admin", "caretaker"], extras: ["outsider"] });
  return { ...world, name: world.group.name };
};

/** Every table with a `group_id` column, and how many rows each holds for `groupId`. */
const groupRows = async (groupId: string) => {
  const db = getDb();
  const tables = await db.execute<{ table_name: string }>(sql`
    SELECT table_name FROM information_schema.columns
    WHERE table_schema = current_schema() AND column_name = 'group_id'
    ORDER BY table_name`);
  const counts: Record<string, number> = {};
  for (const { table_name } of tables.rows) {
    const [row] = (
      await db.execute<{ n: number }>(
        sql`SELECT count(*)::int AS n FROM ${sql.identifier(table_name)} WHERE group_id = ${groupId}`,
      )
    ).rows;
    counts[table_name] = row?.n ?? 0;
  }
  return counts;
};

/** An account that accepted an email invite from `inviter`: its consent row is evidence. */
const joinByEmail = async (
  inviter: { ctx: Parameters<typeof careGroupInviteService.createEmail>[0] },
  groupId: string,
) => {
  const email = newAddress("gd-joiner");
  const { token } = ok(
    await careGroupInviteService.createEmail(inviter.ctx, {
      groupId,
      email,
      role: "caretaker",
      attested: true,
    }),
  );
  const user = ok(await userService.create(system, { email, name: "Joiner" }))!;
  const joiner = { user, ctx: { authUser: { id: user.id, roleNames: user.roleNames } } };
  ok(await careGroupInviteService.accept(joiner.ctx, { token, consent: true, legal: true }));
  return joiner;
};

/** A registered assistant connected for `who`, with the plugin's consent row. */
const connectAssistant = async (who: { user: { id: string }; ctx: never }, groupId: string) => {
  const clientId = `client-${randomUUID()}`;
  const redirectUri = "https://assistant.example.com/oauth/callback";
  const scopes = ["group:read", "group:write", "offline_access"];
  await getDb()
    .insert(oauthClientSchema)
    .values({
      clientId,
      name: "Test Assistant",
      redirectUris: [redirectUri],
      tokenEndpointAuthMethod: "none",
      scopes,
    });
  ok(
    await careGroupService.update(system, {
      filter: { id: { type: "eq", value: groupId } },
      data: { connectorsEnabled: true },
    }),
  );
  ok(await connectorGrantService.grant(who.ctx, { clientId, groupId, scope: "read", redirectUri }));
  await getDb()
    .insert(oauthConsentSchema)
    .values({ clientId, userId: who.user.id, scopes, createdAt: new Date(), updatedAt: new Date() });
  return clientId;
};

/** `who`'s connection in the group. */
const connectionOf = async (who: { user: { id: string } }, groupId: string) => {
  const [row] = await getDb()
    .select()
    .from(googleCalendarConnectionSchema)
    .where(
      and(
        eq(googleCalendarConnectionSchema.groupId, groupId),
        eq(googleCalendarConnectionSchema.userId, who.user.id),
      ),
    );
  return row!;
};

/** Connect `who`'s Google Calendar for the group through the fake; the new calendar's id. */
const connectGoogle = async (
  who: { user: { id: string }; ctx: never },
  groupId: string,
  refreshToken: string,
  account?: string,
) => {
  const started = ok(await googleConnectionService.start(who.ctx, groupId));
  const state = new URL(started.url).searchParams.get("state")!;
  const code = google.grant({ refreshToken, account });
  ok(await googleConnectionService.complete(who.ctx, { code, state }));
  await settled();
  pending = [];
  return (await connectionOf(who, groupId)).calendarId;
};

const calendarIds = () =>
  google
    .calendars()
    .map(({ id }) => id)
    .sort();
const works = async (refreshToken: string) => !isError(await google.refresh(refreshToken));
const cleanups = () => getDb().select().from(googleEndedAccessSchema);

/** A waiting email. */
const queueMail = async (idempotencyKey: string, text = "Hello") => {
  const [row] = await getDb()
    .insert(notificationOutboxSchema)
    .values({
      name: "testMessage",
      recipient: newAddress("gd-mail"),
      subject: "A message",
      html: `<p>${text}</p>`,
      text,
      idempotencyKey,
      createdBy: SYSTEM_USER.id,
      updatedBy: SYSTEM_USER.id,
    })
    .returning();
  return row!.id;
};
const mailState = async (id: string) => {
  const [row] = await getDb()
    .select({ status: notificationOutboxSchema.status, lastError: notificationOutboxSchema.lastError })
    .from(notificationOutboxSchema)
    .where(eq(notificationOutboxSchema.id, id));
  return row;
};

const rowOf = async (id: string) => {
  const [row] = await getDb()
    .select()
    .from(notificationOutboxSchema)
    .where(eq(notificationOutboxSchema.id, id));
  return row!;
};

const sentAtOf = async (id: string) => {
  const [row] = await getDb()
    .select({ sentAt: notificationOutboxSchema.sentAt })
    .from(notificationOutboxSchema)
    .where(eq(notificationOutboxSchema.id, id));
  return row!.sentAt;
};

describe("deleting a care group", () => {
  it("empties every care table for the group and its invites; consent and the audit entry stay", async () => {
    const { u, groupId, name } = await setup();
    const joiner = await joinByEmail(u.admin, groupId);
    ok(
      await careGroupInviteService.createEmail(u.owner.ctx, {
        groupId,
        email: newAddress("gd-waiting"),
        role: "viewer",
        attested: true,
      }),
    );
    ok(
      await timelineEntryService.create(u.caretaker.ctx, {
        groupId,
        kind: "note",
        title: "Ate lunch",
        occurredAt: "2026-11-17T12:00:00-08:00",
        timeZone: "America/Los_Angeles",
      }),
    );
    ok(await todoService.create(u.owner.ctx, { groupId, title: "Refill the pill box" }));
    ok(await providerService.create(u.owner.ctx, { groupId, type: "clinician", name: "Dr. Example" }));
    const before = await groupRows(groupId);
    expect(before.care_group_invite).toBeGreaterThan(0);
    expect(before.timeline_entry).toBeGreaterThan(0);

    expect(
      codeOf(await careGroupService.remove(u.owner.ctx, { groupId, confirmName: ` ${name.toUpperCase()} ` })),
    ).toBe("ok");

    const after = await groupRows(groupId);
    // The evidence keeps its bare id; everything else is gone.
    const { care_group_consent: consents, ...rest } = after;
    expect(Object.entries(rest).filter(([, n]) => n > 0)).toEqual([]);
    expect(consents).toBe(1);
    expect(
      await getDb()
        .select()
        .from(careGroupConsentSchema)
        .where(eq(careGroupConsentSchema.userId, joiner.user.id)),
    ).toHaveLength(1);
    const audit = await getDb()
      .select()
      .from(adminAuditLogSchema)
      .where(
        and(eq(adminAuditLogSchema.targetGroupId, groupId), eq(adminAuditLogSchema.action, "group.deleted")),
      );
    expect(audit).toEqual([
      expect.objectContaining({ actorId: u.owner.user.id, targetUserId: null, reason: null, changes: {} }),
    ]);
  });

  it("revokes every assistant grant, with its tokens and consent", async () => {
    const { u, groupId, name } = await setup();
    const clientId = await connectAssistant(u.caretaker as never, groupId);
    ok(await careGroupService.remove(u.owner.ctx, { groupId, confirmName: name }));
    expect(
      await getDb().select().from(connectorGrantSchema).where(eq(connectorGrantSchema.groupId, groupId)),
    ).toEqual([]);
    expect(
      await getDb()
        .select()
        .from(oauthConsentSchema)
        .where(
          and(eq(oauthConsentSchema.userId, u.caretaker.user.id), eq(oauthConsentSchema.clientId, clientId)),
        ),
    ).toEqual([]);
  });

  it("revokes every member's Google connection once it commits", async () => {
    const { u, groupId, name } = await setup();
    await connectGoogle(u.owner as never, groupId, "1//fake-refresh-owner");
    await connectGoogle(u.caretaker as never, groupId, "1//fake-refresh-caretaker");

    ok(await careGroupService.remove(u.owner.ctx, { groupId, confirmName: name }));
    // Revoked once the deletion commits, in the background.
    await settled();
    expect(google.revoked().sort()).toEqual(["1//fake-refresh-caretaker", "1//fake-refresh-owner"]);
    expect(
      await getDb()
        .select()
        .from(googleCalendarConnectionSchema)
        .where(eq(googleCalendarConnectionSchema.groupId, groupId)),
    ).toEqual([]);
  });

  it("deletes every connected member's Google calendar once it commits", async () => {
    const { u, groupId, name } = await setup();
    const calendars = [
      await connectGoogle(u.owner as never, groupId, "1//fake-refresh-owner"),
      await connectGoogle(u.admin as never, groupId, "1//fake-refresh-admin"),
      await connectGoogle(u.caretaker as never, groupId, "1//fake-refresh-caretaker"),
    ].sort();
    expect(calendarIds()).toEqual(calendars);

    ok(await careGroupService.remove(u.owner.ctx, { groupId, confirmName: name }));
    await settled();
    expect(calendarIds()).toEqual([]);
    expect(await cleanups()).toEqual([]);
  });

  it("keeps a member's calendar for another group, and its access, though both share a grant", async () => {
    const { u, groupId, name } = await setup();
    const { group: other } = await createGroup(u.outsider, [{ user: u.caretaker.user, role: "caretaker" }]);
    const account = "caretaker-account";
    await connectGoogle(u.caretaker as never, groupId, "1//fake-refresh-here", account);
    const kept = await connectGoogle(u.caretaker as never, other.id, "1//fake-refresh-other", account);
    const before = await connectionOf(u.caretaker, other.id);

    ok(await careGroupService.remove(u.owner.ctx, { groupId, confirmName: name }));
    await settled();
    expect(calendarIds()).toEqual([kept]);
    expect(google.revoked()).toEqual([]);
    expect(await works("1//fake-refresh-other")).toBe(true);
    expect(await connectionOf(u.caretaker, other.id)).toEqual(before);
    expect(before).toMatchObject({ disconnectedAt: null, lastError: null });
    expect(await cleanups()).toEqual([]);
  });

  it("removes nothing at Google when it's rolled back", async () => {
    const { u, groupId } = await setup();
    const calendar = await connectGoogle(u.caretaker as never, groupId, "1//fake-refresh-caretaker");
    const before = await connectionOf(u.caretaker, groupId);

    const rolledBack = await withTransaction(async (tx) => {
      ok(await careGroupService.deleteGroup(tx, { groupId, actorId: u.owner.user.id }));
      expect(await tx.select().from(googleEndedAccessSchema)).toHaveLength(1);
      return newError({ code: "careGroupService:db" });
    });
    expect(codeOf(rolledBack)).toBe("careGroupService:db");
    await settled();
    expect(calendarIds()).toEqual([calendar]);
    expect(google.revoked()).toEqual([]);
    expect(google.calls.deleteCalendar).toBe(0);
    expect(await connectionOf(u.caretaker, groupId)).toEqual(before);
    expect(await cleanups()).toEqual([]);
    // Nor does a later sweep.
    ok(await googleCleanupService.sweep({ now: new Date(Date.now() + 3_600_000) }));
    expect(calendarIds()).toEqual([calendar]);
    expect(await works("1//fake-refresh-caretaker")).toBe(true);
  });

  it("still deletes the group when Google fails, and the sweep removes its calendars later", async () => {
    const { u, groupId, name } = await setup();
    const calendars = [
      await connectGoogle(u.admin as never, groupId, "1//fake-refresh-admin"),
      await connectGoogle(u.caretaker as never, groupId, "1//fake-refresh-caretaker"),
    ].sort();
    google.failCalls(true);
    expect(codeOf(await careGroupService.remove(u.owner.ctx, { groupId, confirmName: name }))).toBe("ok");
    await settled();
    expect(google.revoked()).toEqual([]);
    expect(await careGroupService.getById(system, groupId)).toBeNull();
    expect(calendarIds()).toEqual(calendars);

    google.failCalls(false);
    ok(await googleCleanupService.sweep({ now: new Date(Date.now() + 3_600_000) }));
    expect(calendarIds()).toEqual([]);
    expect(google.revoked().sort()).toEqual(["1//fake-refresh-admin", "1//fake-refresh-caretaker"]);
    expect(await cleanups()).toEqual([]);
  });

  it("skips the group's waiting mail with groupDeleted, and leaves other mail and sent mail alone", async () => {
    const { u, groupId, name } = await setup();
    const { invite } = ok(
      await careGroupInviteService.createEmail(u.owner.ctx, {
        groupId,
        email: newAddress("gd-invitee"),
        role: "viewer",
        attested: true,
      }),
    );
    const reminder = await queueMail(`reminder:${u.caretaker.user.id}:${groupId}:entry:${randomUUID()}:60:x`);
    const linked = await queueMail(
      `joinApproved:${randomUUID()}:x`,
      `Open https://app.example.com/app/groups/${groupId}`,
    );
    const invited = await queueMail(`groupInvite:${invite.id}:hash`);
    const other = await queueMail(`groupInvite:${randomUUID()}:hash`, "/app/groups/" + randomUUID());
    const sent = await queueMail(`reminder:${u.owner.user.id}:${groupId}:todo:${randomUUID()}:60:x`);
    await getDb()
      .update(notificationOutboxSchema)
      .set({ status: "sent" })
      .where(eq(notificationOutboxSchema.id, sent));

    ok(await careGroupService.remove(u.owner.ctx, { groupId, confirmName: name }));

    for (const id of [reminder, linked, invited])
      expect(await mailState(id)).toEqual({ status: "skipped", lastError: "groupDeleted" });
    expect(await mailState(other)).toEqual({ status: "pending", lastError: null });
    expect(await mailState(sent)).toEqual({ status: "sent", lastError: null });
  });

  it("gives skipped mail its sentAt, which the purge goes by", async () => {
    const { u, groupId, name } = await setup();
    const waiting = await queueMail(`reminder:${u.owner.user.id}:${groupId}:entry:${randomUUID()}:60:x`);
    const other = await queueMail(`groupInvite:${randomUUID()}:hash`);

    ok(await careGroupService.remove(u.owner.ctx, { groupId, confirmName: name }));

    const sentAt = await sentAtOf(waiting);
    expect(sentAt).not.toBeNull();
    expect(Math.abs(Date.now() - new Date(sentAt!).getTime())).toBeLessThan(5 * 60_000);
    expect(await sentAtOf(other)).toBeNull();
  });

  it("empties skipped mail's body, whatever its kind, and changes nothing else about it", async () => {
    const { u, groupId, name } = await setup();
    const reminder = await queueMail(`reminder:${u.owner.user.id}:${groupId}:entry:${randomUUID()}:60:x`);
    const linked = await queueMail(`joinApproved:${randomUUID()}:x`, `Open /app/groups/${groupId}`);
    const before = await Promise.all([reminder, linked].map(rowOf));

    ok(await careGroupService.remove(u.owner.ctx, { groupId, confirmName: name }));

    for (const row of before) {
      const { sentAt, updatedAt, ...after } = await rowOf(row.id);
      const { sentAt: _sentAt, updatedAt: _updatedAt, ...rest } = row;
      expect(after).toEqual({ ...rest, status: "skipped", lastError: "groupDeleted", html: "", text: "" });
      expect(sentAt).not.toBeNull();
      expect(updatedAt).not.toBeNull();
    }
  });

  it("leaves mail being sent as sending and expired, its body whole, and another group's alone", async () => {
    const { u, groupId, name } = await setup();
    const other = await setup();
    const keyFor = (group: string) => `reminder:${u.owner.user.id}:${group}:entry:${randomUUID()}:60:x`;
    const sending = async (group: string, expiresAt: string | null) => {
      const id = await queueMail(keyFor(group));
      await getDb()
        .update(notificationOutboxSchema)
        .set({ status: "sending", attempts: 1, claimedAt: sql`now()`, expiresAt })
        .where(eq(notificationOutboxSchema.id, id));
      return id;
    };
    const past = new Date(Date.now() - 3_600_000).toISOString();
    const ahead = new Date(Date.now() + 3_600_000).toISOString();
    const undated = await sending(groupId, null);
    const later = await sending(groupId, ahead);
    const earlier = await sending(groupId, past);
    const theirs = await sending(other.groupId, ahead);
    const theirsBefore = await rowOf(theirs);

    ok(await careGroupService.remove(u.owner.ctx, { groupId, confirmName: name }));

    for (const id of [undated, later, earlier]) {
      const row = await rowOf(id);
      expect(row).toMatchObject({ status: "sending", lastError: null, sentAt: null });
      expect(row.text).not.toBe("");
      const [{ over } = { over: false }] = await getDb()
        .select({ over: sql<boolean>`${notificationOutboxSchema.expiresAt} <= now()` })
        .from(notificationOutboxSchema)
        .where(eq(notificationOutboxSchema.id, id));
      expect(over).toBe(true);
    }
    // An expiry already past stays as it was.
    expect(new Date((await rowOf(earlier)).expiresAt!).toISOString()).toBe(past);
    expect(await rowOf(theirs)).toEqual(theirsBefore);
  });

  it("skips what goes back to pending, and expires what is claimed, while the deletion waits for the row", async () => {
    for (const [from, to] of [
      ["sending", "pending"],
      ["pending", "sending"],
    ] as const) {
      const { u, groupId, name } = await setup();
      const id = await queueMail(`reminder:${u.owner.user.id}:${groupId}:entry:${randomUUID()}:60:x`);
      await getDb()
        .update(notificationOutboxSchema)
        .set({ status: from })
        .where(eq(notificationOutboxSchema.id, id));
      let removing: Promise<unknown> | undefined;
      await getDb().transaction(async (tx) => {
        await tx
          .update(notificationOutboxSchema)
          .set({ status: to })
          .where(eq(notificationOutboxSchema.id, id));
        const [me] = (await tx.execute<{ pid: number }>(sql`SELECT pg_backend_pid() AS pid`)).rows;
        removing = careGroupService.remove(u.owner.ctx, { groupId, confirmName: name });
        await expect
          .poll(
            async () =>
              (
                await getDb().execute(
                  sql`SELECT 1 FROM pg_stat_activity WHERE ${me!.pid}::int = ANY(pg_blocking_pids(pid))`,
                )
              ).rows.length,
            { timeout: 5_000 },
          )
          .toBe(1);
      });
      expect(codeOf(await removing)).toBe("ok");
      const row = await rowOf(id);
      expect(row.status).toBe(to === "pending" ? "skipped" : "sending");
      expect(row.text === "").toBe(to === "pending");
      expect(row.expiresAt === null).toBe(to === "pending");
    }
  }, 20_000);

  it("skips the group's waiting join mail, a decline included, and leaves another group's alone", async () => {
    const { u, groupId, name } = await setup();
    const other = await setup();
    /** A declined join request by a made-up requester. */
    const declinedRequest = async (inGroup: string) => {
      const requester = await createUser("gd-requester");
      const [row] = await getDb()
        .insert(careGroupJoinRequestSchema)
        .values({
          groupId: inGroup,
          userId: requester.user.id,
          role: "viewer",
          status: "declined",
          decidedAt: new Date().toISOString(),
          createdBy: SYSTEM_USER.id,
          updatedBy: SYSTEM_USER.id,
        })
        .returning();
      return { requestId: row!.id, requesterId: requester.user.id };
    };
    const mine = await declinedRequest(groupId);
    const theirs = await declinedRequest(other.groupId);
    const declined = await queueMail(`joinDeclined:${mine.requestId}:${mine.requesterId}`, "Open /app");
    const requested = await queueMail(`joinRequested:${mine.requestId}:${u.owner.user.id}`, "Open /app");
    const elsewhere = await queueMail(`joinDeclined:${theirs.requestId}:${theirs.requesterId}`, "Open /app");

    ok(await careGroupService.remove(u.owner.ctx, { groupId, confirmName: name }));

    for (const id of [declined, requested])
      expect(await mailState(id)).toEqual({ status: "skipped", lastError: "groupDeleted" });
    expect(await mailState(elsewhere)).toEqual({ status: "pending", lastError: null });
  });

  it("refuses an admin, a caretaker, an outsider and a wrong name, and changes nothing", async () => {
    const { u, groupId, name } = await setup();
    const waiting = await queueMail(`reminder:${u.owner.user.id}:${groupId}:entry:${randomUUID()}:60:x`);
    const stranger = await createUser("gd-stranger");
    expect(codeOf(await careGroupService.remove(u.admin.ctx, { groupId, confirmName: name }))).toBe(
      "careGroupService:ownerOnly",
    );
    expect(codeOf(await careGroupService.remove(u.caretaker.ctx, { groupId, confirmName: name }))).toBe(
      "careGroupService:ownerOnly",
    );
    for (const who of [u.outsider, stranger])
      expect(codeOf(await careGroupService.remove(who.ctx, { groupId, confirmName: name }))).toBe(
        "careGroupService:notFound",
      );
    for (const confirmName of ["", "Another Family", `${name} 2`])
      expect(codeOf(await careGroupService.remove(u.owner.ctx, { groupId, confirmName }))).toBe(
        "careGroupService:wrongName",
      );
    expect(await careGroupService.getById(system, groupId)).toMatchObject({ id: groupId });
    expect(await mailState(waiting)).toEqual({ status: "pending", lastError: null });
    expect(
      await getDb().select().from(adminAuditLogSchema).where(eq(adminAuditLogSchema.targetGroupId, groupId)),
    ).toEqual([]);
  });
});

describe("a deleted group's stored files", () => {
  const objects = new Set<string>();
  const stuck = new Set<string>();
  /** The file store, in memory; a key in `stuck` fails to go. */
  const store: FileStore = {
    uploadUrl: () => Promise.reject(new Error("unused")),
    downloadUrl: () => Promise.reject(new Error("unused")),
    head: (key) => Promise.resolve(objects.has(key) ? 300 : null),
    read: () => Promise.reject(new Error("unused")),
    remove: (key) => {
      if (stuck.has(key)) return Promise.reject(new Error("store down"));
      objects.delete(key);
      return Promise.resolve();
    },
  };

  beforeEach(async () => {
    objects.clear();
    stuck.clear();
    await getDb().delete(storedFileRemovalSchema);
  });

  /** A stored document of the world's group; its storage keys. */
  const addDocument = async (
    { groupId, recipient }: Pick<Awaited<ReturnType<typeof setup>>, "groupId" | "recipient">,
    over: Partial<typeof recipientDocumentSchema.$inferInsert> = {},
  ) => {
    const fileKey = randomUUID();
    const previewKey = over.mime === "application/pdf" ? null : randomUUID();
    await getDb()
      .insert(recipientDocumentSchema)
      .values({
        id: randomUUID(),
        groupId,
        recipientId: recipient.id,
        kind: "directive",
        name: "POLST for Grandpa Arlo",
        mime: "image/jpeg",
        fileBytes: 300,
        previewBytes: previewKey && 40,
        fileKey,
        previewKey,
        wrappedKey: "wrapped-file-key",
        state: "ready",
        createdBy: SYSTEM_USER.id,
        updatedBy: SYSTEM_USER.id,
        ...over,
      });
    const keys = previewKey ? [fileKey, previewKey] : [fileKey];
    for (const key of keys) objects.add(key);
    return keys;
  };

  const queuedKeys = async () =>
    (await getDb().select().from(storedFileRemovalSchema)).map((row) => row.storageKey).sort();
  /** The purge as it runs `hours` from now, by the database's clock. */
  const purgeIn = async (hours: number, limits = {}) => {
    const { rows } = await getDb().execute<{ ms: number }>(
      sql`SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::float8 AS ms`,
    );
    const now = Number(rows[0]!.ms) + hours * 60 * 60 * 1000;
    const result = ok(await documentPurgeService.purge({ now, store, limits }));
    if ("skipped" in result) throw new Error("The purge skipped");
    return result;
  };

  it("are queued, removed and unconfirmed ones too, and go once no upload link is left; another group's stay", async () => {
    const world = await setup();
    const other = await setup();
    const keys = [
      await addDocument(world),
      await addDocument(world, { mime: "application/pdf" }),
      await addDocument(world, { deletedAt: "2026-11-17T12:00:00.000Z" }),
      await addDocument(world, { state: "pending" }),
    ]
      .flat()
      .sort();
    const kept = await addDocument(other);

    ok(await careGroupService.remove(world.u.owner.ctx, { groupId: world.groupId, confirmName: world.name }));
    expect(await queuedKeys()).toEqual(keys);

    // A link made just before the deletion still works.
    expect((await purgeIn(0)).groupDeleted).toBe(0);
    expect(objects.size).toBe(keys.length + kept.length);

    expect(await purgeIn(2)).toMatchObject({ groupDeleted: keys.length, objectsFailed: 0 });
    expect([...objects].sort()).toEqual([...kept].sort());
    expect(await queuedKeys()).toEqual([]);
  });

  it("aren't queued when the deletion is rolled back", async () => {
    const world = await setup();
    await addDocument(world);
    const rolledBack = await withTransaction(async (tx) => {
      ok(await careGroupService.deleteGroup(tx, { groupId: world.groupId, actorId: world.u.owner.user.id }));
      expect(await tx.select().from(storedFileRemovalSchema)).toHaveLength(2);
      return newError({ code: "careGroupService:db" });
    });
    expect(codeOf(rolledBack)).toBe("careGroupService:db");
    expect(await queuedKeys()).toEqual([]);
  });

  it("keep their place in the queue when they fail to go, hold up no other, and go the next run", async () => {
    const world = await setup();
    const [first] = (await addDocument(world)).sort();
    stuck.add(first!);
    ok(await careGroupService.remove(world.u.owner.ctx, { groupId: world.groupId, confirmName: world.name }));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    // One object a batch: the failed one comes first, and the run goes on past it.
    const result = await purgeIn(2, { batchSize: 1 });
    expect(result).toMatchObject({ groupDeleted: 1, objectsFailed: 1 });
    expect(await queuedKeys()).toEqual([first]);
    expect([...objects]).toEqual([first]);
    expect(String(log.mock.calls[0]![0])).toContain(first);
    log.mockRestore();

    stuck.clear();
    expect(await purgeIn(26)).toMatchObject({ groupDeleted: 1, objectsFailed: 0 });
    expect(await queuedKeys()).toEqual([]);
    expect(objects.size).toBe(0);
  });
});
