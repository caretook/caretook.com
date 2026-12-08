import type { GoogleEndedAccess } from "../db/schema";
import type { FakeGoogleCalendar, GoogleCalendarClient } from "../google";

import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { SYSTEM_USER } from "../constants";
import { getDb, withTransaction } from "../db";
import {
  googleCalendarConnectionSchema as connection,
  googleEndedAccessSchema as ended,
  googleOauthStateSchema as oauthState,
} from "../db/schema";
import { isError, newError } from "../errors";
import { fakeGoogleCalendar } from "../google";
import { openGoogleToken } from "../utils/googleToken";
import * as googleCleanupService from "./googleCleanupService";

// Ending access at Google, against the in-memory fake. The sweep takes every
// member's rows, so each test starts with none. Tokens are made up.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const START = new Date("2026-11-02T12:00:00.000Z");
const at = (ms: number) => new Date(START.getTime() + ms);

const audit = { createdBy: SYSTEM_USER.id, updatedBy: SYSTEM_USER.id };

let google: FakeGoogleCalendar;
let logged: string[];

beforeEach(async () => {
  await getDb().delete(ended);
  await getDb().delete(oauthState);
  google = fakeGoogleCalendar();
  logged = [];
  vi.spyOn(console, "error").mockImplementation((line: unknown) => void logged.push(String(line)));
});
afterEach(() => vi.restoreAllMocks());

/** A token Google gave (of `account`, else one of its own), as a connection held it. */
const tokenOf = async (account?: string) => {
  const tokens = ok(await google.exchangeCode({ code: google.grant({ account }), codeVerifier: "v" }));
  return tokens.refreshToken!;
};
const calendarOf = async (token: string) => {
  const session = ok(await google.refresh(token));
  return ok(await session.createCalendar({ summary: "Caretook: Edith Example", timeZone: "UTC" })).id;
};
const works = async (token: string) => !isError(await google.refresh(token));

const queue = async (userId: string, refreshToken: string, calendarId?: string, now = START) =>
  ok(
    await withTransaction((tx) =>
      googleCleanupService.enqueue(tx, { userId, refreshToken, calendarId }, { now }),
    ),
  ).id;

const rowOf = async (id: string): Promise<GoogleEndedAccess | undefined> =>
  (await getDb().select().from(ended).where(eq(ended.id, id)))[0];
const patch = (id: string, values: Partial<GoogleEndedAccess>) =>
  getDb().update(ended).set(values).where(eq(ended.id, id));
const time = (value: string | null | undefined) => (value ? new Date(value).getTime() : null);

const sweep = async (ms = 0, client: GoogleCalendarClient | null = google) =>
  ok(await googleCleanupService.sweep({ client, now: at(ms) }));
const runFor = async (userId: string, ms = 0, client: GoogleCalendarClient = google) =>
  ok(await googleCleanupService.runFor(userId, { client, now: at(ms) }));

/** The fake, with `before` run at each call of one session method. */
const hooked = (method: "listWindow" | "deleteCalendar", before: () => Promise<unknown>) => ({
  ...google,
  refresh: async (token: string) => {
    const session = await google.refresh(token);
    if (isError(session)) return session;
    return {
      ...session,
      [method]: async (...args: [string, Date, Date]) => {
        await before();
        return (session[method] as (...args: [string, Date, Date]) => Promise<unknown>)(...args);
      },
    };
  },
});

/** A member with a live connection whose calendar is `calendarId`. */
const liveMember = async (calendarId: string) => {
  const { u, groupId } = await createWorld({ members: [] });
  const userId = u.owner.user.id;
  const id = randomUUID();
  await getDb()
    .insert(connection)
    .values({ id, userId, groupId, calendarId, calendarName: "Caretook: Edith Example", ...audit });
  return { userId, groupId, connectionId: id };
};

const takenState = async (
  userId: string,
  groupId: string,
  { takenAt, expiresAt }: { takenAt: Date | null; expiresAt: Date },
) => {
  const id = randomUUID();
  await getDb()
    .insert(oauthState)
    .values({
      id,
      userId,
      groupId,
      stateHash: id,
      codeVerifierSealed: "sealed",
      takenAt: takenAt?.toISOString() ?? null,
      expiresAt: expiresAt.toISOString(),
      ...audit,
    });
  return id;
};

describe("a queued cleanup", () => {
  it("is sealed to its own row, for 7 days", async () => {
    const token = await tokenOf();
    const id = await queue(randomUUID(), token);
    const row = (await rowOf(id))!;
    expect(JSON.stringify(row)).not.toContain(token);
    expect(openGoogleToken(row.refreshTokenSealed, id)).toBe(token);
    expect(row).toMatchObject({ calendarId: null, attempts: 0, claimedAt: null, revokeInDoubt: true });
    expect(time(row.expiresAt)).toBe(at(7 * DAY).getTime());
    expect(time(row.nextAttemptAt)).toBe(START.getTime());
  });

  it("goes with the transaction that queued it", async () => {
    const token = await tokenOf();
    let id = "";
    const rolledBack = await withTransaction(async (tx) => {
      id = ok(await googleCleanupService.enqueue(tx, { userId: randomUUID(), refreshToken: token })).id;
      return newError({ code: "db:transaction" });
    });
    expect(isError(rolledBack)).toBe(true);
    expect(await rowOf(id)).toBeUndefined();
  });

  it("ends the grant and goes, for a member whose account is gone", async () => {
    const userId = randomUUID();
    const token = await tokenOf();
    const id = await queue(userId, token);
    expect(await runFor(userId)).toEqual({ claimed: 1, finished: 1, retried: 0, held: 0 });
    expect(google.revoked()).toEqual([token]);
    expect(await works(token)).toBe(false);
    expect(await rowOf(id)).toBeUndefined();
  });

  it("with a calendar, deletes the calendar first", async () => {
    const userId = randomUUID();
    const token = await tokenOf();
    const calendarId = await calendarOf(token);
    const id = await queue(userId, token, calendarId);
    google.failCalls(true, "revoke");
    expect(await runFor(userId)).toMatchObject({ retried: 1 });
    expect(google.calendars()).toEqual([]);
    expect((await rowOf(id))!.calendarId).toBeNull();
    expect(await works(token)).toBe(true);

    google.failCalls(false, "revoke");
    expect(await sweep(5 * MINUTE)).toMatchObject({ finished: 1 });
    expect(google.revoked()).toEqual([token]);
    expect(google.calls.deleteCalendar).toBe(1);
    expect(await rowOf(id)).toBeUndefined();
  });

  it("outlasts Google being down: backs off, and the sweep finishes it once", async () => {
    const userId = randomUUID();
    const token = await tokenOf();
    const id = await queue(userId, token, await calendarOf(token));
    google.failCalls(true);
    await runFor(userId);
    const first = (await rowOf(id))!;
    expect(first).toMatchObject({ attempts: 1, claimedAt: null });
    expect(time(first.nextAttemptAt)).toBe(at(5 * MINUTE).getTime());
    // Not due yet.
    expect(await sweep(4 * MINUTE)).toMatchObject({ claimed: 0 });
    expect(await sweep(5 * MINUTE)).toMatchObject({ claimed: 1, retried: 1 });
    const second = (await rowOf(id))!;
    expect(second.attempts).toBe(2);
    expect(time(second.nextAttemptAt)).toBe(at(15 * MINUTE).getTime());

    google.failCalls(false);
    expect(await sweep(15 * MINUTE)).toMatchObject({ configured: true, claimed: 1, finished: 1 });
    expect(google.calendars()).toEqual([]);
    expect(google.revoked()).toEqual([token]);
    const calls = { ...google.calls };
    expect(await sweep(16 * MINUTE)).toMatchObject({ claimed: 0 });
    expect(google.calls).toEqual(calls);
    expect(await rowOf(id)).toBeUndefined();
    expect(logged.length).toBeGreaterThan(0);
    expect(logged.join()).not.toContain(token);
    expect(logged.join()).toContain(id);
  });

  it("backs off 5 minutes, doubling to 6 hours", () => {
    const delays = [1, 2, 3, 8, 50].map(googleCleanupService.cleanupRetryDelayMs);
    expect(delays).toEqual([5 * MINUTE, 10 * MINUTE, 20 * MINUTE, 6 * HOUR, 6 * HOUR]);
  });

  it("treats a throw as a failure, and logs nothing of it", async () => {
    const userId = randomUUID();
    const token = await tokenOf();
    const id = await queue(userId, token);
    const revoke = () => Promise.reject(new Error(`request with ${token}`));
    expect(await runFor(userId, 0, { ...google, revoke })).toMatchObject({ retried: 1 });
    expect(await rowOf(id)).toBeDefined();
    expect(logged.join()).not.toContain(token);
  });
});

describe("a shared grant", () => {
  it("is kept while a live connection has it: the row goes unrevoked", async () => {
    const token = await tokenOf("robin");
    const live = await tokenOf("robin");
    const { userId } = await liveMember(await calendarOf(live));
    const id = await queue(userId, token);
    expect(await runFor(userId)).toMatchObject({ finished: 1 });
    expect(google.revoked()).toEqual([]);
    expect(await works(live)).toBe(true);
    expect(await rowOf(id)).toBeUndefined();
  });

  it("still loses the ended connection's calendar", async () => {
    const token = await tokenOf("robin");
    const kept = await calendarOf(token);
    const gone = await calendarOf(token);
    const { userId } = await liveMember(kept);
    const id = await queue(userId, token, gone);
    await runFor(userId);
    expect(google.calendars().map((c) => c.id)).toEqual([kept]);
    expect(google.revoked()).toEqual([]);
    expect(await rowOf(id)).toBeUndefined();
  });

  it("of two rows, loses both calendars before either token", async () => {
    const userId = randomUUID();
    const a = await tokenOf("robin");
    const b = await tokenOf("robin");
    await queue(userId, a, await calendarOf(a));
    await queue(userId, b, await calendarOf(b));
    const inOrder: string[] = [];
    const client = {
      ...hooked("deleteCalendar", () => Promise.resolve(inOrder.push("delete"))),
      revoke: (token: string) => {
        inOrder.push("revoke");
        return google.revoke(token);
      },
    };
    expect(await runFor(userId, 0, client)).toMatchObject({ claimed: 2, finished: 2 });
    expect(inOrder).toEqual(["delete", "delete", "revoke", "revoke"]);
    expect(google.calendars()).toEqual([]);
    expect(await works(a)).toBe(false);
  });

  it("holds both tokens while one calendar's delete fails", async () => {
    const userId = randomUUID();
    const a = await tokenOf("robin");
    const b = await tokenOf("robin");
    const first = await queue(userId, a, await calendarOf(a));
    const second = await queue(userId, b, await calendarOf(b));
    let deletes = 0;
    const client = hooked("deleteCalendar", () => {
      google.failCalls(++deletes === 2, "deleteCalendar");
      return Promise.resolve();
    });
    expect(await runFor(userId, 0, client)).toMatchObject({ claimed: 2, held: 1, retried: 1 });
    expect(google.revoked()).toEqual([]);
    const rows = await getDb()
      .select()
      .from(ended)
      .where(inArray(ended.id, [first, second]));
    // Holding is no failed try.
    expect(rows.map((r) => [r.calendarId === null, r.attempts]).sort()).toEqual([
      [false, 1],
      [true, 0],
    ]);

    google.failCalls(false, "deleteCalendar");
    expect(await sweep(5 * MINUTE)).toMatchObject({ finished: 2 });
    expect(google.calendars()).toEqual([]);
    expect(await works(b)).toBe(false);
  });

  it("holds a token whose calendars are gone while another row, not due, has one", async () => {
    const userId = randomUUID();
    const a = await tokenOf("robin");
    const b = await tokenOf("robin");
    const id = await queue(userId, a);
    const waiting = await queue(userId, b, await calendarOf(b));
    await patch(waiting, { nextAttemptAt: at(HOUR).toISOString() });
    expect(await sweep()).toMatchObject({ claimed: 1, held: 1 });
    expect(await rowOf(id)).toBeDefined();
    expect(google.revoked()).toEqual([]);
    // One past its 7 days doesn't count.
    await patch(waiting, { expiresAt: at(5 * MINUTE).toISOString() });
    expect(await runFor(userId, 5 * MINUTE)).toMatchObject({ claimed: 1, finished: 1 });
    expect(google.revoked()).toEqual([a]);
  });

  it("holds a token when a row with a calendar is queued right after its grant was checked", async () => {
    const other = await tokenOf("robin");
    const calendarId = await calendarOf(other);
    const token = await tokenOf("someone-else");
    const { userId, connectionId } = await liveMember(calendarId);
    const id = await queue(userId, token);
    // The live connection ends while Google is asked about it.
    const client = hooked("listWindow", async () => {
      await getDb()
        .update(connection)
        .set({ disconnectedAt: START.toISOString() })
        .where(eq(connection.id, connectionId));
      await queue(userId, other, calendarId);
    });
    expect(await runFor(userId, 0, client)).toMatchObject({ claimed: 1, held: 1 });
    expect(google.revoked()).toEqual([]);
    expect(google.calendars().map((c) => c.id)).toEqual([calendarId]);

    expect(await sweep(5 * MINUTE)).toMatchObject({ finished: 2 });
    expect(google.calendars()).toEqual([]);
    expect(google.revoked()).toEqual(expect.arrayContaining([token, other]));
    expect(await rowOf(id)).toBeUndefined();
  });
});

describe("in doubt whether a live connection shares the grant", () => {
  const inDoubt = async () => {
    const live = await tokenOf("robin");
    const token = await tokenOf("someone-else");
    const { userId } = await liveMember(await calendarOf(live));
    const id = await queue(userId, token);
    google.failCalls(true, "listWindow");
    return { userId, token, id };
  };
  // Its next backoff (10 minutes) would pass its 7 days.
  const lastTry = 7 * DAY - 10 * MINUTE;

  it("waits, and revokes on the last try", async () => {
    const { token, id } = await inDoubt();
    expect(await sweep()).toMatchObject({ retried: 1 });
    expect(google.revoked()).toEqual([]);
    expect((await rowOf(id))!.attempts).toBe(1);
    expect(await sweep(lastTry)).toMatchObject({ finished: 1 });
    expect(google.revoked()).toEqual([token]);
    expect(await rowOf(id)).toBeUndefined();
  });

  it("still waits a moment before the last try", async () => {
    await inDoubt();
    await sweep();
    expect(await sweep(lastTry - 1)).toMatchObject({ retried: 1 });
    expect(google.revoked()).toEqual([]);
  });

  it("never revokes a row that says not to", async () => {
    const { id } = await inDoubt();
    await patch(id, { revokeInDoubt: false });
    await sweep();
    expect(await sweep(lastTry)).toMatchObject({ retried: 1 });
    expect(await sweep(7 * DAY)).toMatchObject({ expired: 1 });
    expect(google.revoked()).toEqual([]);
    expect(await rowOf(id)).toBeUndefined();
  });

  it("revokes once Google says it isn't shared", async () => {
    const { token } = await inDoubt();
    await sweep();
    google.failCalls(false, "listWindow");
    expect(await sweep(5 * MINUTE)).toMatchObject({ finished: 1 });
    expect(google.revoked()).toEqual([token]);
  });
});

describe("a connect in progress", () => {
  it("holds the revoke, and once it commits as live the row goes unrevoked", async () => {
    const { u, groupId } = await createWorld({ members: [] });
    const userId = u.owner.user.id;
    const token = await tokenOf("robin");
    const fresh = await tokenOf("robin");
    const id = await queue(userId, token);
    const state = await takenState(userId, groupId, { takenAt: START, expiresAt: at(10 * MINUTE) });
    expect(await runFor(userId, MINUTE)).toMatchObject({ held: 1 });
    expect((await rowOf(id))!.attempts).toBe(0);

    await getDb().delete(oauthState).where(eq(oauthState.id, state));
    await getDb()
      .insert(connection)
      .values({
        userId,
        groupId,
        calendarId: await calendarOf(fresh),
        calendarName: "Caretook: Edie",
        ...audit,
      });
    expect(await sweep(6 * MINUTE)).toMatchObject({ finished: 1 });
    expect(google.revoked()).toEqual([]);
    expect(await works(fresh)).toBe(true);
    expect(await rowOf(id)).toBeUndefined();
  });

  it("that began after the first look holds it too", async () => {
    const live = await tokenOf("robin");
    const token = await tokenOf("someone-else");
    const { userId, groupId } = await liveMember(await calendarOf(live));
    await queue(userId, token);
    const client = hooked("listWindow", () =>
      takenState(userId, groupId, { takenAt: START, expiresAt: at(10 * MINUTE) }),
    );
    expect(await runFor(userId, 0, client)).toMatchObject({ held: 1 });
    expect(google.revoked()).toEqual([]);
  });

  it("no longer holds it after 5 minutes, and another member's or one not back from Google never does", async () => {
    const { u, groupId } = await createWorld({ members: ["viewer"] });
    const userId = u.owner.user.id;
    const token = await tokenOf();
    await queue(userId, token);
    const expiresAt = at(10 * MINUTE);
    await takenState(userId, groupId, { takenAt: null, expiresAt });
    await takenState(u.viewer.user.id, groupId, { takenAt: at(5 * MINUTE), expiresAt });
    await takenState(userId, groupId, { takenAt: START, expiresAt });
    expect(await runFor(userId, 5 * MINUTE - 1)).toMatchObject({ held: 1 });
    expect(await runFor(userId, 5 * MINUTE)).toMatchObject({ finished: 1 });
    expect(google.revoked()).toEqual([token]);
  });
});

describe("a row's end", () => {
  it("comes when Google refuses its token", async () => {
    const userId = randomUUID();
    const withCalendar = await tokenOf();
    const calendarId = await calendarOf(withCalendar);
    google.revokeAccess(withCalendar);
    const first = await queue(userId, withCalendar, calendarId);
    expect(await runFor(userId)).toMatchObject({ finished: 1 });
    expect(google.revoked()).toEqual([]);
    expect(await rowOf(first)).toBeUndefined();

    // Google won't revoke one that has ended.
    const ending = await tokenOf();
    google.revokeAccess(ending);
    google.failCalls(true, "revoke");
    const second = await queue(userId, ending);
    expect(await runFor(userId)).toMatchObject({ finished: 1 });
    expect(await rowOf(second)).toBeUndefined();
  });

  it("comes when a refused token leaves its grant in doubt", async () => {
    const { userId } = await liveMember(await calendarOf(await tokenOf()));
    const token = await tokenOf();
    google.revokeAccess(token);
    const id = await queue(userId, token);
    expect(await runFor(userId)).toMatchObject({ finished: 1 });
    expect(google.revoked()).toEqual([]);
    expect(await rowOf(id)).toBeUndefined();
  });

  it("comes when its token doesn't open", async () => {
    const userId = randomUUID();
    const id = await queue(userId, await tokenOf());
    const other = (await rowOf(await queue(userId, await tokenOf())))!;
    await patch(id, { refreshTokenSealed: other.refreshTokenSealed });
    expect(await runFor(userId)).toMatchObject({ claimed: 2, finished: 2 });
    expect(google.calls.revoke).toBe(1);
  });

  it("comes after 7 days unfinished, logged without the token, Google set up here or not", async () => {
    const token = await tokenOf();
    const id = await queue(randomUUID(), token, await calendarOf(token));
    expect(await sweep(7 * DAY - 1, null)).toMatchObject({ configured: false, expired: 0 });
    expect(await rowOf(id)).toBeDefined();
    expect(await sweep(7 * DAY, null)).toMatchObject({ expired: 1 });
    expect(await rowOf(id)).toBeUndefined();
    expect(logged.join()).toContain(`id=${id}`);
    expect(logged.join()).not.toContain(token);
    expect(google.calls.deleteCalendar + google.calls.revoke).toBe(0);
  });
});

describe("claims", () => {
  it("never run a row twice at once, and a stuck one is taken after 10 minutes", async () => {
    const userId = randomUUID();
    const token = await tokenOf();
    const id = await queue(userId, token);
    const revoke = vi.fn(async () => {
      expect(await sweep(MINUTE)).toMatchObject({ claimed: 0 });
      expect(await runFor(userId, MINUTE)).toMatchObject({ claimed: 0 });
      return google.revoke(token);
    });
    await runFor(userId, 0, { ...google, revoke });
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(await rowOf(id)).toBeUndefined();

    const stuck = await queue(userId, await tokenOf());
    await patch(stuck, { claimedAt: START.toISOString() });
    expect(await sweep(10 * MINUTE - 1)).toMatchObject({ claimed: 0 });
    expect(await sweep(10 * MINUTE)).toMatchObject({ claimed: 1, finished: 1 });
  });

  it("split concurrent runs' rows between them", async () => {
    for (let i = 0; i < 4; i++) await queue(randomUUID(), await tokenOf());
    const runs = await Promise.all([sweep(), sweep(), sweep()]);
    expect(runs.reduce((sum, r) => sum + r.claimed, 0)).toBe(4);
    expect(google.calls.revoke).toBe(4);
  });

  it("take at most 20 rows a run", async () => {
    for (let i = 0; i < 21; i++) await queue(randomUUID(), await tokenOf());
    expect(await sweep()).toMatchObject({ claimed: 20, finished: 20 });
    expect(await sweep()).toMatchObject({ claimed: 1, finished: 1 });
  });

  it("leave other members' rows to their own run", async () => {
    const userId = randomUUID();
    const theirs = await queue(randomUUID(), await tokenOf());
    const before = await rowOf(theirs);
    await queue(userId, await tokenOf());
    expect(await runFor(userId)).toMatchObject({ claimed: 1, finished: 1 });
    expect(await rowOf(theirs)).toEqual(before);
  });

  it("do nothing without Google set up here", async () => {
    const userId = randomUUID();
    const id = await queue(userId, await tokenOf());
    expect(await googleCleanupService.runFor(userId, { client: null, now: START })).toBeNull();
    expect(await rowOf(id)).toMatchObject({ attempts: 0, claimedAt: null });
  });
});

describe("expired Google sign-in states", () => {
  it("go with the sweep; fresh ones and a connect in progress stay", async () => {
    const { u, groupId } = await createWorld({ members: [] });
    const add = (takenAt: Date | null, expiresAt: Date) =>
      takenState(u.owner.user.id, groupId, { takenAt, expiresAt });
    await add(null, at(-1));
    await add(at(-5 * MINUTE), at(-1));
    const fresh = await add(null, at(MINUTE));
    const inProgress = await add(at(-5 * MINUTE + 1), at(-1));
    expect(await sweep(0, null)).toMatchObject({ states: 2 });
    const left = await getDb().select({ id: oauthState.id }).from(oauthState);
    expect(left.map((s) => s.id).sort()).toEqual([fresh, inProgress].sort());
  });
});
