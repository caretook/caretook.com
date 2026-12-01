import { PowerSyncDatabase } from "@powersync/web";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { sessionChanged } from "./sessionEpoch";
import { expireKeptCopy } from "./keptCopy";
import { endSession, requireSession } from "./session";
import { clientAction } from "../../routes/sign-out";
import { closeHandle, open, setTestDatabaseFile } from "../sync/client";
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
