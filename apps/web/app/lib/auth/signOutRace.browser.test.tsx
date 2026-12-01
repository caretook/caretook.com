import { PowerSyncDatabase } from "@powersync/web";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { sessionChanged } from "./sessionEpoch";
import { expireKeptCopy } from "./keptCopy";
import { endSession, requireSession } from "./session";
import { clientAction } from "../../routes/sign-out";
import { clear, closeHandle, open, setTestDatabaseFile } from "../sync/client";
import { closeSync, getSync, openSync } from "../sync/index";
import { TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../test/fixtures";

// A sign-out whose wipe has begun when another tab opens the next person's
// copy, on the device's one database file (a real one, never connected): the
// first person's rows go, and the second one's note, not uploaded yet, stays.

const NEXT = { id: "6a1f0c2e-7b3d-4e5f-8a9b-0c1d2e3f4a5b", name: "Fictional Relative" };

const writeNote = (title: string) =>
  getSync().powersync.execute(
    `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, title)
     VALUES (uuid(), ?, ?, 'note', '2027-06-09T12:00:00.000000Z', ?)`,
    [TEST_GROUP.id, TEST_RECIPIENT.id, title],
  );

/** A tab waits for its turn. */
const waits = async () => {
  const { pending = [] } = await navigator.locks.query();
  return pending.some(({ name }) => name === "caretook:device");
};

beforeEach(() => {
  localStorage.clear();
  setTestDatabaseFile({
    dbFilename: `test-sign-out-race-${crypto.randomUUID()}.sqlite`,
    enableMultiTabs: false,
    useWebWorker: false,
  });
});

afterEach(async () => {
  await closeSync().catch(() => undefined);
  setTestDatabaseFile(null);
  localStorage.clear();
  vi.restoreAllMocks();
});

test("the next person's copy, opened while the wipe is under way, keeps their unsent note", async () => {
  await openSync(TEST_USER.id);
  localStorage.setItem("caretook:session-user", JSON.stringify(TEST_USER));
  await writeNote("Fictional walk");
  const first = getSync().powersync;

  // The cookie is the next person's: it refuses a sign-out naming the first.
  const answer = {
    user: { ...NEXT, email: "relative@example.com", emailVerified: true },
    session: { id: "s2" },
  };
  const fetch = window.fetch.bind(window);
  vi.spyOn(window, "fetch").mockImplementation((input, init) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input, location.href);
    if (pathname === "/api/auth/get-session") return Promise.resolve(Response.json(answer));
    if (pathname === "/api/auth/sign-out") return Promise.resolve(new Response("{}", { status: 401 }));
    return fetch(input, init);
  });

  // The second tab's check, as the clear begins: it opens, or it waits its turn.
  let opened: Promise<unknown> = Promise.resolve();
  const clear = first.disconnectAndClear.bind(first);
  first.disconnectAndClear = async (...args) => {
    sessionChanged();
    let wrote = false;
    opened = requireSession(new Request(new URL("/app", location.href))).then(async () => {
      await writeNote("Fictional lunch");
      wrote = true;
    });
    await expect.poll(async () => wrote || (await waits())).toBe(true);
    return clear(...args);
  };

  const post = new Request(new URL("/sign-out", location.href), { method: "POST", body: new FormData() });
  await clientAction({ request: post } as Parameters<typeof clientAction>[0]).catch(() => undefined);
  await opened;
  expect(localStorage.getItem("caretook:sync-owner")).toBe(NEXT.id);
  // Their next page load keeps what it holds.
  await closeHandle(getSync());
  const again = await open(NEXT.id);
  expect(await again.powersync.getAll("SELECT title FROM timeline_entry")).toEqual([
    { title: "Fictional lunch" },
  ]);
  expect(await again.powersync.getAll("SELECT count(*) AS n FROM ps_crud")).toEqual([{ n: 1 }]);
  await closeHandle(again);
});

/** `NEXT`'s sign-in on the second tab as a wipe's clear begins: it opens, or it waits its turn. */
const signInDuringClear = () => {
  const answer = {
    user: { ...NEXT, email: "relative@example.com", emailVerified: true },
    session: { id: "s2" },
  };
  const fetch = window.fetch.bind(window);
  vi.spyOn(window, "fetch").mockImplementation((input, init) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input, location.href);
    return pathname === "/api/auth/get-session" ? Promise.resolve(Response.json(answer)) : fetch(input, init);
  });
  const held = { signedIn: Promise.resolve() };
  const database = PowerSyncDatabase.prototype as PowerSyncDatabase;
  const spy = vi.spyOn(database, "disconnectAndClear");
  spy.mockImplementationOnce(async function (this: typeof database) {
    sessionChanged();
    let wrote = false;
    held.signedIn = requireSession(new Request(new URL("/app", location.href))).then(async () => {
      localStorage.setItem(`caretook:settings-pending:${NEXT.id}`, "fictional");
      await writeNote("Fictional lunch");
      wrote = true;
    });
    await expect.poll(async () => wrote || (await waits())).toBe(true);
    return this.disconnectAndClear();
  });
  return held;
};

const expectNextKept = async () => {
  expect(localStorage.getItem("caretook:sync-owner")).toBe(NEXT.id);
  expect(localStorage.getItem("caretook:session-user")).toContain(NEXT.id);
  expect(localStorage.getItem(`caretook:settings-pending:${NEXT.id}`)).toBe("fictional");
  await closeHandle(getSync());
  const again = await open(NEXT.id);
  expect(await again.powersync.getAll("SELECT title FROM timeline_entry")).toEqual([
    { title: "Fictional lunch" },
  ]);
  expect(await again.powersync.getAll("SELECT count(*) AS n FROM ps_crud")).toEqual([{ n: 1 }]);
  await closeHandle(again);
};

test("as an ended session's copy is wiped, the next person's keeps their unsent note and settings", async () => {
  await openSync(TEST_USER.id);
  localStorage.setItem("caretook:session-user", JSON.stringify(TEST_USER));
  const next = signInDuringClear();
  expect(await endSession()).toBe("wipe");
  await next.signedIn;
  await expectNextKept();
});

test("as a kept copy past its limit is wiped, the next person's keeps their unsent note and settings", async () => {
  await openSync(TEST_USER.id);
  localStorage.setItem("caretook:session-user", JSON.stringify(TEST_USER));
  await writeNote("Fictional walk");
  expect(await endSession()).toBe("keep");
  localStorage.setItem("caretook:sync-kept", "1");
  const next = signInDuringClear();
  expect(await expireKeptCopy()).toBe(true);
  await next.signedIn;
  await expectNextKept();
});

// The same without the device's turn: the wipe is held before it clears, and the
// next person's open doesn't wait for it.

/** No turn comes: each wait for one is refused, and goes on without it. */
const refuseTurns = () => {
  const request = navigator.locks.request.bind(navigator.locks) as (...args: unknown[]) => Promise<unknown>;
  vi.spyOn(navigator.locks, "request").mockImplementation(((name: string, ...rest: unknown[]) =>
    name === "caretook:device"
      ? Promise.reject(new DOMException("Refused", "InvalidStateError"))
      : request(name, ...rest)) as typeof navigator.locks.request);
};

/** Runs `during` as `first`'s wipe drops the last search table, the step before it clears. */
const holdBeforeClear = (first: PowerSyncDatabase, during: () => Promise<unknown>) => {
  const held = { times: 0 };
  const execute = first.execute.bind(first);
  first.execute = async (sql, ...rest) => {
    if (sql === "DROP TABLE IF EXISTS search_dirty" && held.times++ === 0) await during();
    return execute(sql, ...rest);
  };
  return held;
};

const insertNote = (powersync: Awaited<ReturnType<typeof open>>["powersync"], title: string) =>
  powersync.execute(
    `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, title)
     VALUES (uuid(), ?, ?, 'note', '2027-06-09T12:00:00.000000Z', ?)`,
    [TEST_GROUP.id, TEST_RECIPIENT.id, title],
  );

/** The next person's sign-in and copy on another tab, with a note not uploaded and a kept mark. */
const nextTab = () => {
  const tab = {
    open: async () => {
      localStorage.setItem("caretook:session-id", "s2");
      localStorage.setItem("caretook:session-user", JSON.stringify(NEXT));
      const db = await open(NEXT.id);
      await insertNote(db.powersync, "Fictional lunch");
      localStorage.setItem("caretook:sync-kept", "1000");
      localStorage.setItem(`caretook:settings-pending:${NEXT.id}`, "fictional");
      tab.close = () => closeHandle(db);
    },
    close: () => Promise.resolve(),
  };
  return tab;
};

test.for(["clear", "a sign-out", "an ended session", "a kept copy's limit"] as const)(
  "without the turn, %s leaves the copy another person opened meanwhile",
  async (path) => {
    localStorage.setItem("caretook:session-user", JSON.stringify(TEST_USER));
    const next = nextTab();
    let held = { times: 0 };
    if (path === "clear") {
      const first = await open(TEST_USER.id);
      held = holdBeforeClear(first.powersync as PowerSyncDatabase, next.open);
      await clear(first, [TEST_USER.id]);
    } else {
      refuseTurns();
      await openSync(TEST_USER.id);
      localStorage.setItem("caretook:session-id", "s1");
      held = holdBeforeClear(getSync().powersync as PowerSyncDatabase, next.open);
      if (path === "an ended session") expect(await endSession()).toBe("wipe");
      else if (path === "a kept copy's limit") {
        localStorage.setItem("caretook:sync-kept", "1");
        expect(await expireKeptCopy()).toBe(false);
      } else {
        const fetch = window.fetch.bind(window);
        vi.spyOn(window, "fetch").mockImplementation((input, init) => {
          const { pathname } = new URL(input instanceof Request ? input.url : input, location.href);
          return pathname.startsWith("/api/auth/")
            ? Promise.resolve(new Response("{}", { status: 401 }))
            : fetch(input, init);
        });
        const request = new Request(new URL("/sign-out", location.href), {
          method: "POST",
          body: new FormData(),
        });
        await clientAction({ request } as Parameters<typeof clientAction>[0]).catch(() => undefined);
      }
    }
    expect(held.times).toBe(1);
    expect(localStorage.getItem("caretook:sync-kept")).toBe("1000");
    await next.close();
    expect(localStorage.getItem("caretook:sync-owner")).toBe(NEXT.id);
    expect(localStorage.getItem("caretook:session-user")).toContain(NEXT.id);
    expect(localStorage.getItem(`caretook:settings-pending:${NEXT.id}`)).toBe("fictional");
    const again = await open(NEXT.id);
    expect(await again.powersync.getAll("SELECT title FROM timeline_entry")).toEqual([
      { title: "Fictional lunch" },
    ]);
    expect(await again.powersync.getAll("SELECT count(*) AS n FROM ps_crud")).toEqual([{ n: 1 }]);
    await closeHandle(again);
  },
);
