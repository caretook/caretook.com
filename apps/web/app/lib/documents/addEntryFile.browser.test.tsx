import type { FileOwner } from "@caretook/data/domain";
import type { Device } from "../../../test/device";
import type { GroupRole } from "../../../test/fixtures";

import { common, profilePages } from "@caretook/data/i18n";
import { useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { appUrls } from "~/lib/app-shell/appUrls";
import {
  documentHandlers,
  documentRows,
  drawnJpeg,
  newDocumentStore,
} from "~/routes/app/groups/profile/documentsWorld";
import { useAddEntryFile } from "~/routes/app/groups/entry/useAddEntryFile";
import { renderWithDevice } from "../../../test/device";
import { newId, TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../test/fixtures";
import { addEntryFile } from "./addEntryFile";
import { forgetDeviceFiles, waiting } from "./deviceFiles";
import { uploadQueued } from "../sync/uploader";
import { runKeptFiles } from "./keptFiles";
import { drainOutbox } from "./uploadOutbox";

// A file added to an entry, over the stand-in server: with changes still
// queued on the device it waits in the outbox, online too, and uploads once
// they're sent; with none it uploads at once, or through the outbox when held.
// With the server out of reach it waits too, and says so.
// Fictional drawn images only.

const ROLE: GroupRole = "owner";
const ENTRY_ID = newId();
const ENTRY: FileOwner = { entryId: ENTRY_ID };

let online = true;

beforeEach(async () => {
  online = true;
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
  await forgetDeviceFiles();
});

afterEach(async () => {
  delete (navigator as { onLine?: boolean }).onLine;
  await forgetDeviceFiles();
});

// Drawn once, before any test: a canvas's JPEG encoding can stall for seconds on a loaded
// machine, and drawn inside the band's Add it would outlast the wait for that add.
let jpeg: Awaited<ReturnType<typeof drawnJpeg>>;
beforeAll(async () => {
  jpeg = await drawnJpeg();
});
const photo = () => new File([jpeg], "rash.jpg", { type: "image/jpeg" });
const waitingIds = async () => (await waiting(TEST_USER.id)).map((entry) => entry.id);

/** Adds a drawn photo as the Files band does, counting the adds that are done. */
function Band() {
  const add = useAddEntryFile(ENTRY, { whenOffline: "wait" });
  const [done, setDone] = useState(0);
  const onClick = async () => {
    await add(photo());
    setDone((n) => n + 1);
  };
  return (
    <button type="button" data-done={done} onClick={() => void onClick()}>
      Add
    </button>
  );
}

const band = () => document.querySelector<HTMLButtonElement>("button[data-done]");

/** Add from the band and wait until that add, the `nth`, is done. */
const addFromBand = async (nth: number) => {
  band()?.click();
  await expect.poll(() => band()?.dataset.done).toBe(String(nth));
};

/** How many toasts say a file is saved here and uploads later. */
const promises = () =>
  (document.body.textContent ?? "").split(profilePages.text.documents.waiting.saved).length - 1;

/** Put `errors` in PowerSync's status, as a failed try to connect or to send a change does. */
const failSync = (device: Device, errors: { downloadError?: Error; uploadError?: Error }) => {
  const powersync = device.db.powersync as unknown as {
    currentStatus: { core: unknown; jsState: object; constructor: unknown };
  };
  const now = powersync.currentStatus;
  const Snapshot = now.constructor as new (core: unknown, jsState: object) => typeof now;
  powersync.currentStatus = new Snapshot(now.core, { ...now.jsState, ...errors });
};

/**
 * A device whose confirmed uploads sync back; `begins` has each id asked and
 * what the outbox held then. While `server.down`, `begin` finds no connection.
 */
const start = async () => {
  const store = newDocumentStore();
  store.entries = [{ id: ENTRY_ID, createdBy: TEST_USER.id }];
  const synced: { device?: Device } = {};
  const begins: { id: string; outbox: string[] }[] = [];
  const server = { down: false };
  const handlers = documentHandlers(store, ROLE, async () => {
    await synced.device?.sync(documentRows(store, ROLE));
  });
  const device = await renderWithDevice({
    element: <Band />,
    url: appUrls.entry(TEST_GROUP.id, ENTRY_ID),
    role: ROLE,
    api: {
      ...handlers,
      "documents.begin": async (input: unknown) => {
        if (server.down) throw new TypeError("Failed to fetch (a fictional outage)");
        begins.push({ id: (input as { id: string }).id, outbox: await waitingIds() });
        return handlers["documents.begin"](input);
      },
    },
  });
  synced.device = device;
  const add = async (hold?: boolean, owner: FileOwner = ENTRY) => {
    const added = await addEntryFile(device.db, {
      groupId: TEST_GROUP.id,
      owner,
      name: "Fictional rash",
      file: photo(),
      forUser: TEST_USER.id,
      hold,
    });
    if (!added.ok) throw new Error(`Refused: ${added.refusal}`);
    return added;
  };
  return { device, store, server, begins, add };
};

/** The device can store no waiting file. */
const fullDisk = () => {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called below with its store as `this`
  const put = IDBObjectStore.prototype.put;
  return vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
    this: IDBObjectStore,
    ...args: Parameters<IDBObjectStore["put"]>
  ) {
    if ((args[0] as { addedAt?: number } | undefined)?.addedAt)
      throw new DOMException("Fictional full disk", "QuotaExceededError");
    return put.apply(this, args);
  });
};

/** Log the entry on this device, its change queued for upload. */
const logEntry = (device: Device) =>
  device.db.powersync.execute(
    `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, title)
     VALUES (?, ?, ?, 'note', '2027-06-09T12:00:00.000000Z', 'Fictional walk')`,
    [ENTRY_ID, TEST_GROUP.id, TEST_RECIPIENT.id],
  );

describe("adding a file to an entry", () => {
  test("online with a change still queued, it waits unasked; once the queue is empty, it uploads once", async () => {
    const { device, store, begins, add } = await start();
    await logEntry(device);

    const { id, waiting: waits } = await add();
    expect(waits).toBe(true);
    await drainOutbox(device.db, TEST_USER.id);
    expect(begins).toEqual([]);
    expect(await waitingIds()).toEqual([id]);

    await device.db.powersync.execute("DELETE FROM ps_crud");
    await drainOutbox(device.db, TEST_USER.id);
    await drainOutbox(device.db, TEST_USER.id);
    expect(begins.map((begin) => begin.id)).toEqual([id]);
    expect(store.documents).toMatchObject([{ id, entryId: ENTRY_ID, state: "ready" }]);
    expect(await waitingIds()).toEqual([]);
  });

  test("online with nothing queued, it uploads at once, never in the outbox", async () => {
    const { store, begins, add } = await start();
    const added = await add();
    expect(added).toMatchObject({ arrived: true });
    expect(begins).toEqual([{ id: added.id, outbox: [] }]);
    expect(store.documents).toMatchObject([{ id: added.id, state: "ready" }]);
  });

  test("held, it is stored before the server is asked, then uploads once by itself", async () => {
    const { device, store, begins, add } = await start();
    const { id, waiting: waits } = await add(true);
    expect(waits).toBe(true);
    await expect.poll(waitingIds).toEqual([]);
    await drainOutbox(device.db, TEST_USER.id);
    expect(begins).toEqual([{ id, outbox: [id] }]);
    expect(store.documents).toMatchObject([{ id, state: "ready" }]);
  });

  test("on an entry set aside after failed uploads, files wait unrefused; once it's sent, each uploads once", async () => {
    const { device, begins, add } = await start();
    await logEntry(device);
    const before = await add();
    await uploadQueued(
      device.db.powersync,
      ({ ops }) =>
        Promise.resolve({ results: ops.map(({ id }) => ({ id, status: "failed", code: "sync:failed" })) }),
      { tries: { fail: () => true, acknowledged: () => undefined } },
    );
    expect(await device.query("SELECT id FROM ps_crud")).toEqual([]);

    const after = await add();
    expect(after.waiting).toBe(true);
    await drainOutbox(device.db, TEST_USER.id);
    expect(begins).toEqual([]);
    expect((await waiting(TEST_USER.id)).map((entry) => entry.refused)).toEqual([undefined, undefined]);

    await device.db.powersync.execute("DELETE FROM unsaved_change");
    await drainOutbox(device.db, TEST_USER.id);
    await drainOutbox(device.db, TEST_USER.id);
    expect(begins.map((begin) => begin.id)).toEqual([before.id, after.id]);
    expect(await waitingIds()).toEqual([]);
  });

  test("on a provider made here a moment ago, it waits, set aside too, then uploads once onto that provider", async () => {
    const { device, store, begins, add } = await start();
    const provider = { subject: "provider", id: newId() } as const;
    await device.db.powersync.execute(
      `INSERT INTO provider (id, group_id, type, name) VALUES (?, ?, 'clinician', 'Dr. Imogen Vale')`,
      [provider.id, TEST_GROUP.id],
    );
    const { id, waiting: waits } = await add(undefined, { noteOf: provider });
    expect(waits).toBe(true);
    await uploadQueued(
      device.db.powersync,
      ({ ops }) =>
        Promise.resolve({ results: ops.map((op) => ({ id: op.id, status: "failed", code: "sync:failed" })) }),
      { tries: { fail: () => true, acknowledged: () => undefined } },
    );
    await drainOutbox(device.db, TEST_USER.id);
    expect(begins).toEqual([]);

    await device.db.powersync.execute("DELETE FROM unsaved_change");
    await drainOutbox(device.db, TEST_USER.id);
    await drainOutbox(device.db, TEST_USER.id);
    expect(begins.map((begin) => begin.id)).toEqual([id]);
    expect(store.documents).toMatchObject([{ id, kind: "note", noteOf: provider, state: "ready" }]);
  });

  test("a file the device can't store says the add failed", async () => {
    const { device } = await start();
    await logEntry(device);
    const full = fullDisk();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await addFromBand(1);
    await expect.poll(() => document.body.textContent).toContain(common.text.errors.generic);
    expect(logged).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ name: "QuotaExceededError" }),
    );
    full.mockRestore();
    logged.mockRestore();
    expect(await waitingIds()).toEqual([]);
  });

  test("online, the band's file is on the device before the server is asked, then uploads", async () => {
    const { store, begins } = await start();
    await addFromBand(1);
    await expect.poll(waitingIds).toEqual([]);
    expect(begins).toHaveLength(1);
    expect(begins[0]?.outbox).toEqual([begins[0]?.id]);
    expect(store.documents).toMatchObject([{ entryId: ENTRY_ID, state: "ready" }]);
  });

  test("the store failing its upload leaves the band's file waiting, and the next drain finishes it", async () => {
    const { device, store } = await start();
    store.refusePuts = 503;
    await addFromBand(1);
    await drainOutbox(device.db, TEST_USER.id);
    expect((await waiting(TEST_USER.id)).map((entry) => entry.refused)).toEqual([undefined]);
    store.refusePuts = undefined;
    await drainOutbox(device.db, TEST_USER.id);
    expect(store.documents).toMatchObject([{ entryId: ENTRY_ID, state: "ready" }]);
  });

  test("a file the device can't store still uploads, on an entry the server has", async () => {
    const { store, begins } = await start();
    const full = fullDisk();
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => {
      full.mockRestore();
      warned.mockRestore();
    });
    await addFromBand(1);
    expect(begins).toHaveLength(1);
    expect(store.documents).toMatchObject([{ entryId: ENTRY_ID, state: "ready" }]);
  });

  test("the band promises a later upload only when the device is offline or can't connect", async () => {
    const { device } = await start();
    await logEntry(device);

    // Its first connection still being made.
    await addFromBand(1);
    // Its drain, started but not awaited by the add, ends before the device goes offline:
    // one ending after would find no connection and rightly promise a later upload.
    await drainOutbox(device.db, TEST_USER.id);
    online = false;
    await addFromBand(2);
    // Toasts show together, newest first: once the offline add's is up, an online one would be too.
    await expect.poll(promises).toBeGreaterThan(0);
    expect(promises()).toBe(1);

    online = true;
    failSync(device, { downloadError: new Error("Fictional connection failure") });
    await addFromBand(3);
    await expect.poll(promises).toBe(2);
    // The stream up, the server behind the uploads down.
    device.connect(true);
    failSync(device, { uploadError: new TypeError("Failed to fetch (a fictional outage)") });
    await addFromBand(4);
    await expect.poll(promises).toBe(3);
    expect(await waitingIds()).toHaveLength(4);
  });

  test("online with the server out of reach, the band says the file waits; reconnected, it uploads by itself", async () => {
    const { device, store, server } = await start();
    const run = runKeptFiles(device.db, TEST_USER.id);
    try {
      await run.settled();
      server.down = true;
      await addFromBand(1);
      await expect.poll(promises).toBe(1);
      await drainOutbox(device.db, TEST_USER.id);
      expect(await waitingIds()).toHaveLength(1);

      server.down = false;
      device.connect(true);
      await expect.poll(waitingIds).toEqual([]);
      expect(store.documents).toMatchObject([{ entryId: ENTRY_ID, state: "ready" }]);
      expect(promises()).toBe(1);
    } finally {
      run.stop();
    }
  });
});
