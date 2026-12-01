import { DrizzleAppSchema } from "@powersync/drizzle-driver";
import { PowerSyncDatabase } from "@powersync/web";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { sessionEpoch } from "../auth/sessionEpoch";
import { holdPage, pageLoad } from "../auth/session";
import { holdCopy, OthersCopyError, releaseCopy, startWipe, takeOverSync } from "./copyHold";
import { isTaken } from "./ownCopy";
import { powerSyncSchema } from "./schema";

// A stale tab and the device's file, on real PowerSync with its shared
// workers: each handle here is to them a tab of its own. The sync service is
// this page's origin, which answers 404, so a connected tab asks again and
// again; nothing syncs.

const FIRST = "u1";
const SECOND = "u2";
const OWNER_KEY = "caretook:sync-owner";
const schema = new DrizzleAppSchema(powerSyncSchema);

type Tab = { db: PowerSyncDatabase; asked: () => number; connect: () => Promise<void> };
/** PowerSync's connection of this tab, as its worker sees it. */
type Connection = { clientProvider: { fetchCredentials: () => Promise<{ token: string } | null> } };
const connectionOf = ({ db }: Tab) =>
  (db as unknown as { syncStreamImplementation: Connection | null }).syncStreamImplementation;

let dbFilename: string;
let tabs: Tab[];

const openTab = async (token: string | null): Promise<Tab> => {
  const db = new PowerSyncDatabase({ schema, database: { dbFilename } });
  await db.init();
  let asked = 0;
  const connector = {
    fetchCredentials: () => {
      asked++;
      return Promise.resolve(token === null ? null : { endpoint: location.origin, token });
    },
    uploadData: () => Promise.reject(new Error("Not in this test")),
  };
  const tab = {
    db,
    asked: () => asked,
    connect: () => db.connect(connector, { retryDelayMs: 50 }),
  };
  tabs.push(tab);
  return tab;
};

/** A tab that holds the file for `userId`. With no token its sync asks again and again. */
const hold = async (userId: string, token: string | null) => {
  const tab = await openTab(token);
  holdCopy(tab.db, userId, tab.connect);
  await expect.poll(tab.asked).toBeGreaterThan(0);
  return tab;
};

/** As another tab's change of the owner, which this one hears of. */
const setOwner = (owner: string | null) => {
  if (owner === null) localStorage.removeItem(OWNER_KEY);
  else localStorage.setItem(OWNER_KEY, owner);
  window.dispatchEvent(new StorageEvent("storage", { key: OWNER_KEY, newValue: owner }));
};

const asksAgain = async (tab: Tab) => {
  const before = tab.asked();
  await expect.poll(tab.asked).toBeGreaterThan(before + 1);
};

const write = ({ db }: Tab) =>
  db.execute("INSERT INTO todo (id, title) VALUES (uuid(), 'Fictional')").then(() => undefined);
const titles = ({ db }: Tab) => db.getAll("SELECT title FROM todo");

beforeEach(() => {
  for (const method of ["info", "log", "warn", "error"] as const)
    vi.spyOn(console, method).mockImplementation(() => undefined);
  dbFilename = `test-copy-hold-${crypto.randomUUID()}.sqlite`;
  tabs = [];
  localStorage.setItem(OWNER_KEY, FIRST);
});

afterEach(async () => {
  for (const { db } of tabs) {
    releaseCopy(db);
    await db.disconnect();
    await db.close();
  }
  localStorage.removeItem(OWNER_KEY);
  vi.restoreAllMocks();
});

describe("a tab whose file becomes someone else's", () => {
  test("PowerSync alone answers with its cached token, asking nobody", async () => {
    const tab = await openTab("first-token");
    void tab.connect();
    await expect.poll(tab.asked).toBe(1);
    const credentials = await connectionOf(tab)?.clientProvider.fetchCredentials();
    expect(credentials?.token).toBe("first-token");
    expect(tab.asked()).toBe(1);
  });

  test("leaves the worker, cached token and all, and the new owner's sync goes on", async () => {
    const first = await hold(FIRST, "first-token");
    localStorage.setItem(OWNER_KEY, SECOND);
    const second = await hold(SECOND, null);
    const epoch = sessionEpoch();
    setOwner(SECOND);
    await expect.poll(() => connectionOf(first)).toBeNull();
    expect(sessionEpoch()).toBeGreaterThan(epoch);
    await asksAgain(second);
    // Closing the stale tab leaves the new owner's sync running too.
    await first.db.disconnect();
    await first.db.close();
    await asksAgain(second);
    expect(first.asked()).toBe(1);
  });

  test("does as much while the file is being wiped for them", async () => {
    const first = await hold(FIRST, "first-token");
    setOwner(`leaving:${FIRST}`);
    await expect.poll(() => connectionOf(first)).toBeNull();
    await expect(write(first)).rejects.toBeInstanceOf(OthersCopyError);
  });

  test("isn't connected when the file was someone else's before it could be", async () => {
    localStorage.setItem(OWNER_KEY, SECOND);
    const tab = await openTab("first-token");
    holdCopy(tab.db, FIRST, tab.connect);
    expect(connectionOf(tab)).toBeNull();
    expect(tab.asked()).toBe(0);
  });

  test("writes nothing more there, one by one or in a transaction, while the owner does", async () => {
    const first = await hold(FIRST, null);
    const second = await openTab(null);
    // Refused by the owner itself, before this tab has heard.
    localStorage.setItem(OWNER_KEY, SECOND);
    await expect(write(first)).rejects.toBeInstanceOf(OthersCopyError);
    await expect(
      first.db.writeTransaction((tx) => tx.execute("INSERT INTO todo (id, title) VALUES (uuid(), 'x')")),
    ).rejects.toBeInstanceOf(OthersCopyError);
    await write(second);
    expect(await titles(second)).toEqual([{ title: "Fictional" }]);
  });

  test("let go, it clears the file like any other", async () => {
    const first = await hold(FIRST, null);
    const second = await openTab(null);
    setOwner(SECOND);
    await write(second);
    releaseCopy(first.db);
    await write(first);
    await first.db.disconnectAndClear();
    expect(await titles(second)).toEqual([]);
  });
});

describe("the same person", () => {
  test("is asked for a token again, and writes, once the file is theirs again", async () => {
    const tab = await hold(FIRST, "first-token");
    setOwner(SECOND);
    await expect.poll(() => connectionOf(tab)).toBeNull();
    // The second person signed out: nobody's, and nobody syncs.
    setOwner(null);
    expect(connectionOf(tab)).toBeNull();
    setOwner(FIRST);
    await expect.poll(tab.asked).toBe(2);
    expect(connectionOf(tab)).not.toBeNull();
    await write(tab);
    expect(await titles(tab)).toHaveLength(1);
  });

  test("is asked again though it left before its first connection was under way", async () => {
    const tab = await openTab("first-token");
    let asked = 0;
    const connector = {
      // Never answered: the first connection is still connecting as the tab leaves.
      fetchCredentials: () => (asked++, new Promise<null>(() => undefined)),
      uploadData: () => Promise.reject(new Error("Not in this test")),
    };
    holdCopy(tab.db, FIRST, () => tab.db.connect(connector, { retryDelayMs: 50 }));
    await expect.poll(() => asked).toBe(1);
    setOwner(SECOND);
    await expect.poll(() => connectionOf(tab)).toBeNull();
    setOwner(FIRST);
    await expect.poll(() => asked).toBe(2);
    expect(connectionOf(tab)).not.toBeNull();
  });

  test("a second tab, a reload and a sign-out elsewhere disturb nothing", async () => {
    const tab = await hold(FIRST, null);
    const connection = connectionOf(tab);
    const again = await hold(FIRST, null);
    setOwner(FIRST);
    expect(connectionOf(tab)).toBe(connection);
    for (const t of [tab, again]) await write(t);
    expect(await titles(tab)).toHaveLength(2);
    // An unknown owner isn't someone else.
    setOwner(null);
    expect(connectionOf(tab)).toBe(connection);
    await write(tab);
    // Their own disconnect is PowerSync's.
    const before = tab.asked() + again.asked();
    await asksAgain(again);
    await again.db.disconnect();
    expect(connectionOf(again)).toBeNull();
    expect(tab.asked() + again.asked()).toBeGreaterThan(before);
  });
});

describe("taking the running sync over, before a wipe", () => {
  test("a fresh handle's own disconnect leaves another tab's running", async () => {
    const first = await hold(FIRST, null);
    const fresh = await openTab(null);
    await fresh.db.disconnectAndClear();
    await asksAgain(first);
  });

  test("with it, nothing runs on", async () => {
    const first = await hold(FIRST, null);
    const fresh = await openTab(null);
    await takeOverSync(fresh.db);
    await fresh.db.disconnectAndClear();
    const before = first.asked();
    // Nothing to wait on: several retry delays in which it would have asked.
    // eslint-disable-next-line caretook/no-fixed-sleep -- proves nothing happens
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(first.asked()).toBe(before);
    // The next owner's connection starts as ever.
    await fresh.connect();
    await asksAgain(fresh);
  });

  test("with nothing running it's quiet and quick: a device's first sign-in is one", async () => {
    const fresh = await openTab(null);
    const from = performance.now();
    await takeOverSync(fresh.db);
    expect(performance.now() - from).toBeLessThan(1_000);
    await fresh.db.disconnectAndClear();
    expect(console.error).not.toHaveBeenCalled();
    const warned = vi.mocked(console.warn).mock.calls.map(([text]) => String(text));
    expect(warned.filter((text) => !text.includes("Sync aborted"))).toEqual([]);
  });
});

describe("a wipe under way", () => {
  const startWipeOf = (tab: Tab) => {
    localStorage.setItem(OWNER_KEY, `leaving:${FIRST}`);
    startWipe(tab.db, () => isTaken([FIRST]));
  };

  test.for([SECOND, FIRST])("that only closes its handle leaves the sync of %s running", async (next) => {
    const wiping = await hold(FIRST, null);
    startWipeOf(wiping);
    localStorage.setItem(OWNER_KEY, next);
    const other = await hold(next, null);
    await wiping.db.disconnect();
    await wiping.db.close();
    await asksAgain(other);
  });

  test("writes until the file is someone else's, then nothing more", async () => {
    const wiping = await hold(FIRST, null);
    startWipeOf(wiping);
    await write(wiping);
    localStorage.setItem(OWNER_KEY, SECOND);
    await expect(write(wiping)).rejects.toBeInstanceOf(OthersCopyError);
  });

  test("once let go, stops every tab's sync as it clears", async () => {
    const wiping = await hold(FIRST, null);
    startWipeOf(wiping);
    releaseCopy(wiping.db);
    await wiping.db.disconnectAndClear();
    const before = wiping.asked();
    // Nothing to wait on: several retry delays in which it would have asked.
    // eslint-disable-next-line caretook/no-fixed-sleep -- proves nothing happens
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(wiping.asked()).toBe(before);
  });

  test("doesn't leave the page for the next person: what wipes does that", async () => {
    const replace = vi.spyOn(pageLoad, "replace").mockImplementation(() => undefined);
    const wiping = await hold(FIRST, null);
    const release = holdPage(FIRST);
    startWipeOf(wiping);
    setOwner(SECOND);
    expect(document.body.hidden).toBe(false);
    expect(replace).not.toHaveBeenCalled();
    release();
  });
});
