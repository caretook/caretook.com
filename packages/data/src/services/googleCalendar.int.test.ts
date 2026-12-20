import type { Tx } from "../db";
import type { GoogleCalendarConnection } from "../db/schema";
import type { AppError } from "../errors";
import type { FakeGoogleCalendar, GoogleCalendarClient } from "../google";

import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createGroup, createUser, createWorld, ok, system } from "../../test/fixtures";
import { withRerunPlan } from "../../test/rerunPlan";
import { getDb, withTransaction } from "../db";
import {
  calendarSyncJobSchema,
  DETAILS_CONSENT_VERSION,
  googleCalendarConnectionSchema,
  googleEndedAccessSchema,
  googleEventLinkSchema,
  googleOauthStateSchema,
  memberCalendarSettingSchema,
  todoSchema,
  userSchema,
} from "../db/schema";
import { isError, newError } from "../errors";
import {
  fakeGoogleCalendar,
  setCalendarBackgroundRunner,
  setGoogleCalendarClient,
  STATUS_PROPERTY,
  UID_PROPERTY,
} from "../google";
import { openGoogleToken } from "../utils/googleToken";
import * as calendarSettingService from "./calendarSettingService";
import * as calendarSyncService from "./calendarSyncService";
import * as careGroupMemberService from "./careGroupMemberService";
import * as entryProviderService from "./entryProviderService";
import * as googleCleanupService from "./googleCleanupService";
import * as googleConnectionService from "./googleConnectionService";
import * as providerService from "./providerService";
import * as todoService from "./todoService";
import * as timelineEntryService from "./timelineEntryService";
import * as userService from "./userService";

// Google Calendar, connect and push, against the
// in-memory fake. Pushes run as they do in production: queued in the
// writing service's transaction and started once it commits (the
// background runner is captured here and awaited), with the cron's sweep
// behind them. Names, places and tokens are made up.

let google: FakeGoogleCalendar;
let pending: Promise<unknown>[] = [];
/** Wait for every push started after a commit. */
const settled = async () => {
  while (pending.length) {
    const batch = pending;
    pending = [];
    await Promise.all(batch);
  }
};

beforeAll(() => {
  setCalendarBackgroundRunner((work) => pending.push(work));
});
afterAll(() => {
  setCalendarBackgroundRunner(null);
  setGoogleCalendarClient(undefined);
});
beforeEach(async () => {
  // The sweep takes every member's rows, so each test starts with none.
  await getDb().delete(googleEndedAccessSchema);
  google = fakeGoogleCalendar();
  setGoogleCalendarClient(google);
  pending = [];
});

const DAY = 86_400_000;
const inDays = (days: number, hour = 17) => {
  const at = new Date(Date.now() + days * DAY);
  at.setUTCHours(hour, 0, 0, 0);
  return at.toISOString();
};

const setup = async () => {
  const {
    u: { owner, caretaker, viewer },
    group,
    recipient,
  } = await createWorld({ members: ["caretaker", "viewer"] });
  const appointment = ok(
    await timelineEntryService.create(owner.ctx, {
      groupId: group.id,
      kind: "event",
      title: "Dialysis",
      place: "Riverside Clinic",
      occurredAt: inDays(1),
      endsAt: inDays(1, 18),
      timeZone: "America/Los_Angeles",
      details: null,
    }),
  )!;
  const todo = ok(
    await todoService.create(owner.ctx, {
      groupId: group.id,
      title: "Pick up the walker",
      dueOn: inDays(2).slice(0, 10),
    }),
  )!;
  return { owner, caretaker, viewer, group, recipient, appointment, todo };
};

/** Connect `who` through the whole flow (start, consent at the fake, complete). A reconnect names its `account`. */
const connect = async (
  who: { ctx: { authUser: { id: string } } },
  groupId: string,
  refreshToken?: string,
  account?: string,
) => {
  const started = ok(await googleConnectionService.start(who.ctx as never, groupId));
  const state = new URL(started.url).searchParams.get("state")!;
  const code = google.grant({ refreshToken, account });
  const done = ok(await googleConnectionService.complete(who.ctx as never, { code, state }));
  await settled();
  const [row] = await getDb()
    .select()
    .from(googleCalendarConnectionSchema)
    .where(eq(googleCalendarConnectionSchema.id, done.connectionId));
  return row!;
};

const summaries = (calendarId: string) => google.events(calendarId).map((e) => e.summary);

describe("connecting", () => {
  it("makes the member's own Caretook calendar and pushes the window, generic by default", async () => {
    const { owner, group, appointment, todo } = await setup();
    const conn = await connect(owner, group.id);
    expect(google.calendars()).toEqual([
      { id: conn.calendarId, summary: "Caretook: Edith Example", timeZone: "America/Los_Angeles" },
    ]);
    const events = google.events(conn.calendarId);
    expect(events.map((e) => [e.privateProperties[UID_PROPERTY], e.summary])).toEqual([
      [`entry:${appointment.id}`, "Event for Edith Example"],
      [`todo:${todo.id}`, "Todo for Edith Example"],
    ]);
    expect(JSON.stringify(events)).not.toMatch(/Dialysis|Riverside|walker/);
    expect(conn.lastPushedAt).not.toBeNull();
    // The work is done: no job waits.
    expect(
      await getDb().select().from(calendarSyncJobSchema).where(eq(calendarSyncJobSchema.groupId, group.id)),
    ).toEqual([]);
  });

  it("keeps the refresh token sealed to its connection", async () => {
    const { owner, group } = await setup();
    const conn = await connect(owner, group.id, "1//fake-refresh-robin-owner");
    expect(JSON.stringify(conn)).not.toContain("fake-refresh-robin-owner");
    expect(openGoogleToken(conn.refreshTokenSealed!, conn.id)).toBe("1//fake-refresh-robin-owner");
  });

  it("uses each Connect's state once, and only for the member who started it", async () => {
    const { owner, caretaker, group } = await setup();
    const started = ok(await googleConnectionService.start(owner.ctx, group.id));
    const state = new URL(started.url).searchParams.get("state")!;
    const someoneElse = await googleConnectionService.complete(caretaker.ctx, {
      code: google.grant(),
      state,
    });
    expect(isError(someoneElse) && someoneElse.code).toBe("googleConnectionService:badState");
    // Used up by the refused try.
    const again = await googleConnectionService.complete(owner.ctx, { code: google.grant(), state });
    expect(isError(again) && again.code).toBe("googleConnectionService:badState");
    expect(
      await getDb().select().from(googleOauthStateSchema).where(eq(googleOauthStateSchema.groupId, group.id)),
    ).toEqual([]);
  });

  it("refuses a state over 10 minutes old", async () => {
    const { owner, group } = await setup();
    const now = new Date();
    const started = ok(await googleConnectionService.start(owner.ctx, group.id, { now }));
    const state = new URL(started.url).searchParams.get("state")!;
    const late = await googleConnectionService.complete(
      owner.ctx,
      { code: google.grant(), state },
      { now: new Date(now.getTime() + 10 * 60_000) },
    );
    expect(isError(late) && late.code).toBe("googleConnectionService:badState");
  });

  it("is for members only, and needs Google set up", async () => {
    const { group } = await setup();
    const outsider = await createUser("outsider");
    const refused = await googleConnectionService.start(outsider.ctx, group.id);
    expect(isError(refused) && refused.code).toBe("googleConnectionService:notMember");
    const off = await googleConnectionService.start(outsider.ctx, group.id, { client: null });
    expect(isError(off) && off.code).toBe("googleConnectionService:notConfigured");
  });

  it("refuses a grant without lasting access", async () => {
    const { owner, group } = await setup();
    const started = ok(await googleConnectionService.start(owner.ctx, group.id));
    const state = new URL(started.url).searchParams.get("state")!;
    const done = await googleConnectionService.complete(owner.ctx, {
      code: google.grant({ refreshToken: null }),
      state,
    });
    expect(isError(done) && done.code).toBe("googleConnectionService:noRefreshToken");
  });
});

describe("pushing", () => {
  it("pushes an edited appointment once, after the save commits", async () => {
    const { owner, caretaker, group, appointment } = await setup();
    const conn = await connect(owner, group.id);
    const writes = google.calls.upsertEvent;
    ok(
      await timelineEntryService.update(caretaker.ctx, appointment.id, {
        occurredAt: inDays(1, 19),
        endsAt: inDays(1, 20),
      }),
    );
    await settled();
    expect(google.calls.upsertEvent).toBe(writes + 1);
    const moved = google
      .events(conn.calendarId)
      .find((e) => e.privateProperties[UID_PROPERTY] === `entry:${appointment.id}`);
    expect(moved?.start).toEqual({ dateTime: inDays(1, 19), timeZone: "America/Los_Angeles" });
    // Nothing changed since: the sweep makes no call.
    ok(await calendarSyncService.sweep());
    expect(google.calls.upsertEvent).toBe(writes + 1);
  });

  it("queues one job for many changes in one transaction", async () => {
    const { owner, group, appointment, todo } = await setup();
    await connect(owner, group.id);
    // Google off for a moment, so nothing runs the job before it's looked at.
    setGoogleCalendarClient(null);
    try {
      ok(
        await withTransaction(async (tx) => {
          ok(
            await timelineEntryService.update({ ...owner.ctx, tx }, appointment.id, {
              title: "Dialysis, chair 4",
            }),
          );
          ok(await todoService.update({ ...owner.ctx, tx }, todo.id, { title: "Pick up the walker today" }));
          return true;
        }),
      );
    } finally {
      setGoogleCalendarClient(google);
    }
    const jobs = await getDb()
      .select()
      .from(calendarSyncJobSchema)
      .where(eq(calendarSyncJobSchema.groupId, group.id));
    expect(jobs.map((j) => [j.reason, j.claimedAt])).toEqual([["entry", null]]);
    ok(await calendarSyncService.runDue());
  });

  it("takes appointments and todos deleted many at once off the calendar", async () => {
    const { owner, group, appointment, todo } = await setup();
    const conn = await connect(owner, group.id);
    expect(google.events(conn.calendarId)).toHaveLength(2);
    ok(await timelineEntryService.removeMany(owner.ctx, group.id, [appointment.id]));
    await settled();
    expect(google.events(conn.calendarId)).toHaveLength(1);
    ok(await todoService.removeMany(owner.ctx, group.id, [todo.id]));
    await settled();
    expect(google.events(conn.calendarId)).toEqual([]);
  });

  it("marks a cancelled appointment cancelled, and removes a deleted todo", async () => {
    const { owner, group, appointment, todo } = await setup();
    const conn = await connect(owner, group.id);
    ok(
      await timelineEntryService.update(owner.ctx, appointment.id, { cancelledAt: new Date().toISOString() }),
    );
    ok(await todoService.remove(owner.ctx, todo.id));
    await settled();
    const [event, ...rest] = google.events(conn.calendarId);
    expect(rest).toEqual([]);
    expect(event).toMatchObject({
      summary: "Cancelled: Event for Edith Example",
      privateProperties: { [UID_PROPERTY]: `entry:${appointment.id}`, [STATUS_PROPERTY]: "cancelled" },
    });
    const links = await getDb()
      .select()
      .from(googleEventLinkSchema)
      .where(eq(googleEventLinkSchema.connectionId, conn.id));
    expect(links.map((l) => l.itemUid)).toEqual([`entry:${appointment.id}`]);
  });

  it("pushes no subtask, and deletes an event held for one at the next daily push", async () => {
    const { owner, group, appointment, todo } = await setup();
    // `held` was pushed while it was top-level (as before subtasks were kept off Google); `fresh` is made a subtask.
    const held = ok(
      await todoService.create(owner.ctx, {
        groupId: group.id,
        title: "Call the pharmacy",
        dueOn: inDays(1).slice(0, 10),
      }),
    )!;
    const conn = await connect(owner, group.id);
    const uids = () => google.events(conn.calendarId).map((e) => e.privateProperties[UID_PROPERTY]);
    expect(uids()).toContain(`todo:${held.id}`);
    await getDb().update(todoSchema).set({ parentId: todo.id }).where(eq(todoSchema.id, held.id));
    const fresh = ok(
      await todoService.create(owner.ctx, {
        groupId: group.id,
        parentId: todo.id,
        title: "Measure the doorway",
        dueOn: inDays(1).slice(0, 10),
      }),
    )!;
    await settled();
    // Only this test's connection is due: the others' stop syncing here.
    await getDb()
      .update(googleCalendarConnectionSchema)
      .set({ lastError: "revoked" })
      .where(ne(googleCalendarConnectionSchema.id, conn.id));
    ok(await calendarSyncService.sweep({ now: new Date(Date.now() + 25 * 3_600_000) }));
    expect(uids().sort()).toEqual([`entry:${appointment.id}`, `todo:${todo.id}`].sort());
    const links = await getDb()
      .select()
      .from(googleEventLinkSchema)
      .where(eq(googleEventLinkSchema.connectionId, conn.id));
    expect(links.map((l) => l.itemUid).sort()).toEqual([`entry:${appointment.id}`, `todo:${todo.id}`].sort());
    expect(links.map((l) => l.itemUid)).not.toContain(`todo:${fresh.id}`);
  });

  it("pushes a Caretook event 200 days out", async () => {
    const { owner, caretaker, group } = await setup();
    const far = ok(
      await timelineEntryService.create(owner.ctx, {
        groupId: group.id,
        kind: "event",
        title: "Specialist visit",
        occurredAt: inDays(200),
        endsAt: inDays(200, 18),
        timeZone: "America/Los_Angeles",
        details: null,
      }),
    )!;
    const conn = await connect(caretaker, group.id);
    expect(google.events(conn.calendarId).map((e) => e.privateProperties[UID_PROPERTY])).toContain(
      `entry:${far.id}`,
    );
  });

  it("names only live providers, at the details level", async () => {
    const { owner, caretaker, group, appointment } = await setup();
    const provider = async (name: string) => {
      const made = ok(
        await providerService.create(owner.ctx, { groupId: group.id, type: "practice", name }),
      )!;
      ok(
        await entryProviderService.link(owner.ctx, {
          groupId: group.id,
          entryId: appointment.id,
          providerId: made.id,
        }),
      );
      return made;
    };
    const gone = await provider("Harbor Cardiology");
    await provider("Lakeside Nephrology");
    ok(await providerService.remove(owner.ctx, gone.id));
    await settled();

    const conn = await connect(caretaker, group.id);
    ok(
      await calendarSettingService.update(caretaker.ctx, group.id, {
        detailsConsent: true,
        detailsConsentVersion: DETAILS_CONSENT_VERSION,
      }),
    );
    await settled();
    const pushed = google
      .events(conn.calendarId)
      .find((e) => e.privateProperties[UID_PROPERTY] === `entry:${appointment.id}`)!;
    expect(pushed.description).toContain("Lakeside Nephrology");
    expect(JSON.stringify(pushed)).not.toContain("Harbor Cardiology");
  });

  it("rewrites the events when details go on, and back to generic when they go off", async () => {
    const { caretaker, group } = await setup();
    const conn = await connect(caretaker, group.id);
    ok(
      await calendarSettingService.update(caretaker.ctx, group.id, {
        detailsConsent: true,
        detailsConsentVersion: DETAILS_CONSENT_VERSION,
      }),
    );
    await settled();
    expect(summaries(conn.calendarId)).toEqual([
      "Event for Edith Example: Dialysis",
      "Todo for Edith Example: Pick up the walker",
    ]);
    expect(google.events(conn.calendarId)[0]!.location).toBe("Riverside Clinic");

    ok(await calendarSettingService.update(caretaker.ctx, group.id, { detailsConsent: false }));
    await settled();
    expect(summaries(conn.calendarId)).toEqual(["Event for Edith Example", "Todo for Edith Example"]);
    expect(JSON.stringify(google.events(conn.calendarId))).not.toMatch(/Dialysis|Riverside|walker/);
  });

  it("rewrites a member's events in a new language: one push per live connection, none without Google", async () => {
    const { owner, caretaker, viewer, group } = await setup();
    const conn = await connect(caretaker, group.id);
    const other = await createGroup(caretaker);
    const otherConn = await connect(caretaker, other.group.id);
    const ownerConn = await connect(owner, group.id);

    ok(await userService.updateOwnPreferences(viewer.ctx, { language: "es" }));
    ok(await userService.updateOwnPreferences(caretaker.ctx, { language: "es" }));
    const byConnection = await getDb()
      .select({ connectionId: calendarSyncJobSchema.connectionId })
      .from(calendarSyncJobSchema)
      .where(inArray(calendarSyncJobSchema.connectionId, [conn.id, otherConn.id, ownerConn.id]));
    expect(byConnection.map((j) => j.connectionId).sort()).toEqual([conn.id, otherConn.id].sort());

    await settled();
    expect(summaries(conn.calendarId)).toEqual(["Evento para Edith Example", "Tarea para Edith Example"]);
    expect(google.events(conn.calendarId)[0]!.description).toContain("Abrir en Caretook");
    expect(summaries(ownerConn.calendarId)).toEqual(["Event for Edith Example", "Todo for Edith Example"]);
  });

  it("goes generic when the consent wording changed, until the member agrees again", async () => {
    const { caretaker, group } = await setup();
    const conn = await connect(caretaker, group.id);
    ok(
      await calendarSettingService.update(caretaker.ctx, group.id, {
        detailsConsent: true,
        detailsConsentVersion: DETAILS_CONSENT_VERSION,
      }),
    );
    await settled();
    expect(summaries(conn.calendarId)).toContain("Event for Edith Example: Dialysis");

    await getDb()
      .update(memberCalendarSettingSchema)
      .set({ detailsConsentVersion: "2020-01-01" })
      .where(eq(memberCalendarSettingSchema.userId, caretaker.user.id));
    ok(await calendarSyncService.pushConnection(conn, { client: google }));
    expect(summaries(conn.calendarId)).toEqual(["Event for Edith Example", "Todo for Edith Example"]);
    expect(JSON.stringify(google.events(conn.calendarId))).not.toMatch(/Dialysis|Riverside|walker/);

    ok(
      await calendarSettingService.update(caretaker.ctx, group.id, {
        detailsConsent: true,
        detailsConsentVersion: DETAILS_CONSENT_VERSION,
      }),
    );
    await settled();
    expect(summaries(conn.calendarId)).toEqual([
      "Event for Edith Example: Dialysis",
      "Todo for Edith Example: Pick up the walker",
    ]);
  });

  it("goes generic for everyone when the owners forbid details", async () => {
    const { owner, caretaker, group } = await setup();
    const conn = await connect(caretaker, group.id);
    ok(
      await calendarSettingService.update(caretaker.ctx, group.id, {
        detailsConsent: true,
        detailsConsentVersion: DETAILS_CONSENT_VERSION,
      }),
    );
    await settled();
    ok(await calendarSettingService.setDetailsAllowed(owner.ctx, group.id, false));
    await settled();
    expect(summaries(conn.calendarId)).toEqual(["Event for Edith Example", "Todo for Edith Example"]);
  });

  it("keeps a viewer's calendar current too", async () => {
    const { owner, viewer, group, appointment } = await setup();
    const conn = await connect(viewer, group.id);
    ok(await timelineEntryService.remove(owner.ctx, appointment.id));
    await settled();
    expect(summaries(conn.calendarId)).toEqual(["Todo for Edith Example"]);
  });

  it("skips a disabled member's connection, and resumes when they are re-enabled", async () => {
    const { owner, caretaker, group, appointment } = await setup();
    const conn = await connect(caretaker, group.id);
    const setDisabled = (disabledAt: string | null) =>
      getDb().update(userSchema).set({ disabledAt }).where(eq(userSchema.id, caretaker.user.id));
    await setDisabled(new Date().toISOString());
    const writes = google.calls.upsertEvent;
    ok(
      await timelineEntryService.update(owner.ctx, appointment.id, {
        occurredAt: inDays(1, 19),
        endsAt: inDays(1, 20),
      }),
    );
    await settled();
    ok(await calendarSyncService.runDue());
    expect(google.calls.upsertEvent).toBe(writes);
    // The connection stays; re-enabling resumes pushes.
    const [kept] = await getDb()
      .select()
      .from(googleCalendarConnectionSchema)
      .where(eq(googleCalendarConnectionSchema.id, conn.id));
    expect(kept?.disconnectedAt).toBeNull();
    await setDisabled(null);
    ok(
      await timelineEntryService.update(owner.ctx, appointment.id, {
        occurredAt: inDays(1, 21),
        endsAt: inDays(1, 22),
      }),
    );
    await settled();
    expect(google.calls.upsertEvent).toBeGreaterThan(writes);
  });

  it("records a refused token (Reconnect Google) and stops pushing until reconnected", async () => {
    const { owner, group, appointment } = await setup();
    const conn = await connect(owner, group.id, "1//fake-refresh-to-revoke", "robin");
    google.revokeAccess("1//fake-refresh-to-revoke");
    ok(await timelineEntryService.update(owner.ctx, appointment.id, { title: "Dialysis, moved" }));
    await settled();
    expect(ok(await googleConnectionService.status(owner.ctx, group.id))).toMatchObject({
      connected: true,
      error: "revoked",
    });
    // Reconnecting keeps the calendar, clears the error and pushes again.
    const again = await connect(owner, group.id, undefined, "robin");
    expect(again.id).toBe(conn.id);
    expect(again.calendarId).toBe(conn.calendarId);
    expect(again.lastError).toBeNull();
    expect(google.calendars()).toHaveLength(1);
  });

  it("retries a passing failure with backoff, and doesn't stop the connection", async () => {
    const { owner, group, appointment } = await setup();
    await connect(owner, group.id);
    google.failCalls(true);
    ok(await timelineEntryService.update(owner.ctx, appointment.id, { title: "Dialysis, later" }));
    await settled();
    const [retry] = await getDb()
      .select()
      .from(calendarSyncJobSchema)
      .where(eq(calendarSyncJobSchema.groupId, group.id));
    expect(retry).toMatchObject({ attempts: 1, claimedAt: null, lastError: "googleCalendar:failed" });
    expect(new Date(retry!.nextAttemptAt).getTime()).toBeGreaterThan(Date.now() + 30_000);
    expect(ok(await googleConnectionService.status(owner.ctx, group.id))).toMatchObject({ error: null });
    google.failCalls(false);
  });

  it("claims no more jobs than its limit, the first due first, whatever the plan", async () => {
    const groupIds: string[] = [];
    for (let i = 0; i < 4; i++) {
      groupIds.push((await createGroup(await createUser(`claim-owner-${i}`))).group.id);
    }
    const jobIds = groupIds.map(() => randomUUID()).sort();
    // Due before any other test's job, by id the second first and the first last.
    await getDb()
      .insert(calendarSyncJobSchema)
      .values(
        groupIds.map((groupId, i) => ({
          id: jobIds[i],
          groupId,
          reason: "daily" as const,
          nextAttemptAt: new Date((i || groupIds.length) * 1_000).toISOString(),
          createdBy: system.authUser.id,
          updatedBy: system.authUser.id,
        })),
      );

    const summary = ok(
      await withRerunPlan(calendarSyncJobSchema, () => calendarSyncService.runDue({ limit: 2 })),
    );
    const mine = inArray(calendarSyncJobSchema.groupId, groupIds);
    const left = await getDb()
      .select()
      .from(calendarSyncJobSchema)
      .where(mine)
      .orderBy(asc(calendarSyncJobSchema.nextAttemptAt));
    await getDb().delete(calendarSyncJobSchema).where(mine);
    expect(summary.claimed).toBe(2);
    expect(left.map((j) => [j.groupId, j.attempts, j.claimedAt])).toEqual([
      [groupIds[3], 0, null],
      [groupIds[0], 0, null],
    ]);
  });

  it("queues nothing for a group without a connection", async () => {
    const { owner, group, appointment } = await setup();
    ok(await timelineEntryService.update(owner.ctx, appointment.id, { title: "Dialysis, chair 2" }));
    expect(
      await getDb().select().from(calendarSyncJobSchema).where(eq(calendarSyncJobSchema.groupId, group.id)),
    ).toEqual([]);
  });

  it("queues the daily push for a connection not pushed in a day", async () => {
    const { owner, group } = await setup();
    const conn = await connect(owner, group.id);
    // Only this test's connection is due: the others' stop syncing here.
    await getDb()
      .update(googleCalendarConnectionSchema)
      .set({ lastError: "revoked" })
      .where(ne(googleCalendarConnectionSchema.id, conn.id));
    const refreshes = google.calls.refresh;
    const result = ok(await calendarSyncService.sweep({ now: new Date(Date.now() + 25 * 3_600_000) }));
    expect(result).toMatchObject({ configured: true, queuedDaily: 1, pushed: 1 });
    expect(google.calls.refresh).toBe(refreshes + 1);
    const [row] = await getDb()
      .select()
      .from(googleCalendarConnectionSchema)
      .where(eq(googleCalendarConnectionSchema.id, conn.id));
    expect(new Date(row!.lastPushedAt!).getTime()).toBeGreaterThan(Date.now() + 24 * 3_600_000);
  });
});

describe("disconnecting", () => {
  it("revokes the token, forgets it and stops pushing; the calendar stays in Google", async () => {
    const { owner, group, appointment } = await setup();
    const conn = await connect(owner, group.id, "1//fake-refresh-disconnect");
    const before = google.events(conn.calendarId);
    expect(ok(await googleConnectionService.disconnect(owner.ctx, group.id))).toEqual({
      groupId: group.id,
      connected: false,
    });
    expect(google.revoked()).toEqual(["1//fake-refresh-disconnect"]);

    ok(await timelineEntryService.update(owner.ctx, appointment.id, { title: "Dialysis, chair 9" }));
    await settled();
    expect(google.events(conn.calendarId)).toEqual(before);
    const [row] = await getDb()
      .select()
      .from(googleCalendarConnectionSchema)
      .where(eq(googleCalendarConnectionSchema.id, conn.id));
    expect(row).toMatchObject({
      refreshTokenSealed: null,
      syncToken: null,
      calendarId: "",
      calendarName: "",
    });
    expect(await queuedOf(owner)).toEqual([]);
    expect(row!.disconnectedAt).not.toBeNull();
    expect(ok(await googleConnectionService.status(owner.ctx, group.id))).toEqual({
      connected: false,
      configured: true,
    });
    const twice = await googleConnectionService.disconnect(owner.ctx, group.id);
    expect(isError(twice) && twice.code).toBe("googleConnectionService:notConnected");
  });

  it("happens when a member leaves or is removed, and their token is revoked after the removal commits", async () => {
    const { owner, caretaker, viewer, group } = await setup();
    await connect(caretaker, group.id, "1//fake-refresh-leaver");
    await connect(viewer, group.id, "1//fake-refresh-removed");
    ok(await careGroupMemberService.leave(caretaker.ctx, group.id));
    const [membership] = ok(
      await careGroupMemberService.list(system, {
        filter: { groupId: { type: "eq", value: group.id }, userId: { type: "eq", value: viewer.user.id } },
      }),
    ).data;
    ok(await careGroupMemberService.remove(owner.ctx, membership!.id));
    await settled();
    expect(google.revoked().sort()).toEqual(["1//fake-refresh-leaver", "1//fake-refresh-removed"]);
    const live = await getDb()
      .select()
      .from(googleCalendarConnectionSchema)
      .where(
        and(
          eq(googleCalendarConnectionSchema.groupId, group.id),
          isNull(googleCalendarConnectionSchema.disconnectedAt),
        ),
      );
    expect(live).toEqual([]);
  });

  it("is left alone when the removal fails", async () => {
    const { owner, group } = await setup();
    await connect(owner, group.id, "1//fake-refresh-last-owner");
    // The last owner can't leave: the removal is refused, and nothing is disconnected.
    const refused = await careGroupMemberService.leave(owner.ctx, group.id);
    expect(isError(refused)).toBe(true);
    await settled();
    expect(google.revoked()).toEqual([]);
    expect(ok(await googleConnectionService.status(owner.ctx, group.id))).toMatchObject({ connected: true });
  });

  /** What the sweep does a day from now, when every row is due. */
  const sweepLater = async () =>
    ok(await googleCleanupService.sweep({ client: google, now: new Date(Date.now() + DAY) }));
  const membershipOf = async (who: { user: { id: string } }, groupId: string) =>
    ok(
      await careGroupMemberService.list(system, {
        filter: { groupId: { type: "eq", value: groupId }, userId: { type: "eq", value: who.user.id } },
      }),
    ).data[0]!.id;

  it("queues the cleanup when Google is down, keeping no name, id or token, and the sweep revokes", async () => {
    const { owner, group } = await setup();
    const token = "1//fake-refresh-down";
    const conn = await connect(owner, group.id, token);
    google.failCalls(true);
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      ok(await googleConnectionService.disconnect(owner.ctx, group.id));
      const lines = JSON.stringify(logged.mock.calls);
      expect(lines).toContain("Google cleanup failed");
      for (const secret of ["fake-refresh", conn.calendarId, conn.calendarName])
        expect(lines).not.toContain(secret);
    } finally {
      logged.mockRestore();
    }
    const row = await connectionRow(conn.id);
    expect(row).toMatchObject({
      refreshTokenSealed: null,
      syncToken: null,
      calendarId: "",
      calendarName: "",
    });
    expect(row.disconnectedAt).not.toBeNull();
    expect(google.revoked()).toEqual([]);
    const [queued, ...more] = await queuedOf(owner);
    expect(more).toEqual([]);
    expect(queued).toMatchObject({ calendarId: null, attempts: 1, claimedAt: null });
    expect(openGoogleToken(queued!.refreshTokenSealed, queued!.id)).toBe(token);

    google.failCalls(false);
    await sweepLater();
    expect(google.revoked()).toEqual([token]);
    expect(await queuedOf(owner)).toEqual([]);
    expect(google.calendars().map(({ id }) => id)).toContain(conn.calendarId);
  });

  it.each(["leaves", "is removed"] as const)(
    "queues the cleanup in the removal's transaction when its member %s; a rollback leaves nothing",
    async (how) => {
      const { owner, caretaker, group } = await setup();
      const token = "1//fake-refresh-removal";
      const conn = await connect(caretaker, group.id, token);
      const membershipId = await membershipOf(caretaker, group.id);
      const end = (tx: Tx): Promise<unknown> =>
        how === "leaves"
          ? careGroupMemberService.leave({ ...caretaker.ctx, tx }, group.id)
          : careGroupMemberService.remove({ ...owner.ctx, tx }, membershipId);
      const before = { ...google.calls };

      const undone = await withTransaction(async (tx) => {
        ok(await end(tx));
        expect(await queuedOf(caretaker, tx)).toHaveLength(1);
        return newError({ code: "googleCalendar:failed" });
      });
      expect(isError(undone) && undone.code).toBe("googleCalendar:failed");
      await settled();
      expect(await queuedOf(caretaker)).toEqual([]);
      expect(await connectionRow(conn.id)).toEqual(conn);
      expect(google.calls).toEqual(before);
      expect(google.revoked()).toEqual([]);

      const ended = await withTransaction(async (tx) => {
        ok(await end(tx));
        const queued = await queuedOf(caretaker, tx);
        expect(queued).toEqual([expect.objectContaining({ calendarId: null, revokeInDoubt: true })]);
        expect(pending).toEqual([]);
        return true;
      });
      expect(ended).toBe(true);
      await settled();
      expect(google.revoked()).toEqual([token]);
      expect(await queuedOf(caretaker)).toEqual([]);
      expect(await connectionRow(conn.id)).toMatchObject({ calendarId: "", calendarName: "" });
      expect(google.calendars().map(({ id }) => id)).toContain(conn.calendarId);
    },
  );

  it.each([true, false, undefined])(
    "with removeCalendar %s, deletes the calendar only if true",
    async (on) => {
      const { caretaker, owner, group } = await setup();
      const token = "1//fake-refresh-calendar";
      const conn = await connect(caretaker, group.id, token);
      const other = await connect(owner, group.id);
      google.failCalls(true);
      const ended = await withTransaction(async (tx) => {
        const done = await googleConnectionService.disconnectForMember(
          tx,
          group.id,
          caretaker.user.id,
          on === undefined ? {} : { removeCalendar: on },
        );
        return done ?? true;
      });
      expect(ended).toBe(true);
      await settled();
      const calendarId = on ? conn.calendarId : null;
      expect(await queuedOf(caretaker)).toEqual([expect.objectContaining({ calendarId })]);
      google.failCalls(false);
      await sweepLater();
      expect(await queuedOf(caretaker)).toEqual([]);
      expect(google.revoked()).toEqual([token]);
      const left = google.calendars().map(({ id }) => id);
      expect(left).toContain(other.calendarId);
      expect(left.includes(conn.calendarId)).toBe(!on);
    },
  );

  it.each(["disconnect", "removal"] as const)(
    "with no client configured, a %s queues nothing and still disconnects",
    async (how) => {
      const { caretaker, group } = await setup();
      const conn = await connect(caretaker, group.id, "1//fake-refresh-unconfigured");
      setGoogleCalendarClient(null);
      if (how === "disconnect") ok(await googleConnectionService.disconnect(caretaker.ctx, group.id));
      else ok(await careGroupMemberService.leave(caretaker.ctx, group.id));
      await settled();
      expect(await queuedOf(caretaker)).toEqual([]);
      const row = await connectionRow(conn.id);
      expect(row).toMatchObject({ refreshTokenSealed: null, calendarId: "", calendarName: "" });
      expect(row.disconnectedAt).not.toBeNull();
      expect(google.revoked()).toEqual([]);
    },
  );

  it("leaves a disabled member's connection out of the daily push, so it can't starve the others", async () => {
    const { owner, caretaker, group } = await setup();
    const mine = await connect(owner, group.id);
    const theirs = await connect(caretaker, group.id);
    const db = getDb();
    await db
      .update(googleCalendarConnectionSchema)
      .set({ lastError: "revoked" })
      .where(
        and(ne(googleCalendarConnectionSchema.id, mine.id), ne(googleCalendarConnectionSchema.id, theirs.id)),
      );
    await db
      .update(googleCalendarConnectionSchema)
      .set({ lastPushedAt: new Date(Date.now() - 3 * 24 * 3_600_000).toISOString() })
      .where(eq(googleCalendarConnectionSchema.id, theirs.id));
    await db
      .update(googleCalendarConnectionSchema)
      .set({ lastPushedAt: new Date(Date.now() - 2 * 24 * 3_600_000).toISOString() })
      .where(eq(googleCalendarConnectionSchema.id, mine.id));
    await db
      .update(userSchema)
      .set({ disabledAt: new Date().toISOString() })
      .where(eq(userSchema.id, caretaker.user.id));
    const result = ok(await calendarSyncService.sweep());
    expect(result).toMatchObject({ configured: true, queuedDaily: 1 });
    await db.update(userSchema).set({ disabledAt: null }).where(eq(userSchema.id, caretaker.user.id));
  });
});

/** The fake, with `act` run (awaited) inside the first `method` call on `calendarId`, before the call's answer comes back. */
const during = (
  method: "upsertEvent" | "deleteEvent",
  calendarId: string,
  act: () => Promise<unknown>,
  answer?: () => AppError,
): GoogleCalendarClient => {
  let acted = false;
  return {
    ...google,
    refresh: async (token) => {
      const session = await google.refresh(token);
      if (isError(session)) return session;
      const real = session[method] as (...args: unknown[]) => Promise<unknown>;
      const wrapped = async (...args: unknown[]) => {
        const result = await real(...args);
        if (acted || args[0] !== calendarId) return result;
        acted = true;
        await act();
        return answer ? answer() : result;
      };
      return { ...session, [method]: wrapped };
    },
  };
};

/** Run `work` in a transaction that commits only once another session waits for its locks. */
const heldUntilWaitedFor = (work: (tx: Tx) => Promise<unknown>) => {
  let started!: () => void;
  const locked = new Promise<void>((resolve) => (started = resolve));
  const committed = withTransaction(async (tx) => {
    const done = await work(tx);
    if (isError(done)) return done;
    const { rows } = await tx.execute(sql`SELECT pg_backend_pid() AS pid`);
    started();
    await vi.waitFor(
      async () => {
        const waiting = await getDb().execute(
          sql`SELECT 1 FROM pg_stat_activity WHERE ${rows[0]!.pid as number} = ANY(pg_blocking_pids(pid))`,
        );
        expect(waiting.rows.length).toBeGreaterThan(0);
      },
      { timeout: 10_000, interval: 20 },
    );
    return true;
  }).finally(() => started());
  return { locked, committed };
};

const linksOf = (conn: GoogleCalendarConnection) =>
  getDb().select().from(googleEventLinkSchema).where(eq(googleEventLinkSchema.connectionId, conn.id));
const jobsOf = (conn: GoogleCalendarConnection) =>
  getDb().select().from(calendarSyncJobSchema).where(eq(calendarSyncJobSchema.connectionId, conn.id));
/** What is queued to end at Google for `who`. */
const queuedOf = (who: { user: { id: string } }, tx?: Tx) =>
  (tx ?? getDb())
    .select()
    .from(googleEndedAccessSchema)
    .where(eq(googleEndedAccessSchema.userId, who.user.id));
const setDisabled = (userId: string, disabledAt: string | null) =>
  getDb().update(userSchema).set({ disabledAt }).where(eq(userSchema.id, userId));
const connectionRow = async (id: string) => {
  const [row] = await getDb()
    .select()
    .from(googleCalendarConnectionSchema)
    .where(eq(googleCalendarConnectionSchema.id, id));
  return row!;
};

describe("a push under way", () => {
  const clear = (conn: GoogleCalendarConnection) =>
    getDb()
      .update(googleEventLinkSchema)
      .set({ pushedHash: "" })
      .where(eq(googleEventLinkSchema.connectionId, conn.id));
  /** A caretaker connected, with both events to write again and no job waiting. */
  const toRewrite = async () => {
    const world = await setup();
    const conn = await connect(world.caretaker, world.group.id);
    await clear(conn);
    return { ...world, conn, upserts: google.calls.upsertEvent };
  };
  /** Queue a job with no run started for it, first in line: the test's own `runDue` takes it. */
  const queueFor = (target: { groupId: string } | { connectionId: string }) =>
    getDb()
      .insert(calendarSyncJobSchema)
      .values({
        ...target,
        reason: "daily",
        nextAttemptAt: new Date(0).toISOString(),
        createdBy: system.authUser.id,
        updatedBy: system.authUser.id,
      });
  const disconnected = async (conn: GoogleCalendarConnection) => {
    expect(await linksOf(conn)).toEqual([]);
    expect(await jobsOf(conn)).toEqual([]);
    const row = await connectionRow(conn.id);
    expect(row).toMatchObject({
      refreshTokenSealed: null,
      syncToken: null,
      lastPushedAt: conn.lastPushedAt,
      lastError: null,
      lastErrorAt: null,
    });
    expect(row.disconnectedAt).not.toBeNull();
  };

  it.each(["disconnects", "leaves"] as const)(
    "stops after the event being written when its member %s, and keeps nothing",
    async (how) => {
      const { caretaker, group, conn, upserts } = await toRewrite();
      const client = during("upsertEvent", conn.calendarId, async () =>
        ok(
          how === "leaves"
            ? await careGroupMemberService.leave(caretaker.ctx, group.id)
            : await googleConnectionService.disconnect(caretaker.ctx, group.id),
        ),
      );
      const result = await calendarSyncService.pushConnection(conn, { client });
      await settled();
      expect(google.calls.upsertEvent).toBe(upserts + 1);
      await disconnected(conn);
      expect(result).toEqual({ status: "ended" });
    },
  );

  it("stops after the event being deleted when its member disconnects", async () => {
    const { owner, caretaker, group, conn, appointment, todo } = await toRewrite();
    setGoogleCalendarClient(null);
    ok(await timelineEntryService.remove(owner.ctx, appointment.id));
    ok(await todoService.remove(owner.ctx, todo.id));
    setGoogleCalendarClient(google);
    const deletes = google.calls.deleteEvent;
    const client = during("deleteEvent", conn.calendarId, async () =>
      ok(await googleConnectionService.disconnect(caretaker.ctx, group.id)),
    );
    const result = await calendarSyncService.pushConnection(conn, { client });
    expect(google.calls.deleteEvent).toBe(deletes + 1);
    await disconnected(conn);
    expect(result).toEqual({ status: "ended" });
  });

  it("writes no next event for an account disabled meanwhile, and keeps the link of the one written", async () => {
    const { caretaker, conn, upserts } = await toRewrite();
    const client = during("upsertEvent", conn.calendarId, () =>
      setDisabled(caretaker.user.id, new Date().toISOString()),
    );
    const result = await calendarSyncService.pushConnection(conn, { client });
    await setDisabled(caretaker.user.id, null);
    expect(google.calls.upsertEvent).toBe(upserts + 1);
    expect((await linksOf(conn)).filter((l) => l.pushedHash)).toHaveLength(1);
    expect(await connectionRow(conn.id)).toMatchObject({ lastError: null, lastPushedAt: conn.lastPushedAt });
    expect(result).toEqual({ status: "ended" });
  });

  it("makes no call for a connection of the same job disconnected before its turn", async () => {
    const { owner, caretaker, group, conn } = await toRewrite();
    const other = await connect(owner, group.id);
    await clear(conn);
    await clear(other);
    const members = { [conn.id]: caretaker, [other.id]: owner };
    // Whichever of the two is pushed first disconnects the other.
    let second: GoogleCalendarConnection | undefined;
    const refreshed: string[] = [];
    const drop = (theirs: GoogleCalendarConnection) => async () => {
      if (second) return;
      second = theirs;
      ok(await googleConnectionService.disconnect(members[theirs.id]!.ctx, group.id));
    };
    const first = during("upsertEvent", conn.calendarId, drop(other));
    const then = during("upsertEvent", other.calendarId, drop(conn));
    const tokens = {
      [openGoogleToken(conn.refreshTokenSealed!, conn.id)!]: first,
      [openGoogleToken(other.refreshTokenSealed!, other.id)!]: then,
    };
    const client: GoogleCalendarClient = {
      ...google,
      refresh: (token) => {
        refreshed.push(token);
        return (tokens[token] ?? google).refresh(token);
      },
    };
    await queueFor({ groupId: group.id });
    const summary = ok(await calendarSyncService.runDue({ client }));
    expect(summary.retried).toBe(0);
    expect(refreshed).not.toContain(openGoogleToken(second!.refreshTokenSealed!, second!.id));
    await disconnected(second!);
  });

  it("drops the job of a push that fails as its member disconnects, instead of retrying it", async () => {
    const { caretaker, group, conn } = await toRewrite();
    const client = during(
      "upsertEvent",
      conn.calendarId,
      async () => ok(await googleConnectionService.disconnect(caretaker.ctx, group.id)),
      () => newError({ code: "googleCalendar:failed" }),
    );
    await queueFor({ connectionId: conn.id });
    ok(await calendarSyncService.runDue({ client }));
    await disconnected(conn);
  });

  it("doesn't stop a connection reconnected meanwhile when its old token fails", async () => {
    const { caretaker, group, conn } = await toRewrite();
    const client = during(
      "upsertEvent",
      conn.calendarId,
      async () => {
        // The fake's calendar is its token's, so the same one, sealed afresh.
        const token = openGoogleToken(conn.refreshTokenSealed!, conn.id)!;
        const again = await connect(caretaker, group.id, token);
        expect(again.id).toBe(conn.id);
      },
      () => newError({ code: "googleCalendar:revoked" }),
    );
    const result = await calendarSyncService.pushConnection(conn, { client });
    expect(await connectionRow(conn.id)).toMatchObject({ lastError: null, lastErrorAt: null });
    expect(result).toEqual({ status: "ended" });
  });

  it("waits for a disconnect that hasn't committed, then keeps nothing", async () => {
    const { caretaker, group, conn } = await toRewrite();
    let committed: Promise<unknown> = Promise.resolve();
    const client = during("upsertEvent", conn.calendarId, async () => {
      const held = heldUntilWaitedFor((tx) =>
        googleConnectionService.disconnect({ ...caretaker.ctx, tx }, group.id),
      );
      committed = held.committed;
      await held.locked;
    });
    const result = await calendarSyncService.pushConnection(conn, { client });
    expect(await committed).toBe(true);
    await disconnected(conn);
    expect(result).toEqual({ status: "ended" });
  });
});

describe("connecting while something else changes it", () => {
  const NEW = "1//fake-refresh-new";
  const OLD = "1//fake-refresh-old";
  type Who = Awaited<ReturnType<typeof setup>>["caretaker"];

  /** Consent given at the fake: what the callback gets. */
  const consent = async (who: Who, groupId: string, refreshToken = NEW, account?: string) => {
    const started = ok(await googleConnectionService.start(who.ctx, groupId));
    return {
      state: new URL(started.url).searchParams.get("state")!,
      code: google.grant({ refreshToken, account }),
    };
  };
  /**
   * The fake, with `act` run (awaited) inside the first `method` call, after
   * Google did it and before its answer comes back.
   */
  const actingIn = (
    method: "exchangeCode" | "refresh" | "createCalendar",
    act: () => Promise<unknown>,
    answer?: () => AppError,
  ): GoogleCalendarClient => {
    let acted = false;
    const acting = async <T>(result: T) => {
      if (acted) return result;
      acted = true;
      await act();
      return answer ? answer() : result;
    };
    return {
      ...google,
      exchangeCode: async (args) => {
        const result = await google.exchangeCode(args);
        return method === "exchangeCode" ? acting(result) : result;
      },
      refresh: async (token) => {
        const session = await google.refresh(token);
        if (method === "refresh") return acting(session);
        if (isError(session) || method !== "createCalendar") return session;
        return {
          ...session,
          createCalendar: async (args) => acting(await session.createCalendar(args)),
        };
      },
    };
  };
  /** `client`, as when every token is of one Google account: each sees every calendar. */
  const oneAccount = (client: GoogleCalendarClient): GoogleCalendarClient => ({
    ...client,
    refresh: async (token) => {
      const session = await client.refresh(token);
      return isError(session) ? session : { ...session, listWindow: () => Promise.resolve([]) };
    },
  });
  const rowsOf = (who: Who, groupId: string) =>
    getDb()
      .select()
      .from(googleCalendarConnectionSchema)
      .where(
        and(
          eq(googleCalendarConnectionSchema.userId, who.user.id),
          eq(googleCalendarConnectionSchema.groupId, groupId),
        ),
      );
  const liveOf = async (who: Who, groupId: string) =>
    (await rowsOf(who, groupId)).filter((row) => !row.disconnectedAt);
  const heldTokens = async (who: Who, groupId: string) =>
    (await rowsOf(who, groupId)).flatMap((row) =>
      row.refreshTokenSealed ? [openGoogleToken(row.refreshTokenSealed, row.id)] : [],
    );
  const ends = {
    disconnects: (who: Who, groupId: string) => googleConnectionService.disconnect(who.ctx, groupId),
    leaves: (who: Who, groupId: string) => careGroupMemberService.leave(who.ctx, groupId),
  };

  it.each([
    ["exchangeCode", "disconnects", "googleConnectionService:badState"],
    ["refresh", "disconnects", "googleConnectionService:badState"],
    ["exchangeCode", "leaves", "googleConnectionService:notMember"],
    ["refresh", "leaves", "googleConnectionService:notMember"],
  ] as const)(
    "refuses a reconnect when, during %s, its member %s, and revokes both tokens once it ended",
    async (method, how, code) => {
      const { caretaker, group } = await setup();
      const conn = await connect(caretaker, group.id, OLD, "robin");
      const back = await consent(caretaker, group.id, NEW, "robin");
      const client = actingIn(method, async () => {
        ok(await ends[how](caretaker, group.id));
        await settled();
        expect(google.revoked()).toEqual([]);
      });
      const done = await googleConnectionService.complete(caretaker.ctx, back, { client });
      await settled();
      expect(await heldTokens(caretaker, group.id)).toEqual([]);
      expect(await liveOf(caretaker, group.id)).toEqual([]);
      expect(await jobsOf(conn)).toEqual([]);
      expect(google.revoked()).toEqual([NEW]);
      ok(await googleCleanupService.runFor(caretaker.user.id));
      expect(google.revoked()).toEqual([NEW, OLD]);
      expect(isError(done) && done.code).toBe(code);
    },
  );

  it.each(["removed", "disabled"] as const)(
    "refuses a first connect whose member is %s meanwhile, and revokes its token",
    async (how) => {
      const { caretaker, group } = await setup();
      const back = await consent(caretaker, group.id);
      const client = actingIn("createCalendar", async () =>
        how === "removed"
          ? ok(await careGroupMemberService.leave(caretaker.ctx, group.id))
          : setDisabled(caretaker.user.id, new Date().toISOString()),
      );
      const done = await googleConnectionService.complete(caretaker.ctx, back, { client });
      await setDisabled(caretaker.user.id, null);
      await settled();
      expect(await rowsOf(caretaker, group.id)).toEqual([]);
      expect(google.revoked()).toEqual([NEW]);
      expect(isError(done) && done.code).toBe("googleConnectionService:notMember");
    },
  );

  // `held` commits its reconnect only once the other waits for it, so the other began before and acts after.
  it.each(["disconnects", "leaves", "is removed"] as const)(
    "revokes the token a reconnect just stored when its member %s",
    async (how) => {
      const { caretaker, group } = await setup();
      await connect(caretaker, group.id, OLD, "robin");
      const back = await consent(caretaker, group.id, NEW, "robin");
      const held = heldUntilWaitedFor((tx) =>
        googleConnectionService.complete({ ...caretaker.ctx, tx }, back),
      );
      await held.locked;
      const ended =
        how === "is removed"
          ? await withTransaction((tx) =>
              googleConnectionService.disconnectForMember(tx, group.id, caretaker.user.id),
            )
          : await ends[how](caretaker, group.id);
      expect(await held.committed).toBe(true);
      expect(isError(ended)).toBe(false);
      await settled();
      expect(await heldTokens(caretaker, group.id)).toEqual([]);
      expect(await liveOf(caretaker, group.id)).toEqual([]);
      // Only the one it found: at Google, that ends the account's whole grant.
      expect(google.revoked()).toEqual([NEW]);
    },
  );

  it("leaves the token a reconnect replaces alone at Google: revoking it would end the new one too", async () => {
    const { caretaker, group } = await setup();
    const conn = await connect(caretaker, group.id, OLD, "robin");
    const again = await connect(caretaker, group.id, NEW, "robin");
    expect(again.id).toBe(conn.id);
    expect(await heldTokens(caretaker, group.id)).toEqual([NEW]);
    expect(google.revoked()).toEqual([]);
  });

  it.each([
    ["another Google account", [NEW]],
    ["the same Google account", []],
  ])("keeps one of two connects at once; the loser, of %s, is refused", async (account, revoked) => {
    const { caretaker, group } = await setup();
    const loser = await consent(caretaker, group.id);
    const acting = actingIn("createCalendar", () => connect(caretaker, group.id, OLD));
    const client = account === "the same Google account" ? oneAccount(acting) : acting;
    const done = await googleConnectionService.complete(caretaker.ctx, loser, { client });
    expect(isError(done) && done.code).toBe("googleConnectionService:badState");
    expect(await heldTokens(caretaker, group.id)).toEqual([OLD]);
    expect(await liveOf(caretaker, group.id)).toHaveLength(1);
    expect(google.revoked()).toEqual(revoked);
  });

  it("returns the loser's error when two connects store at the same moment", async () => {
    const { caretaker, group } = await setup();
    const winner = await consent(caretaker, group.id, OLD);
    const loser = await consent(caretaker, group.id);
    const held = heldUntilWaitedFor((tx) =>
      googleConnectionService.complete({ ...caretaker.ctx, tx }, winner),
    );
    await held.locked;
    const done = await googleConnectionService.complete(caretaker.ctx, loser);
    expect(await held.committed).toBe(true);
    await settled();
    expect(isError(done) && done.code).toBe("googleConnectionService:badState");
    expect(await heldTokens(caretaker, group.id)).toEqual([OLD]);
    expect(google.revoked()).toEqual([NEW]);
  });

  it("keeps the later token of two reconnects at once", async () => {
    const { caretaker, group } = await setup();
    const conn = await connect(caretaker, group.id, OLD, "robin");
    const back = await consent(caretaker, group.id, NEW, "robin");
    const client = actingIn("exchangeCode", () =>
      connect(caretaker, group.id, "1//fake-refresh-between", "robin"),
    );
    ok(await googleConnectionService.complete(caretaker.ctx, back, { client }));
    await settled();
    expect((await liveOf(caretaker, group.id)).map((row) => row.id)).toEqual([conn.id]);
    expect(await heldTokens(caretaker, group.id)).toEqual([NEW]);
    expect(google.revoked()).toEqual([]);
  });

  it.each(["refresh", "createCalendar"] as const)(
    "revokes the token of a connect that fails in %s",
    async (method) => {
      const { caretaker, group } = await setup();
      const back = await consent(caretaker, group.id);
      const client = actingIn(
        method,
        () => Promise.resolve(),
        () => newError({ code: "googleCalendar:failed" }),
      );
      const done = await googleConnectionService.complete(caretaker.ctx, back, { client });
      expect(isError(done) && done.code).toBe("googleCalendar:failed");
      expect(google.revoked()).toEqual([NEW]);
    },
  );

  it("revokes nothing when a failed reconnect's live connection may share the account", async () => {
    const { caretaker, group } = await setup();
    await connect(caretaker, group.id, OLD);
    const back = await consent(caretaker, group.id);
    const client = actingIn(
      "refresh",
      () => Promise.resolve(),
      () => newError({ code: "googleCalendar:failed" }),
    );
    const done = await googleConnectionService.complete(caretaker.ctx, back, { client });
    expect(isError(done)).toBe(true);
    expect(await heldTokens(caretaker, group.id)).toEqual([OLD]);
    expect(google.revoked()).toEqual([]);
  });

  it("logs a failed revoke without the token", async () => {
    const { caretaker, group } = await setup();
    await connect(caretaker, group.id, OLD);
    const back = await consent(caretaker, group.id);
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const client = actingIn("refresh", async () => {
        ok(await googleConnectionService.disconnect(caretaker.ctx, group.id));
        google.failCalls(true);
      });
      const done = await googleConnectionService.complete(caretaker.ctx, back, { client });
      expect(isError(done) && done.code).toBe("googleConnectionService:badState");
      const lines = JSON.stringify(logged.mock.calls);
      expect(lines).toContain("Google revoke failed");
      expect(lines).not.toContain("fake-refresh");
      expect(JSON.stringify(done)).not.toContain("fake-refresh");
    } finally {
      logged.mockRestore();
    }
  });
});

describe("ending one of a member's connections", () => {
  const ONE = "1//fake-refresh-one";
  const TWO = "1//fake-refresh-two";
  const NEW = "1//fake-refresh-new";
  type Who = Awaited<ReturnType<typeof createUser>>;
  type Ends = (who: Who, groupId: string) => Promise<unknown>;

  /**
   * The fake with Google's grants: the tokens of one account see each other's
   * calendars (so do its tokens of another member), and revoking one ends
   * them all. A token is of the account named in `accounts`, else of `robin`.
   */
  const granting = (accounts: Record<string, string> = {}) => {
    const base = { ...google };
    const accountOf = (token: string) => accounts[token] ?? "robin";
    const given = new Set<string>();
    const calendarAccounts = new Map<string, string>();
    const asked: { token: string; calendarId: string }[] = [];
    const client: GoogleCalendarClient = {
      ...base,
      exchangeCode: async (args) => {
        const tokens = await base.exchangeCode(args);
        if (!isError(tokens) && tokens.refreshToken) given.add(tokens.refreshToken);
        return tokens;
      },
      refresh: async (token) => {
        const session = await base.refresh(token);
        if (isError(session)) return session;
        return {
          ...session,
          createCalendar: async (args) => {
            const made = await session.createCalendar(args);
            if (!isError(made)) calendarAccounts.set(made.id, accountOf(token));
            return made;
          },
          listWindow: async (calendarId, from, to) => {
            asked.push({ token, calendarId });
            const seen = await session.listWindow(calendarId, from, to);
            const own = calendarAccounts.get(calendarId) === accountOf(token);
            return isError(seen) && seen.code === "googleCalendar:notFound" && own ? [] : seen;
          },
        };
      },
      revoke: async (token) => {
        const revoked = await base.revoke(token);
        if (!isError(revoked))
          for (const other of given) if (accountOf(other) === accountOf(token)) base.revokeAccess(other);
        return revoked;
      },
    };
    setGoogleCalendarClient(client);
    const works = async (token: string) => !isError(await base.refresh(token));
    return { client, asked, works };
  };

  /** The same member in two groups (an owner of neither). */
  const inTwoGroups = async () => {
    const who = await createUser("member");
    const one = await createWorld({ members: [] });
    const two = await createWorld({ members: [] });
    for (const { groupId } of [one, two])
      ok(await careGroupMemberService.create(system, { groupId, userId: who.user.id, role: "caretaker" }));
    return { who, one, two };
  };
  /** Connected in both, with a token each. */
  const connectedInTwo = async (accounts: Record<string, string> = {}) => {
    const fake = granting(accounts);
    const world = await inTwoGroups();
    const first = await connect(world.who, world.one.groupId, ONE);
    const second = await connect(world.who, world.two.groupId, TWO);
    fake.asked.length = 0;
    return { ...world, ...fake, first, second };
  };
  const consent = async (who: Who, groupId: string) => {
    const started = ok(await googleConnectionService.start(who.ctx, groupId));
    const state = new URL(started.url).searchParams.get("state")!;
    return { state, code: google.grant({ refreshToken: NEW }) };
  };
  const disconnects: Ends = async (who, groupId) =>
    expect(ok(await googleConnectionService.disconnect(who.ctx, groupId))).toEqual({
      groupId,
      connected: false,
    });
  const leaves: Ends = async (who, groupId) => ok(await careGroupMemberService.leave(who.ctx, groupId));
  const isRemoved: Ends = async (who, groupId) => {
    const [membership] = ok(
      await careGroupMemberService.list(system, {
        filter: { groupId: { type: "eq", value: groupId }, userId: { type: "eq", value: who.user.id } },
      }),
    ).data;
    ok(await careGroupMemberService.remove(system, membership!.id));
  };
  const ways = [
    ["disconnects", disconnects],
    ["leaves", leaves],
    ["is removed", isRemoved],
  ] as const;

  it.each(ways)(
    "keeps the other group's connection when its member %s, and the last one ends the access",
    async (_how, end) => {
      const { who, one, two, first, second, works, asked } = await connectedInTwo();
      await end(who, one.groupId);
      await settled();
      expect(await connectionRow(first.id)).toMatchObject({ refreshTokenSealed: null, syncToken: null });
      expect(await linksOf(first)).toEqual([]);
      expect(await jobsOf(first)).toEqual([]);
      expect(google.revoked()).toEqual([]);
      expect(await works(TWO)).toBe(true);
      expect(asked).toEqual([{ token: ONE, calendarId: second.calendarId }]);

      await end(who, two.groupId);
      await settled();
      expect(google.revoked()).toEqual([TWO]);
      expect(await works(ONE)).toBe(false);
    },
  );

  it("keeps the other group's connection when a connect's member was removed meanwhile", async () => {
    const { client, works } = granting();
    const { who, one, two } = await inTwoGroups();
    await connect(who, two.groupId, TWO);
    const back = await consent(who, one.groupId);
    const done = await googleConnectionService.complete(who.ctx, back, {
      client: {
        ...client,
        exchangeCode: async (args) => {
          const tokens = await client.exchangeCode(args);
          await isRemoved(who, one.groupId);
          return tokens;
        },
      },
    });
    expect(isError(done) && done.code).toBe("googleConnectionService:notMember");
    expect(google.revoked()).toEqual([]);
    expect(await works(TWO)).toBe(true);

    await disconnects(who, two.groupId);
    expect(await works(NEW)).toBe(false);
  });

  it("revokes a removed member's new token when it can't be told whether another connection shares it", async () => {
    const { client } = granting();
    const { who, one, two } = await inTwoGroups();
    await connect(who, two.groupId, TWO);
    const back = await consent(who, one.groupId);
    const done = await googleConnectionService.complete(who.ctx, back, {
      client: {
        ...client,
        exchangeCode: async (args) => {
          const tokens = await client.exchangeCode(args);
          await isRemoved(who, one.groupId);
          google.failCalls(true, "listWindow");
          return tokens;
        },
      },
    });
    expect(isError(done) && done.code).toBe("googleConnectionService:notMember");
    expect(google.revoked()).toEqual([NEW]);
  });

  it.each(ways)(
    "revokes when the other connection is of another account and its member %s",
    async (_how, end) => {
      const { who, one, works, asked } = await connectedInTwo({ [TWO]: "robin-work" });
      await end(who, one.groupId);
      await settled();
      expect(google.revoked()).toEqual([ONE]);
      expect(await works(TWO)).toBe(true);
      // The other account's own token isn't used to find out.
      expect(asked.map(({ token }) => token)).toEqual([ONE]);
    },
  );

  it.each(ways)("asks nothing about another member's connection when its member %s", async (_how, end) => {
    const { asked } = granting();
    const { who, one } = await inTwoGroups();
    await connect(who, one.groupId, ONE);
    await connect(one.u.owner, one.groupId, TWO);
    asked.length = 0;
    const refreshes = google.calls.refresh;
    await end(who, one.groupId);
    await settled();
    expect(google.revoked()).toEqual([ONE]);
    expect(asked).toEqual([]);
    expect(google.calls.refresh).toBe(refreshes);
  });

  it("doesn't count a connection Google already refuses", async () => {
    const { who, one, second } = await connectedInTwo();
    await getDb()
      .update(googleCalendarConnectionSchema)
      .set({ lastError: "revoked" })
      .where(eq(googleCalendarConnectionSchema.id, second.id));
    await disconnects(who, one.groupId);
    expect(google.revoked()).toEqual([ONE]);
  });

  it("finds the one that shares the account past one it can't be told of", async () => {
    const { who, one, two, second, client, works } = await connectedInTwo();
    const three = await createWorld({ members: [] });
    ok(
      await careGroupMemberService.create(system, {
        groupId: three.groupId,
        userId: who.user.id,
        role: "viewer",
      }),
    );
    const third = await connect(who, three.groupId, NEW);
    // Whichever is asked about first fails; the other answers.
    let failed = false;
    const flaky: GoogleCalendarClient = {
      ...client,
      refresh: async (token) => {
        const session = await client.refresh(token);
        if (isError(session)) return session;
        return {
          ...session,
          listWindow: (...args) => {
            expect([second.calendarId, third.calendarId]).toContain(args[0]);
            if (failed) return session.listWindow(...args);
            failed = true;
            return Promise.resolve(newError({ code: "googleCalendar:failed" }));
          },
        };
      },
    };
    ok(await googleConnectionService.disconnect(who.ctx, one.groupId, { client: flaky }));
    expect(failed).toBe(true);
    expect(google.revoked()).toEqual([]);
    expect(await works(TWO)).toBe(true);
    expect(ok(await googleConnectionService.status(who.ctx, two.groupId))).toMatchObject({ connected: true });
  });

  const unsure: [string, (client: GoogleCalendarClient) => GoogleCalendarClient][] = [
    [
      "Google is down",
      (client) => ({
        ...client,
        refresh: () => Promise.resolve(newError({ code: "googleCalendar:failed" })),
      }),
    ],
    ["the check throws", (client) => ({ ...client, refresh: () => Promise.reject(new Error(`no ${ONE}`)) })],
    [
      "the calendar can't be read",
      (client) => ({
        ...client,
        refresh: async (token) => {
          const session = await client.refresh(token);
          if (isError(session)) return session;
          return {
            ...session,
            listWindow: () => Promise.resolve(newError({ code: "googleCalendar:failed" })),
          };
        },
      }),
    ],
  ];
  it.each(unsure.flatMap(([why, broken]) => ways.map(([how, end]) => [why, how, broken, end] as const)))(
    "waits, and nothing fails, when %s as its member %s; the sweep asks again",
    async (_why, _how, broken, end) => {
      const { who, one, client, first, works } = await connectedInTwo({ [TWO]: "robin-work" });
      setGoogleCalendarClient(broken(client));
      const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
      try {
        await end(who, one.groupId);
        await settled();
        expect(JSON.stringify(logged.mock.calls)).not.toContain("fake-refresh");
      } finally {
        logged.mockRestore();
      }
      expect((await connectionRow(first.id)).disconnectedAt).not.toBeNull();
      expect(google.revoked()).toEqual([]);
      expect(await queuedOf(who)).toHaveLength(1);

      ok(await googleCleanupService.sweep({ client, now: new Date(Date.now() + DAY) }));
      expect(google.revoked()).toEqual([ONE]);
      expect(await works(TWO)).toBe(true);
      expect(await queuedOf(who)).toEqual([]);
    },
  );

  it.each(ways)("has nothing to revoke when Google refuses the token as its member %s", async (_how, end) => {
    const { who, one, works } = await connectedInTwo({ [TWO]: "robin-work" });
    google.revokeAccess(ONE);
    await end(who, one.groupId);
    await settled();
    expect(google.revoked()).toEqual([]);
    expect(await queuedOf(who)).toEqual([]);
    expect(await works(TWO)).toBe(true);
  });

  it("revokes when the last two are disconnected at once, whichever commits last", async () => {
    const { who, one, two, client, works } = await connectedInTwo();
    // The second ends while the first asks: it found the second live, and leaves the grant to it.
    let ended = false;
    const meeting: GoogleCalendarClient = {
      ...client,
      refresh: async (token) => {
        const session = await client.refresh(token);
        if (isError(session) || token !== ONE) return session;
        return {
          ...session,
          listWindow: async (...args) => {
            const seen = await session.listWindow(...args);
            ended = true;
            await disconnects(who, two.groupId);
            return seen;
          },
        };
      },
    };
    ok(await googleConnectionService.disconnect(who.ctx, one.groupId, { client: meeting }));
    expect(ended).toBe(true);
    expect(google.revoked()).toEqual([TWO]);
    expect(await works(ONE)).toBe(false);
    expect(await works(TWO)).toBe(false);
  });

  it("revokes when two disconnects ask at the same moment", async () => {
    const { who, one, two, works } = await connectedInTwo();
    await Promise.all([disconnects(who, one.groupId), disconnects(who, two.groupId)]);
    expect(google.revoked().length).toBeGreaterThan(0);
    expect(await works(ONE)).toBe(false);
    expect(await works(TWO)).toBe(false);
  });

  it("revokes when one transaction ends both, deciding only once it commits", async () => {
    const { who, one, two, works } = await connectedInTwo();
    const ended = await withTransaction(async (tx) => {
      for (const { groupId } of [one, two])
        ok(await googleConnectionService.disconnectForMember(tx, groupId, who.user.id));
      expect(pending).toEqual([]);
      return true;
    });
    expect(ended).toBe(true);
    await settled();
    expect(google.revoked().length).toBeGreaterThan(0);
    expect(await works(ONE)).toBe(false);
    expect(await works(TWO)).toBe(false);
  });

  it("decides a disconnect in a caller's transaction once that commits", async () => {
    const { who, one, two, works } = await connectedInTwo();
    const ended = await withTransaction(async (tx) => {
      for (const { groupId } of [one, two])
        ok(await googleConnectionService.disconnect({ ...who.ctx, tx }, groupId));
      expect(google.revoked()).toEqual([]);
      return true;
    });
    expect(ended).toBe(true);
    await settled();
    expect(await works(ONE)).toBe(false);
    expect(await works(TWO)).toBe(false);
  });
});
