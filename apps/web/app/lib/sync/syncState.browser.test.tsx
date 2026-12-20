import type { SyncDb } from "./index";

import { Profiler, useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { useSyncState } from "./index";
import { RECONNECT_HIDDEN_MS, syncStall } from "./syncStall";
import { setUploadFailed } from "../../../test/database";
import { closeDevices, renderWithDevice } from "../../../test/device";

// The header's waiting count (`useSyncState`) as uploads finish. PowerSync
// takes an uploaded batch out of the queue with `DELETE ... WHERE id <= ?`,
// which its watch sees; a DELETE with no WHERE runs as SQLite's truncate,
// which reports no change, so the watch keeps the old count (B-1900). An
// upload's end changes PowerSync's status, and the count is read again then.

afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  syncStall.endReconnect();
  await closeDevices();
});

const Counts = () => {
  const state = useSyncState();
  return <p>{state ? `waiting ${state.waiting}` : "no state"}</p>;
};

test("the waiting count drops to 0 when the queue empties and the upload ends", async () => {
  const d = await renderWithDevice({ element: <Counts /> });
  const queue = () => d.db.powersync.execute("INSERT INTO todo (id, title) VALUES (uuid(), 'Fictional')");
  await queue();
  await queue();
  await expect.element(d.screen.getByText("waiting 2")).toBeVisible();

  // An upload finishing its first batch, as PowerSync's uploader does.
  await (await d.db.powersync.getCrudBatch(1))?.complete();
  await expect.element(d.screen.getByText("waiting 1")).toBeVisible();

  // The rest leaves in a DELETE the watch doesn't hear of; the upload's end does.
  await d.db.powersync.execute("DELETE FROM ps_crud");
  setUploadFailed(d.db, false);
  await expect.element(d.screen.getByText("waiting 0")).toBeVisible();
});

// One store per database: however many components read the sync state, it
// runs one status listener and one counts watch, and a reader selecting a
// field re-renders only when that field changes.

const renders = { connected: 0, waiting: 0 };

const Connected = () => {
  const connected = useSyncState((s) => s.connected);
  return <p>{connected === null ? "connection unknown" : `connected ${connected}`}</p>;
};

const Waiting = () => {
  const waiting = useSyncState((s) => s.waiting);
  return <p>{waiting === null ? "waiting unknown" : `selected waiting ${waiting}`}</p>;
};

const Readers = () => {
  const [shown, setShown] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setShown((s) => !s)}>
        Toggle readers
      </button>
      {shown && (
        <>
          <Profiler id="connected" onRender={() => (renders.connected += 1)}>
            <Connected />
          </Profiler>
          <Profiler id="waiting" onRender={() => (renders.waiting += 1)}>
            <Waiting />
          </Profiler>
        </>
      )}
    </>
  );
};

test("a reconnect the app makes itself doesn't read as offline, unless it lasts over 5 s", async () => {
  const d = await renderWithDevice({ element: <Connected /> });
  await expect.element(d.screen.getByText("connected false")).toBeVisible();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  syncStall.startReconnect();
  vi.advanceTimersByTime(RECONNECT_HIDDEN_MS - 1);
  vi.useRealTimers();
  await expect.element(d.screen.getByText("connected true")).toBeVisible();

  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  syncStall.startReconnect();
  vi.advanceTimersByTime(RECONNECT_HIDDEN_MS);
  vi.useRealTimers();
  await expect.element(d.screen.getByText("connected false")).toBeVisible();
});

/** Follows the database's status listeners and counts watches as the store opens and closes them. */
const followSubscriptions = (db: SyncDb) => {
  const powersync = db.powersync;
  const open = { listeners: 0, countWatches: [] as AbortSignal[] };
  const register = powersync.registerListener.bind(powersync);
  // Status listeners only: a watch registers listeners of its own.
  vi.spyOn(powersync, "registerListener").mockImplementation((listener) => {
    const dispose = register(listener);
    if (!listener.statusChanged) return dispose;
    open.listeners += 1;
    return () => {
      open.listeners -= 1;
      dispose();
    };
  });
  const watch = powersync.watch.bind(powersync) as (...args: unknown[]) => unknown;
  vi.spyOn(powersync, "watch").mockImplementation(((...args: unknown[]) => {
    const options = args[3] as { signal?: AbortSignal } | undefined;
    if (String(args[0]).includes("AS waiting") && options?.signal) open.countWatches.push(options.signal);
    return watch(...args);
  }) as typeof powersync.watch);
  return {
    listeners: () => open.listeners,
    countWatches: () => open.countWatches.filter((signal) => !signal.aborted).length,
  };
};

test("readers share one status listener and counts watch, closed after the last; each re-renders for its own field", async () => {
  const d = await renderWithDevice({ element: <Readers /> });
  const subscriptions = followSubscriptions(d.db);
  const before = subscriptions.listeners();
  expect(subscriptions.countWatches()).toBe(0);

  await d.screen.getByRole("button", { name: "Toggle readers" }).click();
  await expect.element(d.screen.getByText("connected false")).toBeVisible();
  await expect.element(d.screen.getByText("selected waiting 0")).toBeVisible();
  expect(subscriptions.listeners()).toBe(before + 1);
  expect(subscriptions.countWatches()).toBe(1);

  // A write to the queue re-renders the reader of `waiting`, not the reader of `connected`.
  const connectedRenders = renders.connected;
  const waitingRenders = renders.waiting;
  await d.db.powersync.execute("INSERT INTO todo (id, title) VALUES (uuid(), 'Fictional')");
  await expect.element(d.screen.getByText("selected waiting 1")).toBeVisible();
  expect(renders.waiting).toBeGreaterThan(waitingRenders);
  expect(renders.connected).toBe(connectedRenders);

  await d.screen.getByRole("button", { name: "Toggle readers" }).click();
  await expect.element(d.screen.getByText("connected false")).not.toBeInTheDocument();
  expect(subscriptions.listeners()).toBe(before);
  expect(subscriptions.countWatches()).toBe(0);
});
