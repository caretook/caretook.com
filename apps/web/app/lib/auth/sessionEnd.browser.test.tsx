import type { SyncDb } from "~/lib/sync";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { KEPT_COPY_LIMIT_MS } from "./localCopyRules";
import { expireKeptCopy } from "./keptCopy";
import {
  endSession,
  holdPage,
  leaveFor,
  onSessionUser,
  pageLoad,
  pageSessionUser,
  updateSessionUser,
  wipeDevice,
} from "./session";
import { closeHandle, countWaiting, open, setTestDatabaseFile } from "../sync/client";
import { getSync, installTestDatabase } from "../sync/index";
import { TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../test/fixtures";

// A session the server ended (B-290), on a real local
// database (a file of its own, never connected) through the device client's
// `open` and the session's `endSession`: with a change waiting, the copy is
// kept closed for its owner and everything else cached about them is
// forgotten; their next open keeps the queue, anyone else's clears it, and a
// copy kept past its limit is cleared without anyone signing in. With nothing
// waiting the device is wiped, except the person's own unsent settings, avatar
// and calendar changes and problem reports: those wait for them, with a mark of when they were kept.

const OTHER_USER = "6a1f0c2e-7b3d-4e5f-8a9b-0c1d2e3f4a5b";
const ENTRY = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c1d01";

const open_: SyncDb[] = [];
const openFor = async (userId: string) => {
  const db = await open(userId);
  open_.push(db);
  await installTestDatabase(db);
  return db;
};

const queueLength = (db: SyncDb) =>
  db.powersync.get<{ n: number }>("SELECT count(*) AS n FROM ps_crud").then((r) => Number(r.n));

/** What the signed-in user leaves in localStorage (fictional values). */
const leaveUserKeys = () => {
  localStorage.setItem("caretook:session-user", JSON.stringify({ id: TEST_USER.id, email: TEST_USER.email }));
  localStorage.setItem(`caretook:session-confirmed:${TEST_USER.id}`, String(Date.now()));
  localStorage.setItem(`caretook:settings:${TEST_USER.id}`, JSON.stringify({ units: {} }));
  localStorage.setItem(`caretook:settings-pending:${TEST_USER.id}`, JSON.stringify({ easyMode: "easy" }));
  localStorage.setItem(`caretook:lastGroup:${TEST_USER.id}`, TEST_GROUP.id);
  localStorage.setItem(`caretook:recentSearches:${TEST_USER.id}`, JSON.stringify(["walk"]));
};

const caretookKeys = () =>
  Object.keys(localStorage)
    .filter((k) => k.startsWith("caretook:"))
    .sort();

/** A note written on this device, not uploaded yet. */
const writeNote = (db: SyncDb) =>
  db.powersync.execute(
    `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, title)
     VALUES (?, ?, ?, 'note', '2027-06-09T12:00:00.000000Z', 'Fictional walk')`,
    [ENTRY, TEST_GROUP.id, TEST_RECIPIENT.id],
  );

beforeEach(() => {
  localStorage.clear();
  setTestDatabaseFile({
    dbFilename: `test-session-end-${crypto.randomUUID()}.sqlite`,
    enableMultiTabs: false,
    useWebWorker: false,
  });
});

afterEach(async () => {
  await installTestDatabase(null);
  for (const db of open_.splice(0)) await db.powersync.close().catch(() => undefined);
  setTestDatabaseFile(null);
  localStorage.clear();
});

describe("a session the server ended", () => {
  test("with a change waiting: kept for its owner, nothing else cached about them; someone else opening a kept copy clears it first", async () => {
    const db = await openFor(TEST_USER.id);
    await writeNote(db);
    leaveUserKeys();
    expect(await endSession()).toBe("keep");
    // Closed: no screen can read it.
    expect(() => getSync()).toThrow();
    expect(caretookKeys()).toEqual([
      `caretook:settings-pending:${TEST_USER.id}`,
      "caretook:sync-kept",
      "caretook:sync-owner",
    ]);
    // The file still holds the change.
    expect(await countWaiting(null)).toBe(1);

    // The owner's next sign-in opens it with the queue, no longer kept.
    const again = await openFor(TEST_USER.id);
    expect(await queueLength(again)).toBe(1);
    expect(localStorage.getItem("caretook:sync-kept")).toBeNull();

    // Kept again, someone else opening it clears it first.
    expect(await endSession()).toBe("keep");
    const other = await openFor(OTHER_USER);
    expect(await queueLength(other)).toBe(0);
    expect(await other.powersync.getAll("SELECT id FROM timeline_entry")).toEqual([]);
    expect(caretookKeys()).toEqual(["caretook:sync-owner"]);
  });

  test("with nothing waiting and no unsent settings change: wiped", async () => {
    await openFor(TEST_USER.id);
    leaveUserKeys();
    localStorage.removeItem(`caretook:settings-pending:${TEST_USER.id}`);
    expect(await endSession()).toBe("wipe");
    expect(caretookKeys()).toEqual([]);
  });
});

describe("a tab with no database open", () => {
  const KEPT = "caretook:sync-kept";
  const OWNER = "caretook:sync-owner";
  /** The file is `userId`'s, with a change waiting; this tab has nothing open and TEST_USER cached. */
  const fileOf = async (userId: string) => {
    const db = await open(userId);
    await writeNote(db);
    await closeHandle(db);
    leaveUserKeys();
  };

  test("its session ended: another person's copy isn't marked kept, and outlasts the limit", async () => {
    await fileOf(OTHER_USER);
    expect(await endSession()).toBe("keep");
    expect(localStorage.getItem(KEPT)).toBeNull();
    expect(await expireKeptCopy(Date.now() + KEPT_COPY_LIMIT_MS + 60_000)).toBe(false);
    expect(localStorage.getItem(OWNER)).toBe(OTHER_USER);
    expect(await countWaiting(null)).toBe(1);
  });

  test.for(["theirs", "unknown"])("its session ended: a copy that's %s is marked", async (whose) => {
    await fileOf(TEST_USER.id);
    if (whose === "unknown") localStorage.removeItem(OWNER);
    expect(await endSession()).toBe("keep");
    expect(localStorage.getItem(KEPT)).not.toBeNull();
    expect(await countWaiting(null)).toBe(1);
  });
});

describe("a page left for another person", () => {
  const KEPT = "caretook:sync-kept";
  const realReplace = pageLoad.replace;
  afterEach(() => {
    pageLoad.replace = realReplace;
    document.body.hidden = false;
  });
  /** TEST_USER's page, left for the next person: what the device's storage holds before and after. */
  const left = async (opened: boolean, owner: string | null) => {
    const db = await open(TEST_USER.id);
    open_.push(db);
    await writeNote(db);
    if (opened) await installTestDatabase(db);
    else await closeHandle(db);
    leaveUserKeys();
    if (owner === null) localStorage.removeItem("caretook:sync-owner");
    else localStorage.setItem("caretook:sync-owner", owner);
    const before = caretookKeys();
    const title = document.title;
    const loaded = new Promise<string>((resolve) => (pageLoad.replace = resolve));
    const release = holdPage(TEST_USER.id);
    expect(leaveFor(OTHER_USER)).toBe(true);
    expect(await loaded).toBe("/app");
    release();
    document.title = title;
    await vi.waitFor(() => expect(() => getSync()).toThrow());
    expect(await countWaiting(null)).toBe(1);
    return { added: caretookKeys().filter((key) => !before.includes(key)), before };
  };

  test.for([
    ["its database", OTHER_USER, []],
    ["its database", TEST_USER.id, [KEPT]],
    ["none", OTHER_USER, []],
    ["none", `leaving:${TEST_USER.id}`, [KEPT]],
    ["none", null, [KEPT]],
  ] as const)("with %s open and the owner %s, adds only %s", async ([opened, owner, adds]) => {
    const { added, before } = await left(opened !== "none", owner);
    expect(added).toEqual(adds);
    expect(caretookKeys()).toEqual([...before, ...adds].sort());
  });
});

describe("an unsent settings change when the server ended the session with nothing waiting", () => {
  const MARK = "caretook:pending-kept";
  const keysOf = (userId: string) => [
    `caretook:avatar-pending:${userId}`,
    `caretook:calendar-pending:${userId}:${TEST_GROUP.id}`,
    `caretook:report-pending:${userId}:${ENTRY}`,
    `caretook:settings-pending:${userId}`,
  ];
  const leaveChanges = (userId: string = TEST_USER.id) => {
    for (const key of keysOf(userId)) localStorage.setItem(key, JSON.stringify({ easyMode: "easy" }));
  };
  const ended = async () => {
    await openFor(TEST_USER.id);
    leaveUserKeys();
    leaveChanges();
    localStorage.setItem(`caretook:calendar:${TEST_USER.id}:${TEST_GROUP.id}`, "{}");
    localStorage.setItem(`caretook:avatar:${TEST_USER.id}`, "{}");
    expect(await endSession()).toBe("wipe");
  };

  // Any one of them: a single pattern finds all four, which the next test keeps together.
  test("one kind alone (an avatar) is kept, with its mark; everything else goes", async () => {
    const key = `caretook:avatar-pending:${TEST_USER.id}`;
    await openFor(TEST_USER.id);
    leaveUserKeys();
    localStorage.removeItem(`caretook:settings-pending:${TEST_USER.id}`);
    localStorage.setItem(key, "fictional");
    expect(await endSession()).toBe("wipe");
    expect(caretookKeys()).toEqual([key, MARK].sort());
    expect(localStorage.getItem(key)).toBe("fictional");
    expect(Math.abs(Date.now() - Number(localStorage.getItem(MARK)))).toBeLessThan(60_000);
  });

  test("only the ended user's own changes are kept, matched by the whole id; an explicit sign-out, or an account deletion's, deletes them and the mark", async () => {
    leaveChanges(`${TEST_USER.id}0`);
    leaveChanges(OTHER_USER);
    await ended();
    expect(caretookKeys()).toEqual([...keysOf(TEST_USER.id), MARK].sort());
    // An explicit sign-out, or an account deletion's, deletes them and the mark.
    await wipeDevice();
    expect(caretookKeys()).toEqual([]);
  });

  test("the same person's next open keeps them, wipes the rest, and clears the mark; someone else's open then deletes them, even where one id starts the other", async () => {
    await ended();
    localStorage.setItem(`caretook:lastGroup:${TEST_USER.id}`, TEST_GROUP.id);
    const db = await openFor(TEST_USER.id);
    expect(caretookKeys()).toEqual([...keysOf(TEST_USER.id), "caretook:sync-owner"].sort());
    await closeHandle(db);
    await openFor(TEST_USER.id.slice(0, -1));
    expect(caretookKeys()).toEqual(["caretook:sync-owner"]);
  });

  test("they wait up to the limit, then go without anyone signing in", async () => {
    await ended();
    const at = Number(localStorage.getItem(MARK));
    expect(await expireKeptCopy(at + KEPT_COPY_LIMIT_MS)).toBe(false);
    expect(caretookKeys()).toEqual([...keysOf(TEST_USER.id), MARK].sort());
    await expireKeptCopy(at + KEPT_COPY_LIMIT_MS + 1);
    expect(caretookKeys()).toEqual([]);
  });

  test("a kept copy past its limit takes them and the mark with it", async () => {
    await ended();
    localStorage.setItem("caretook:sync-kept", String(Date.now() - KEPT_COPY_LIMIT_MS - 60_000));
    expect(await expireKeptCopy()).toBe(true);
    expect(caretookKeys()).toEqual([]);
  });
});

describe("expireKeptCopy", () => {
  const keep = async () => {
    const db = await openFor(TEST_USER.id);
    await writeNote(db);
    leaveUserKeys();
    expect(await endSession()).toBe("keep");
  };

  test("leaves a copy kept for less than its limit, and clears one past it without anyone signing in", async () => {
    await keep();
    localStorage.setItem("caretook:sync-kept", String(Date.now() - KEPT_COPY_LIMIT_MS + 60_000));
    expect(await expireKeptCopy()).toBe(false);
    expect(await countWaiting(null)).toBe(1);

    localStorage.setItem("caretook:sync-kept", String(Date.now() - KEPT_COPY_LIMIT_MS - 60_000));
    expect(await expireKeptCopy()).toBe(true);
    expect(await countWaiting(null)).toBe(0);
    expect(caretookKeys()).toEqual([]);
  });
});

test("another tab taking the user out and putting the same back ends a change storage didn't take", () => {
  leaveUserKeys();
  const stored = localStorage.getItem("caretook:session-user");
  const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError");
  });
  const told = vi.fn();
  const stop = onSessionUser(told);
  try {
    updateSessionUser({ twoFactorEnabled: true });
    const hear = (newValue: string | null) =>
      window.dispatchEvent(new StorageEvent("storage", { key: "caretook:session-user", newValue }));
    // The word it was set over, heard late, is no change.
    hear(stored);
    expect(pageSessionUser()).toMatchObject({ id: TEST_USER.id, twoFactorEnabled: true });
    told.mockClear();
    hear(null);
    hear(stored);
    expect(pageSessionUser()).toEqual(JSON.parse(stored!));
    expect(told).toHaveBeenCalledOnce();
  } finally {
    stop();
    full.mockRestore();
  }
});
