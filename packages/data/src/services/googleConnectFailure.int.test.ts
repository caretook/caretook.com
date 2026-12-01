import type { FakeGoogleCalendar, GoogleCalendarClient, GoogleCalendarSession } from "../google";

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createUser, createWorld, ok, system } from "../../test/fixtures";
import { getDb, withTransaction } from "../db";
import {
  calendarSyncJobSchema as job,
  googleCalendarConnectionSchema as connection,
  googleEndedAccessSchema as ended,
  googleOauthStateSchema as oauthState,
} from "../db/schema";
import { isError, newError } from "../errors";
import { fakeGoogleCalendar, setCalendarBackgroundRunner, setGoogleCalendarClient } from "../google";
import * as googleToken from "../utils/googleToken";
import * as careGroupMemberService from "./careGroupMemberService";
import * as googleCleanupService from "./googleCleanupService";
import * as googleConnectionService from "./googleConnectionService";

// Connects that fail, against the in-memory fake: what they leave at Google
// (nothing), what they mustn't end there, and the cleanups that wait for a
// connect. Names and tokens are made up.

const NEW = "1//fake-refresh-new";
const OLD = "1//fake-refresh-old";
const OTHER = "1//fake-refresh-other";

let google: FakeGoogleCalendar;
let logged: string[];
const pending: Promise<unknown>[] = [];
const settled = async () => {
  while (pending.length) await Promise.all(pending.splice(0));
};

beforeAll(() => setCalendarBackgroundRunner((work) => pending.push(work)));
afterAll(() => {
  setCalendarBackgroundRunner(null);
  setGoogleCalendarClient(undefined);
});
beforeEach(() => {
  google = fakeGoogleCalendar();
  setGoogleCalendarClient(google);
  logged = [];
  vi.spyOn(console, "error").mockImplementation((...line: unknown[]) => void logged.push(line.join(" ")));
});
afterEach(async () => {
  await settled();
  vi.restoreAllMocks();
});

type Who = Awaited<ReturnType<typeof createUser>>;

/** A member of two groups (an owner of neither). */
const setup = async () => {
  const who = await createUser("member");
  const worlds = [await createWorld({ members: [] }), await createWorld({ members: [] })];
  for (const { groupId } of worlds)
    ok(await careGroupMemberService.create(system, { groupId, userId: who.user.id, role: "caretaker" }));
  return { who, groupId: worlds[0]!.groupId, otherGroupId: worlds[1]!.groupId };
};

/** Consent given at the fake: what the callback gets. */
const consent = async (who: Who, groupId: string, refreshToken = NEW, account = "pat") => {
  const started = ok(await googleConnectionService.start(who.ctx, groupId));
  const state = new URL(started.url).searchParams.get("state")!;
  return { state, code: google.grant({ refreshToken, account }) };
};
const complete = (
  who: Who,
  back: Awaited<ReturnType<typeof consent>>,
  client: GoogleCalendarClient = google,
) => googleConnectionService.complete(who.ctx, back, { client });
const connect = async (who: Who, groupId: string, refreshToken: string, account = "pat") => {
  const done = ok(await complete(who, await consent(who, groupId, refreshToken, account)));
  await settled();
  return rowOf(done.connectionId);
};

const rowOf = async (id: string) =>
  (await getDb().select().from(connection).where(eq(connection.id, id)))[0]!;
const statesOf = (who: Who) => getDb().select().from(oauthState).where(eq(oauthState.userId, who.user.id));
const queuedOf = (who: Who) => getDb().select().from(ended).where(eq(ended.userId, who.user.id));
const works = async (token: string) => !isError(await google.refresh(token));
const codeOf = (done: unknown) => (isError(done) ? done.code : null);

/** The fake, with `act` run once, after the first `method` call and before its answer comes back. */
const actingIn = (
  method: "exchangeCode" | "createCalendar" | "listWindow",
  act: () => Promise<unknown>,
): GoogleCalendarClient => {
  let acted = false;
  const after = async <T>(result: T) => {
    if (acted) return result;
    acted = true;
    await act();
    return result;
  };
  const wrap = (session: GoogleCalendarSession): GoogleCalendarSession => ({
    ...session,
    createCalendar: async (args) => {
      const made = await session.createCalendar(args);
      return method === "createCalendar" ? after(made) : made;
    },
    listWindow: async (...args) => {
      const seen = await session.listWindow(...args);
      return method === "listWindow" ? after(seen) : seen;
    },
  });
  return {
    ...google,
    exchangeCode: async (args) => {
      const tokens = await google.exchangeCode(args);
      return method === "exchangeCode" ? after(tokens) : tokens;
    },
    refresh: async (token) => {
      const session = await google.refresh(token);
      return isError(session) ? session : wrap(session);
    },
  };
};

/** The member goes as the calendar is made, so `keep` refuses the connect. */
const refusedAfter = (who: Who, groupId: string, also: () => Promise<unknown> | void = () => undefined) =>
  actingIn("createCalendar", async () => {
    ok(await careGroupMemberService.leave(who.ctx, groupId));
    await also();
  });

/** The account's lock, which a connect's reread takes first. */
const REREAD = /from "user".* for no key update$/s;

/**
 * The fake, with the answer to the connect's COMMIT lost: the next COMMIT
 * after its `method` call rejects. "done": it committed first. "underway": it
 * commits once something waits for it (the reread), or at `land`. "never": it
 * rolls back instead. `since` runs before the answer is lost; with
 * `rereadFails`, the reread rejects too.
 */
const losingCommit = (
  method: "createCalendar" | "listWindow",
  commit: "done" | "underway" | "never",
  {
    rereadFails = false,
    since = () => Promise.resolve(),
  }: { rereadFails?: boolean; since?: () => Promise<unknown> } = {},
) => {
  type Query = (this: pg.PoolClient, ...args: unknown[]) => unknown;
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its own client below
  const query = pg.Client.prototype.query as unknown as Query;
  const lost = () => Promise.reject(new Error("Connection terminated unexpectedly"));
  let armed = false;
  let held: (() => Promise<unknown>) | null = null;
  const land = async () => {
    const commitHeld = held;
    held = null;
    await commitHeld?.();
  };
  const mock = vi.spyOn(pg.Client.prototype, "query") as unknown as {
    mockImplementation: (fn: Query) => void;
  };
  mock.mockImplementation(function (...args) {
    const [config] = args as [string | { text?: string }];
    const text = (typeof config === "string" ? config : config.text) ?? "";
    if (armed && text === "commit") {
      armed = false;
      if (commit !== "underway")
        return Promise.resolve(query.call(this, commit === "done" ? "commit" : "rollback"))
          .then(since)
          .then(lost);
      // Out of the pool, with its transaction open, until it lands.
      const release = this.release.bind(this);
      this.release = () => undefined;
      const rest = this as { query: unknown };
      rest.query = () => Promise.resolve();
      held = async () => {
        delete rest.query;
        await query.call(this, "commit");
        release();
      };
      return lost();
    }
    if (!REREAD.test(text)) return query.apply(this, args);
    if (rereadFails) return lost();
    const rows = query.apply(this, args);
    void land();
    return rows;
  });
  const client = actingIn(method, () => Promise.resolve((armed = true)));
  return { client, land };
};

/** A cleanup row of the member's, with a calendar to delete unless told otherwise. */
const queue = async (who: Who, refreshToken: string, calendarId?: string) =>
  ok(
    await withTransaction((tx) =>
      googleCleanupService.enqueue(tx, { userId: who.user.id, refreshToken, calendarId }),
    ),
  ).id;

/** Another connect of the member's, back from Google `minutes` ago. */
const otherConnect = async (who: Who, groupId: string, minutes = 0) => {
  const id = randomUUID();
  await getDb()
    .insert(oauthState)
    .values({
      id,
      userId: who.user.id,
      groupId,
      stateHash: id,
      codeVerifierSealed: "sealed",
      takenAt: new Date(Date.now() - minutes * 60_000).toISOString(),
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
      createdBy: who.user.id,
      updatedBy: who.user.id,
    });
  return id;
};

describe("a connect's state", () => {
  it("is taken while the connect goes on, refused as used, and gone once it ends", async () => {
    const { who, groupId } = await setup();
    const back = await consent(who, groupId);
    const client = actingIn("exchangeCode", async () => {
      const [state] = await statesOf(who);
      expect(state!.takenAt).not.toBeNull();
      const again = await complete(who, { ...back, code: google.grant({ refreshToken: OTHER }) });
      expect(codeOf(again)).toBe("googleConnectionService:badState");
      // The refused try doesn't end the connect in progress.
      expect(await statesOf(who)).toHaveLength(1);
    });
    ok(await complete(who, back, client));
    expect(await statesOf(who)).toEqual([]);
  });

  it("is gone after a connect that fails, or throws", async () => {
    const { who, groupId } = await setup();
    const refused = await complete(who, { ...(await consent(who, groupId)), code: "made-up" });
    expect(isError(refused)).toBe(true);
    expect(await statesOf(who)).toEqual([]);
    const thrown = complete(who, await consent(who, groupId), {
      ...google,
      exchangeCode: () => Promise.reject(new Error("no answer")),
    });
    await expect(thrown).rejects.toThrow("no answer");
    expect(await statesOf(who)).toEqual([]);
  });

  it("is spared for 5 minutes by the next start's purge, expired or not", async () => {
    const { who, groupId } = await setup();
    const recent = await otherConnect(who, groupId, 4);
    const stuck = await otherConnect(who, groupId, 6);
    ok(await googleConnectionService.start(who.ctx, groupId));
    const ids = (await statesOf(who)).map(({ id }) => id);
    expect(ids).toContain(recent);
    expect(ids).not.toContain(stuck);
  });
});

describe("a first connect that fails", () => {
  it("leaves no calendar, no grant and nothing stored when it can't be kept", async () => {
    const { who, groupId } = await setup();
    const back = await consent(who, groupId);
    const done = await complete(who, back, refusedAfter(who, groupId));
    expect(codeOf(done)).toBe("googleConnectionService:notMember");
    expect(google.calls.createCalendar).toBe(1);
    expect(google.calls.deleteCalendar).toBe(1);
    expect(google.calendars()).toEqual([]);
    expect(google.revoked()).toEqual([NEW]);
    expect(await works(NEW)).toBe(false);
    expect(await queuedOf(who)).toEqual([]);
    expect(await statesOf(who)).toEqual([]);
  });

  it("leaves none when its token can't be sealed", async () => {
    const { who, groupId } = await setup();
    const back = await consent(who, groupId);
    vi.spyOn(googleToken, "sealGoogleToken").mockReturnValue(null);
    const done = await complete(who, back);
    expect(codeOf(done)).toBe("googleConnectionService:keyMissing");
    expect(google.calls.createCalendar).toBe(1);
    expect(google.calendars()).toEqual([]);
    expect(google.revoked()).toEqual([NEW]);
  });

  it("leaves the grant to a live connection that shares it, and that one's calendar alone", async () => {
    const { who, groupId, otherGroupId } = await setup();
    const other = await connect(who, otherGroupId, OTHER);
    const back = await consent(who, groupId);
    await complete(who, back, refusedAfter(who, groupId));
    expect(google.calendars().map(({ id }) => id)).toEqual([other.calendarId]);
    expect(google.revoked()).toEqual([]);
    expect(await works(OTHER)).toBe(true);
  });

  it("tries a failing delete three times, logs it without the token, then revokes", async () => {
    const { who, groupId } = await setup();
    const back = await consent(who, groupId);
    google.failCalls(true, "deleteCalendar");
    const done = await complete(who, back, refusedAfter(who, groupId));
    expect(codeOf(done)).toBe("googleConnectionService:notMember");
    expect(google.calls.deleteCalendar).toBe(3);
    const lines = logged.filter((line) => line.includes("failed connect's calendar"));
    expect(lines).toHaveLength(1);
    expect(logged.join("\n")).not.toMatch(/fake-refresh|Pat Example/);
    expect(google.revoked()).toEqual([NEW]);
    expect(await queuedOf(who)).toEqual([]);
  });

  it("deletes the calendar when a later try works", async () => {
    const { who, groupId } = await setup();
    const back = await consent(who, groupId);
    const base = refusedAfter(who, groupId);
    let tries = 0;
    const done = await complete(who, back, {
      ...base,
      refresh: async (token) => {
        const session = await base.refresh(token);
        if (isError(session)) return session;
        return {
          ...session,
          deleteCalendar: (id) =>
            ++tries < 3
              ? Promise.resolve(newError({ code: "googleCalendar:failed" }))
              : session.deleteCalendar(id),
        };
      },
    });
    expect(isError(done)).toBe(true);
    expect(tries).toBe(3);
    expect(google.calendars()).toEqual([]);
    expect(logged).toEqual([]);
  });
});

describe("a first connect whose commit's answer is lost", () => {
  const liveOf = async (who: Who, groupId: string) => {
    const rows = await getDb().select().from(connection).where(eq(connection.userId, who.user.id));
    return rows.filter((row) => row.groupId === groupId && !row.disconnectedAt);
  };

  it.each(["done", "underway"] as const)("is connected, as a plain one, when it's %s", async (commit) => {
    const { who, groupId } = await setup();
    const back = await consent(who, groupId);
    const { client, land } = losingCommit("createCalendar", commit);
    const done = await complete(who, back, client);
    await land();
    const [row] = await liveOf(who, groupId);
    expect(google.calendars().map(({ id }) => id)).toEqual([row!.calendarId]);
    expect(google.revoked()).toEqual([]);
    expect(ok(done)).toEqual({ groupId, connectionId: row!.id, calendarName: row!.calendarName });
    expect(googleToken.openGoogleToken(row!.refreshTokenSealed!, row!.id)).toBe(NEW);
    expect(await getDb().select().from(job).where(eq(job.connectionId, row!.id))).toHaveLength(1);
    expect(await statesOf(who)).toEqual([]);
  });

  it("leaves nothing when it didn't commit", async () => {
    const { who, groupId } = await setup();
    const back = await consent(who, groupId);
    const { client } = losingCommit("createCalendar", "never");
    expect(codeOf(await complete(who, back, client))).toBe("db:transaction");
    expect(await liveOf(who, groupId)).toEqual([]);
    expect(google.calendars()).toEqual([]);
    expect(google.revoked()).toEqual([NEW]);
  });

  it("leaves nothing when it committed and the member disconnected since", async () => {
    const { who, groupId } = await setup();
    const back = await consent(who, groupId);
    const { client } = losingCommit("createCalendar", "done", {
      since: () => googleConnectionService.disconnect(who.ctx, groupId).then(ok),
    });
    expect(codeOf(await complete(who, back, client))).toBe("db:transaction");
    expect(await liveOf(who, groupId)).toEqual([]);
    expect(google.calendars()).toEqual([]);
    expect(google.revoked()).toContain(NEW);
  });

  it.each(["done", "underway"] as const)(
    "reports its error and ends nothing when it's %s and can't be reread",
    async (commit) => {
      const { who, groupId } = await setup();
      const back = await consent(who, groupId);
      const { client, land } = losingCommit("createCalendar", commit, { rereadFails: true });
      const done = await complete(who, back, client);
      await land();
      expect(codeOf(done)).toBe("db:transaction");
      const [row] = await liveOf(who, groupId);
      expect(google.calendars().map(({ id }) => id)).toEqual([row!.calendarId]);
      expect(google.revoked()).toEqual([]);
      expect(await works(NEW)).toBe(true);
      // Its state stays taken: it counts as in progress.
      const [state, ...more] = await statesOf(who);
      expect(state!.takenAt).not.toBeNull();
      expect(more).toEqual([]);
    },
  );

  it("that can't be reread and didn't commit leaves its calendar and its grant", async () => {
    const { who, groupId } = await setup();
    const back = await consent(who, groupId);
    const { client } = losingCommit("createCalendar", "never", { rereadFails: true });
    expect(codeOf(await complete(who, back, client))).toBe("db:transaction");
    expect(await liveOf(who, groupId)).toEqual([]);
    expect(google.calendars()).toHaveLength(1);
    expect(google.revoked()).toEqual([]);
  });

  describe("and that can't be reread", () => {
    /** The member's other connection, live on the same account, then this connect ended in doubt. */
    const doubt = async (commit: "done" | "underway" | "never") => {
      const { who, groupId, otherGroupId } = await setup();
      await connect(who, otherGroupId, OLD);
      const back = await consent(who, groupId);
      const { client, land } = losingCommit("createCalendar", commit, { rereadFails: true });
      expect(codeOf(await complete(who, back, client))).toBe("db:transaction");
      return { who, groupId, otherGroupId, back, land };
    };
    /** The cleanup of the member's ended connections, run once the connect in doubt has lapsed. */
    const cleanUpLapsed = async (who: Who) => {
      const now = new Date(Date.now() + (googleCleanupService.CONNECT_IN_PROGRESS_MINUTES + 1) * 60_000);
      return ok(await googleCleanupService.runFor(who.user.id, { now }));
    };

    it("holds the cleanup of another connection until its commit lands, and then shares its grant", async () => {
      const { who, groupId, otherGroupId, land } = await doubt("underway");
      ok(await googleConnectionService.disconnect(who.ctx, otherGroupId));
      const revoked = google.revoked();
      await land();
      expect(revoked).toEqual([]);
      expect(await queuedOf(who)).toHaveLength(1);
      expect(await liveOf(who, groupId)).toHaveLength(1);
      expect(await cleanUpLapsed(who)).toMatchObject({ claimed: 1, finished: 1 });
      expect(google.revoked()).toEqual([]);
      expect(await works(NEW)).toBe(true);
      expect(await queuedOf(who)).toEqual([]);
    });

    it("holds that cleanup only until it lapses, when it never commits", async () => {
      const { who, otherGroupId } = await doubt("never");
      ok(await googleConnectionService.disconnect(who.ctx, otherGroupId));
      expect(google.revoked()).toEqual([]);
      expect(await queuedOf(who)).toHaveLength(1);
      expect(await cleanUpLapsed(who)).toMatchObject({ claimed: 1, finished: 1 });
      expect(google.revoked()).toEqual([OLD]);
      expect(await queuedOf(who)).toEqual([]);
    });

    it("leaves a state that can't be used again, and that a purge drops once it's expired", async () => {
      const { who, back } = await doubt("never");
      const again = await complete(who, { ...back, code: google.grant({ refreshToken: OTHER }) });
      expect(codeOf(again)).toBe("googleConnectionService:badState");
      // The refused try doesn't end the one in doubt.
      const [state] = await statesOf(who);
      expect(state!.takenAt).not.toBeNull();
      const { expiresAt } = state!;
      await googleCleanupService.purgeStates(new Date(new Date(expiresAt).getTime() + 1));
      expect(await statesOf(who)).toEqual([]);
    });

    it("lets a new connect start and finish meanwhile, and keeps its own state taken", async () => {
      const { who, groupId, otherGroupId } = await doubt("never");
      const before = await statesOf(who);
      expect(before).toHaveLength(1);
      vi.mocked(pg.Client.prototype.query).mockRestore();
      const made = await connect(who, groupId, OTHER);
      expect(made).toMatchObject({ disconnectedAt: null, lastError: null });
      expect(await statesOf(who)).toEqual(before);
      ok(await googleConnectionService.disconnect(who.ctx, otherGroupId));
      expect(google.revoked()).toEqual([]);
      expect(await queuedOf(who)).toHaveLength(1);
    });
  });

  it("isn't asked about after a refusal, which can't have committed", async () => {
    const { who, groupId } = await setup();
    const back = await consent(who, groupId);
    // Every reread fails, and the member goes as the calendar is made.
    losingCommit("createCalendar", "done", { rereadFails: true });
    const done = await complete(who, back, refusedAfter(who, groupId));
    expect(codeOf(done)).toBe("googleConnectionService:notMember");
    expect(google.calendars()).toEqual([]);
    expect(google.revoked()).toEqual([NEW]);
  });
});

describe("a reconnect whose commit's answer is lost", () => {
  it.each([
    ["done", null],
    ["done", "revoked"],
    ["underway", null],
    ["underway", "revoked"],
  ] as const)(
    "keeps its calendar and its new token when it's %s (stopped: %s)",
    async (commit, lastError) => {
      const { who, groupId } = await setup();
      const conn = await connect(who, groupId, OLD);
      await getDb().update(connection).set({ lastError }).where(eq(connection.id, conn.id));
      const back = await consent(who, groupId);
      const { client, land } = losingCommit("listWindow", commit);
      const done = await complete(who, back, client);
      await land();
      const row = await rowOf(conn.id);
      expect(google.revoked()).toEqual([]);
      expect(await works(NEW)).toBe(true);
      expect(google.calendars().map(({ id }) => id)).toEqual([conn.calendarId]);
      expect(row).toMatchObject({ disconnectedAt: null, lastError: null });
      expect(googleToken.openGoogleToken(row.refreshTokenSealed!, conn.id)).toBe(NEW);
      expect(ok(done).connectionId).toBe(conn.id);
    },
  );
});

describe("a reconnect", () => {
  it("with the same account changes the token alone", async () => {
    const { who, groupId } = await setup();
    const conn = await connect(who, groupId, OLD);
    const again = await connect(who, groupId, NEW);
    expect(again).toMatchObject({ id: conn.id, calendarId: conn.calendarId });
    expect(googleToken.openGoogleToken(again.refreshTokenSealed!, conn.id)).toBe(NEW);
    expect(google.calls.createCalendar).toBe(1);
    expect(google.revoked()).toEqual([]);
  });

  it("with another account is refused, and only the new token ends", async () => {
    const { who, groupId } = await setup();
    const conn = await connect(who, groupId, OLD);
    const done = await complete(who, await consent(who, groupId, NEW, "pat-work"));
    expect(codeOf(done)).toBe("googleConnectionService:otherAccount");
    expect(await rowOf(conn.id)).toEqual(conn);
    expect(google.calendars().map(({ id }) => id)).toEqual([conn.calendarId]);
    expect(google.revoked()).toEqual([NEW]);
    expect(await works(OLD)).toBe(true);
  });

  it("with another account that a live connection uses is refused, and revokes nothing", async () => {
    const { who, groupId, otherGroupId } = await setup();
    const conn = await connect(who, groupId, OLD);
    await connect(who, otherGroupId, OTHER, "pat-work");
    const done = await complete(who, await consent(who, groupId, NEW, "pat-work"));
    expect(codeOf(done)).toBe("googleConnectionService:otherAccount");
    expect(await rowOf(conn.id)).toEqual(conn);
    expect(google.revoked()).toEqual([]);
    expect(await works(OTHER)).toBe(true);
  });

  it("after the calendar was deleted in Google is refused, and the connection stays as it was", async () => {
    const { who, groupId } = await setup();
    const conn = await connect(who, groupId, OLD);
    ok(await ok(await google.refresh(OLD)).deleteCalendar(conn.calendarId));
    const done = await complete(who, await consent(who, groupId));
    expect(codeOf(done)).toBe("googleConnectionService:otherAccount");
    expect(await rowOf(conn.id)).toEqual(conn);
    expect(google.calendars()).toEqual([]);
    expect(google.revoked()).toEqual([NEW]);
  });

  it("goes on when the calendar can't be asked about", async () => {
    const { who, groupId } = await setup();
    const conn = await connect(who, groupId, OLD);
    google.failCalls(true, "listWindow");
    const done = ok(await complete(who, await consent(who, groupId)));
    expect(done.connectionId).toBe(conn.id);
    expect(google.revoked()).toEqual([]);
  });
});

describe("a failed connect's revoke", () => {
  /** A member gone (`notMember`, revoked in doubt), or a token that couldn't be sealed. */
  const failures = ["its member is gone", "it can't be kept"] as const;
  const fail = async (how: (typeof failures)[number], who: Who, groupId: string) => {
    const back = await consent(who, groupId);
    if (how === "its member is gone") return complete(who, back, refusedAfter(who, groupId));
    // Only the connect's own token: the rest still seals.
    vi.spyOn(googleToken, "sealGoogleToken").mockReturnValue(null);
    return complete(who, back);
  };

  it.each(failures)(
    "waits while a cleanup of the member's has a calendar to delete, when %s",
    async (how) => {
      const { who, groupId } = await setup();
      const token = ok(
        await google.exchangeCode({
          code: google.grant({ refreshToken: OLD, account: "pat" }),
          codeVerifier: "v",
        }),
      ).refreshToken!;
      const { id } = ok(
        await ok(await google.refresh(token)).createCalendar({ summary: "Caretook: Sam", timeZone: "UTC" }),
      );
      const row = await queue(who, token, id);
      google.failCalls(true, "deleteCalendar");
      expect(isError(await fail(how, who, groupId))).toBe(true);
      expect(google.revoked()).toEqual([]);
      expect(await works(OLD)).toBe(true);
      // Nothing of the connect's was stored.
      expect((await queuedOf(who)).map((left) => left.id)).toEqual([row]);
    },
  );

  it.each(failures)(
    "goes ahead once the cleanup it starts has deleted that calendar, when %s",
    async (how) => {
      const { who, groupId } = await setup();
      ok(
        await google.exchangeCode({
          code: google.grant({ refreshToken: OLD, account: "pat" }),
          codeVerifier: "v",
        }),
      );
      const { id } = ok(
        await ok(await google.refresh(OLD)).createCalendar({ summary: "Caretook: Sam", timeZone: "UTC" }),
      );
      await queue(who, OLD, id);
      expect(isError(await fail(how, who, groupId))).toBe(true);
      expect(google.calendars()).toEqual([]);
      expect(google.revoked()).toEqual([NEW]);
      expect((await queuedOf(who)).map((left) => left.calendarId)).toEqual([null]);
    },
  );

  it.each(failures)("is skipped while another connect of theirs is in progress, when %s", async (how) => {
    const { who, groupId, otherGroupId } = await setup();
    await otherConnect(who, otherGroupId, 1);
    expect(isError(await fail(how, who, groupId))).toBe(true);
    expect(google.calendars()).toEqual([]);
    expect(google.revoked()).toEqual([]);
    expect(await queuedOf(who)).toEqual([]);
  });

  it("isn't held back by another member's connect or cleanup", async () => {
    const { who, groupId } = await setup();
    const someone = await setup();
    await otherConnect(someone.who, someone.groupId);
    await queue(someone.who, OTHER, "cal-of-someone");
    await complete(who, await consent(who, groupId), refusedAfter(who, groupId));
    expect(google.revoked()).toEqual([NEW]);
  });

  it("sees a connect that began while the grant was asked about", async () => {
    const { who, groupId, otherGroupId } = await setup();
    await connect(who, otherGroupId, OTHER, "pat-work");
    const back = await consent(who, groupId);
    const leaving = refusedAfter(who, groupId);
    const asking = actingIn("listWindow", () => otherConnect(who, otherGroupId));
    await complete(who, back, {
      ...leaving,
      refresh: async (token) => {
        const [session, probe] = [await leaving.refresh(token), await asking.refresh(token)];
        return isError(session) || isError(probe) ? session : { ...session, listWindow: probe.listWindow };
      },
    });
    expect(google.revoked()).toEqual([]);
  });
});

describe("a disconnect during a connect", () => {
  it("leaves the revoke until the connect ended, and a connect that became live keeps its grant", async () => {
    const { who, groupId, otherGroupId } = await setup();
    await connect(who, otherGroupId, OLD);
    const client = actingIn("createCalendar", async () => {
      ok(await googleConnectionService.disconnect(who.ctx, otherGroupId));
      expect(google.revoked()).toEqual([]);
      expect(await queuedOf(who)).toHaveLength(1);
    });
    const done = ok(await complete(who, await consent(who, groupId), client));
    expect(await queuedOf(who)).toHaveLength(1);
    ok(await googleCleanupService.runFor(who.user.id));
    expect(google.revoked()).toEqual([]);
    expect(await works(NEW)).toBe(true);
    expect(await rowOf(done.connectionId)).toMatchObject({ disconnectedAt: null, lastError: null });
    expect(await queuedOf(who)).toEqual([]);
  });

  it("revokes once the connect ended, when that is of another account", async () => {
    const { who, groupId, otherGroupId } = await setup();
    await connect(who, otherGroupId, OLD);
    const back = await consent(who, groupId, NEW, "pat-work");
    const client = actingIn("createCalendar", async () => {
      ok(await googleConnectionService.disconnect(who.ctx, otherGroupId));
      expect(google.revoked()).toEqual([]);
    });
    ok(await complete(who, back, client));
    ok(await googleCleanupService.runFor(who.user.id));
    expect(google.revoked()).toEqual([OLD]);
    expect(await works(NEW)).toBe(true);
  });
});
