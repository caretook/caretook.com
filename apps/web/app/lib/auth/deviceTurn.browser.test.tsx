import { DrizzleAppSchema } from "@powersync/drizzle-driver";
import { PowerSyncDatabase } from "@powersync/web";
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { clear, closeHandle, open, setTestDatabaseFile, type SyncDb } from "../sync/client";
import { holdCopy, releaseCopy, takeOverSync } from "../sync/copyHold";
import { powerSyncSchema } from "../sync/schema";
import { localSeriesSentStore, localTryStore, seriesSentList, tryCounter } from "../sync/uploadTries";
import { inTurn } from "./deviceTurn";
import { NETWORK_ANSWER_MS } from "./sessionRules";
import { TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../test/fixtures";

// Another person's open on another handle while a wipe is held between its
// last check of whose the file is and its clear: the file (a real one, never
// connected) ends up theirs, with the note they haven't uploaded.

const NEXT = "6a1f0c2e-7b3d-4e5f-8a9b-0c1d2e3f4a5b";
const FILE_LOCK = "caretook:file";

const writeNote = ({ powersync }: SyncDb, title: string) =>
  powersync.execute(
    `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, title)
     VALUES (uuid(), ?, ?, 'note', '2027-06-09T12:00:00.000000Z', ?)`,
    [TEST_GROUP.id, TEST_RECIPIENT.id, title],
  );

const rows = async ({ powersync }: SyncDb) => ({
  notes: await powersync.getAll("SELECT title FROM timeline_entry"),
  unsent: await powersync.get("SELECT count(*) AS n FROM ps_crud"),
});

/** How many wait for the file. */
const waiting = async () =>
  (await navigator.locks.query()).pending?.filter(({ name }) => name === FILE_LOCK).length ?? 0;

/** The next person's open and their note, until it's written or `n` wait for the file. */
const opensNext = async (after: Promise<unknown>, n: number) => {
  const state = { wrote: false };
  const done = after
    .then(() => open(NEXT))
    .then(async (db) => {
      await writeNote(db, "Fictional lunch");
      state.wrote = true;
      return db;
    });
  await expect.poll(async () => state.wrote || (await waiting()) === n).toBe(true);
  // In an object: a promise returned bare would be awaited.
  return { done };
};

/** Runs `during` after `db`'s wipe has last checked whose the file is, before anything is cleared. */
const holdWipe = ({ powersync }: SyncDb, during: () => Promise<void>) => {
  const disconnectAndClear = powersync.disconnectAndClear.bind(powersync);
  const spy = vi.fn(async (...args: Parameters<typeof disconnectAndClear>) => {
    await during();
    return disconnectAndClear(...args);
  });
  powersync.disconnectAndClear = spy;
  return spy;
};

const expectTheirs = async (next: SyncDb) => {
  expect(localStorage.getItem("caretook:sync-owner")).toBe(NEXT);
  await closeHandle(next);
  // Their next page load keeps what it holds.
  const again = await open(NEXT);
  expect(await rows(again)).toEqual({ notes: [{ title: "Fictional lunch" }], unsent: { n: 1 } });
  await closeHandle(again);
};

beforeEach(() => {
  localStorage.clear();
  setTestDatabaseFile({
    dbFilename: `test-file-turn-${crypto.randomUUID()}.sqlite`,
    enableMultiTabs: false,
    useWebWorker: false,
  });
  onTestFinished(() => setTestDatabaseFile(null));
});

afterEach(() => localStorage.clear());

test("a copy opened between a wipe's last check and its clear keeps its rows", async () => {
  const first = await open(TEST_USER.id);
  await writeNote(first, "Fictional walk");
  let next: Promise<SyncDb> | undefined;
  const held = holdWipe(first, async () => {
    next = (await opensNext(Promise.resolve(), 1)).done;
  });
  await clear(first, [TEST_USER.id]);
  expect(held).toHaveBeenCalledOnce();
  await expectTheirs((await next)!);
});

test("so does one opened once a second wipe, begun meanwhile, is over", async () => {
  const first = await open(TEST_USER.id);
  const second = await open(TEST_USER.id);
  await writeNote(first, "Fictional walk");
  let next: Promise<SyncDb> | undefined;
  const held = holdWipe(first, async () => {
    // The second wipe is over before this one clears, or it waits for it.
    next = (await opensNext(clear(second, [TEST_USER.id]), 1)).done;
  });
  await clear(first, [TEST_USER.id]);
  expect(held).toHaveBeenCalledOnce();
  await expectTheirs((await next)!);
});

test("nobody else's: the wipe leaves nothing of theirs, unsent changes included", async () => {
  const first = await open(TEST_USER.id);
  await writeNote(first, "Fictional walk");
  expect(await clear(first, [TEST_USER.id])).toBe(true);
  expect(localStorage.getItem("caretook:sync-owner")).toBeNull();
  const again = await open(TEST_USER.id);
  expect(await rows(again)).toEqual({ notes: [], unsent: { n: 0 } });
  await closeHandle(again);
});

test("a page frozen mid-wipe keeps the file, so nothing opens until it's let go of", async () => {
  const first = await open(TEST_USER.id);
  let next: Promise<SyncDb> | undefined;
  holdWipe(first, async () => {
    // Into the back/forward cache (sync/pageCache lets go of PowerSync's locks).
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
    next = (await opensNext(Promise.resolve(), 1)).done;
    const { held = [] } = await navigator.locks.query();
    expect(held.map(({ name }) => name)).toContain(FILE_LOCK);
  });
  await clear(first, [TEST_USER.id]);
  await expectTheirs((await next)!);
});

test("a wipe waiting in the device's turn lets another's open stop its sync: neither waits for the other", async () => {
  for (const method of ["info", "log", "warn", "error"] as const)
    vi.spyOn(console, method).mockImplementation(() => undefined);
  // Real shared workers: each handle is a tab of its own to them. The sync
  // service is this page's origin, which answers 404: nothing syncs.
  const schema = new DrizzleAppSchema(powerSyncSchema);
  const dbFilename = `test-file-turn-workers-${crypto.randomUUID()}.sqlite`;
  const tab = () => new PowerSyncDatabase({ schema, database: { dbFilename } });
  const first = tab();
  const second = tab();
  onTestFinished(async () => {
    vi.restoreAllMocks();
    releaseCopy(first);
    await Promise.allSettled([first.close(), second.close()]);
  });
  await Promise.all([first.init(), second.init()]);
  localStorage.setItem("caretook:sync-owner", TEST_USER.id);
  let asked = 0;
  holdCopy(first, TEST_USER.id, () =>
    first.connect(
      {
        fetchCredentials: () => {
          asked++;
          return Promise.resolve(null);
        },
        uploadData: () => Promise.reject(new Error("Not in this test")),
      },
      { retryDelayMs: 50 },
    ),
  );
  await expect.poll(() => asked).toBeGreaterThan(0);

  const started = performance.now();
  let wiped: ReturnType<typeof clear> | undefined;
  await inTurn(async () => {
    wiped = inTurn(() => clear({ powersync: first } as unknown as SyncDb, [TEST_USER.id]));
    await expect.poll(waiting).toBe(1);
    await takeOverSync(second);
    localStorage.setItem("caretook:sync-owner", NEXT);
  }, FILE_LOCK);
  expect(await wiped).toBe(false);
  // Neither went on because its wait ran out.
  expect(performance.now() - started).toBeLessThan(NETWORK_ANSWER_MS);
});

test("the next person on the device starts with none of the last one's upload bookkeeping", async () => {
  const first = await open(TEST_USER.id);
  const now = new Date("2027-06-09T12:00:00Z").getTime();
  const series = crypto.randomUUID();
  seriesSentList(localSeriesSentStore(), 60_000).add([series], now);
  tryCounter(localTryStore()).fail(`1:timeline_entry:${crypto.randomUUID()}`, now);
  await closeHandle(first);
  const next = await open(NEXT);
  expect(seriesSentList(localSeriesSentStore(), 60_000).has(series, now)).toBe(false);
  expect(localTryStore().read()).toBeNull();
  await closeHandle(next);
});
