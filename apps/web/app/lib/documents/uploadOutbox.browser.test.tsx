import type { GroupRole } from "../../../test/fixtures";
import type { Device } from "../../../test/device";
import type { KeptFilesRun } from "./keptFiles";

import { GROUP_STORAGE_LIMIT, PENDING_HOLD_MINUTES } from "@caretook/data/domain";
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { useSignOut } from "~/components/shell";
import {
  documentHandlers,
  documentRows,
  drawnJpeg,
  newDocumentStore,
  sealDocument,
} from "~/routes/app/groups/profile/documentsWorld";
import { refusal } from "../../../test/api";
import { openTestDatabase } from "../../../test/database";
import { renderWithDevice } from "../../../test/device";
import { newId, TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../test/fixtures";
import { addDocument } from "./addDocument";
import { forgetDeviceFiles, markConfirmed, wait, waiting, waitingCount } from "./deviceFiles";
import { newFileKey } from "./documentFile";
import { ANSWER_MS } from "./inTime";
import { runKeptFiles } from "./keptFiles";
import {
  AGAIN_MS,
  discardWaiting,
  drainOutbox,
  retryWaiting,
  rewait,
  settleArrived,
  STORE_FORBIDDEN_TRIES,
  undoWaiting,
  useWaiting,
} from "./uploadOutbox";

// The outbox over the stand-in server and store: a file added offline waits on
// the device and uploads once it's back online, in order behind the note it's
// on; a store fault, a store 403 (a few times) or a "slow down" leaves it for the next drain; a refusal,
// the store's too, stays on it until it's removed (with Undo). The sign-out warning counts it. Fictional
// drawn images only.

const ROLE: GroupRole = "owner";
/** How long the server holds a pending row. */
const HOLD_MS = PENDING_HOLD_MINUTES * 60_000;

let online = true;
let runs: KeptFilesRun[] = [];

beforeEach(async () => {
  online = true;
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
  await forgetDeviceFiles();
});

afterEach(async () => {
  for (const run of runs) run.stop();
  runs = [];
  vi.useRealTimers();
  delete (navigator as { onLine?: boolean }).onLine;
  await forgetDeviceFiles();
});

/** Shows what screens read: the sign-out warning's count and the profile's waiting files. */
function OutboxProbe() {
  const { waiting: count } = useSignOut(TEST_USER.id);
  const entries = useWaiting(TEST_GROUP.id, "profile");
  return (
    <output
      data-sign-out-waiting={count}
      data-waiting={entries
        .map((entry) => `${entry.name}${entry.refused ? `:${entry.refused}` : ""}`)
        .join(",")}
    />
  );
}

const probe = () => document.querySelector<HTMLOutputElement>("output[data-waiting]")?.dataset;

/** A "slow down" as oRPC sends one. */
const tooManyRequests = () =>
  Response.json(
    {
      json: { defined: false, code: "TOO_MANY_REQUESTS", status: 429, message: "Too many requests" },
      meta: [],
    },
    { status: 429 },
  );

/**
 * A device on the stand-in, whose confirmed uploads sync back unless
 * `server.holdRows` is set; each `begin` asked is counted, and answered 429
 * while `server.slowDown` is set, or not found while `server.noEntry` is (the note it's on).
 */
const start = async () => {
  const store = newDocumentStore();
  const synced: { device?: Device } = {};
  const begins: string[] = [];
  const server = {
    slowDown: false,
    holdRows: false,
    noEntry: false,
    failText: 0,
    textFull: false,
    /** The text is taken and never answered. */
    holdText: false,
    refuseRestore: false,
    restores: 0,
    /** A confirm fails before the server takes it; a removal's answer is lost after. */
    failConfirm: false,
    /** The server takes a confirm, and its answer is lost. */
    loseConfirm: false,
    loseRemoval: false,
    /** Runs once a removal is carried out, before it is answered. */
    onRemoved: async () => {},
    /** Runs as a file is begun, or as it is confirmed. */
    onBegin: async () => {},
    onConfirm: async () => {},
  };
  const handlers = documentHandlers(store, ROLE, async () => {
    if (!server.holdRows) await synced.device?.sync(documentRows(store, ROLE));
  });
  const device = await renderWithDevice({
    element: <OutboxProbe />,
    role: ROLE,
    api: {
      ...handlers,
      "documents.remove": async (input: unknown) => {
        const answer = await handlers["documents.remove"](input);
        await server.onRemoved();
        return server.loseRemoval ? new Response("", { status: 500 }) : answer;
      },
      "documents.confirm": async (input: unknown) => {
        if (server.failConfirm) return new Response("", { status: 500 });
        const answer = await handlers["documents.confirm"](input);
        await server.onConfirm();
        return server.loseConfirm ? new Response("", { status: 500 }) : answer;
      },
      "documents.begin": async (input: unknown) => {
        await server.onBegin();
        begins.push((input as { id: string }).id);
        if (server.noEntry) return refusal("documentService:notFound");
        return server.slowDown ? tooManyRequests() : handlers["documents.begin"](input);
      },
      "documents.restore": (input: unknown) => {
        server.restores += 1;
        if (server.noEntry) return refusal("documentService:notFound");
        return server.refuseRestore
          ? refusal("documentService:notAllowed")
          : handlers["documents.restore"](input);
      },
      "documents.setText": (input: unknown) => {
        if (server.holdText) return new Promise<Response>(() => {});
        if (server.textFull) return refusal("documentService:textFull");
        if (server.failText === 0) return handlers["documents.setText"](input);
        return new Response("", { status: server.failText });
      },
    },
  });
  synced.device = device;
  const ready = (id: string) =>
    device.query<{ id: string }>("SELECT id FROM recipient_document WHERE id = ? AND state = 'ready'", [id]);
  return { device, store, server, begins, ready };
};

const addOffline = async (device: Device, target: { kind: "other" } | { entryId: string }, name: string) => {
  online = false;
  const file = new File([await drawnJpeg()], "photo.jpg", { type: "image/jpeg" });
  const added = await addDocument(device.db, {
    groupId: TEST_GROUP.id,
    target,
    name,
    file,
    forUser: TEST_USER.id,
    whenOffline: "wait",
  });
  if (!added.ok || !added.waiting) throw new Error("It didn't wait");
  return added.id;
};

const waitingIds = async () => (await waiting(TEST_USER.id)).map((entry) => entry.id);

describe("the text read from a file", () => {
  const READ = { text: "Drink plenty of water.", pages: 2, pagesRead: 2, cut: false };
  const add = async (device: Device, hold: boolean) => {
    const added = await addDocument(device.db, {
      groupId: TEST_GROUP.id,
      target: { kind: "other" },
      name: "Fictional visit report",
      file: new File([await drawnJpeg()], "page.jpg", { type: "image/jpeg" }),
      text: READ,
      forUser: TEST_USER.id,
      hold,
    });
    if (!added.ok) throw new Error("It wasn't added");
    return added.id;
  };

  test("goes after its file, online and from the outbox, where it waits sealed", async () => {
    const { device, store } = await start();
    const online = await add(device, false);
    expect(store.texts?.get(online)).toEqual(READ);
    const held = await add(device, true);
    const [entry] = await waiting(TEST_USER.id);
    expect(new TextDecoder().decode(entry?.text)).not.toContain("water");
    await drainOutbox(device.db, device.user.id);
    expect(store.texts?.get(held)).toEqual(READ);
    expect(await waitingIds()).toEqual([]);
  });

  test("a server that never answers it: the add ends, and the text waits in the outbox", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { device, store, server } = await start();
    server.holdText = true;
    // The next answer waited for after this one is the text's.
    let confirmed = false;
    server.onConfirm = () => Promise.resolve(void (confirmed = true));
    const wait = window.setTimeout.bind(window);
    const timers = vi
      .spyOn(window, "setTimeout")
      .mockImplementation(((run: () => void, ms?: number, ...rest: []) =>
        wait(run, confirmed && ms === ANSWER_MS ? 50 : ms, ...rest)) as typeof window.setTimeout);
    onTestFinished(() => timers.mockRestore());
    const id = await add(device, false);
    expect(await waitingIds()).toEqual([id]);
    server.holdText = false;
    timers.mockRestore();
    await drainOutbox(device.db, device.user.id);
    expect(store.texts?.get(id)).toEqual(READ);
  });

  test("a failed send is tried again alone, though the file's row has arrived", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { device, store, server, begins, ready } = await start();
    for (const hold of [true, false]) {
      server.failText = 503;
      const id = await add(device, hold);
      await drainOutbox(device.db, device.user.id);
      expect(await ready(id)).toEqual([{ id }]);
      await settleArrived(TEST_USER.id, new Set([id]));
      expect(await waitingIds()).toEqual([id]);
      // Uploaded: signing out loses no file.
      expect(await waitingCount(TEST_USER.id)).toBe(0);
      server.failText = 0;
      await drainOutbox(device.db, device.user.id);
      expect(store.texts?.get(id)).toEqual(READ);
      expect(begins.filter((begun) => begun === id)).toHaveLength(1);
      expect(await waitingIds()).toEqual([]);
    }
  });

  test("a text that waited never replaces a newer reading of its file", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { device, store, server } = await start();
    server.failText = 503;
    const id = await add(device, true);
    await drainOutbox(device.db, device.user.id);
    // Read again on another device meanwhile.
    const newer = { ...READ, text: "Drink plenty of water, and rest." };
    (store.texts ??= new Map()).set(id, newer);
    server.failText = 0;
    await drainOutbox(device.db, device.user.id);
    expect(store.texts.get(id)).toEqual(newer);
    expect(await waitingIds()).toEqual([]);
  });

  test("one the server still fails after a day is let go, and its sealed file with it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { device, server, ready } = await start();
    server.failText = 503;
    const id = await add(device, true);
    await drainOutbox(device.db, device.user.id);
    await drainOutbox(device.db, device.user.id);
    expect(await waitingIds()).toEqual([id]);
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 25 * 60 * 60 * 1000);
    try {
      await drainOutbox(device.db, device.user.id);
    } finally {
      // Files added in one moment have no order: later tests need the clock to run.
      clock.mockRestore();
    }
    expect(await waitingIds()).toEqual([]);
    expect(await ready(id)).toEqual([{ id }]);
  });

  test.each([
    ["refused", { failText: 400 }],
    ["a full group's", { textFull: true }],
  ])("a text that is %s is let go, its file kept", async (_what, answers) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { device, store, server, ready } = await start();
    Object.assign(server, answers);
    const id = await add(device, true);
    await drainOutbox(device.db, device.user.id);
    expect(await ready(id)).toEqual([{ id }]);
    expect(store.texts?.get(id)).toBeUndefined();
    expect(await waitingIds()).toEqual([]);
  });
});

describe("the outbox", () => {
  test("offline it waits on the device, counted for sign-out; back online it uploads and goes", async () => {
    const { device, begins, ready } = await start();
    const id = await addOffline(device, { kind: "other" }, "Fictional discharge paper");

    expect(begins).toEqual([]);
    expect(await waitingIds()).toEqual([id]);
    await expect.poll(() => probe()?.waiting).toBe("Fictional discharge paper");
    expect(probe()?.signOutWaiting).toBe("1");

    online = true;
    const run = runKeptFiles(device.db, device.user.id);
    runs.push(run);
    window.dispatchEvent(new Event("online"));
    await run.settled();
    expect(await ready(id)).toEqual([{ id }]);
    expect(await waitingIds()).toEqual([]);
    await expect.poll(() => probe()?.signOutWaiting).toBe("0");
  });

  test("a sign-out while the file is being prepared leaves nothing in the outbox (B-2189)", async () => {
    const { device } = await start();
    const bytes = await drawnJpeg();
    let release = () => {};
    let reading = false;
    // A blob whose read waits, so the add is still preparing it when the wipe runs and ends.
    const file = new File([bytes], "photo.jpg", { type: "image/jpeg" });
    file.arrayBuffer = () => {
      reading = true;
      return new Promise((resolve) => (release = () => resolve(bytes.slice().buffer)));
    };
    const adding = addDocument(device.db, {
      groupId: TEST_GROUP.id,
      target: { kind: "other" },
      name: "Fictional discharge paper",
      file,
      forUser: TEST_USER.id,
      hold: true,
    });
    await expect.poll(() => reading).toBe(true);
    await forgetDeviceFiles();
    release();

    expect(await adding).toMatchObject({ ok: false, refusal: "failed" });
    expect(await waitingIds()).toEqual([]);
  });

  test("a store that says no leaves it; the next drain finishes it under the same id", async () => {
    const { device, store, begins, ready } = await start();
    const id = await addOffline(device, { kind: "other" }, "Fictional lab report");
    online = true;

    store.refusePuts = 503;
    await drainOutbox(device.db, device.user.id);
    expect((await waiting(TEST_USER.id)).map((entry) => [entry.id, entry.refused])).toEqual([
      [id, undefined],
    ]);

    delete store.refusePuts;
    await drainOutbox(device.db, device.user.id);
    expect(begins).toEqual([id, id]);
    expect(await ready(id)).toEqual([{ id }]);
    expect(await waitingIds()).toEqual([]);
  });

  test("a store's 403 (a link that expired mid-upload) waits for fresh links; the next drain finishes it", async () => {
    const { device, store, begins, ready } = await start();
    const id = await addOffline(device, { kind: "other" }, "Fictional ultrasound");
    online = true;

    store.refusePuts = 403;
    await drainOutbox(device.db, device.user.id);
    delete store.refusePuts;
    await drainOutbox(device.db, device.user.id);
    expect(begins).toEqual([id, id]);
    expect(await ready(id)).toEqual([{ id }]);
    expect(await waitingIds()).toEqual([]);
  });

  test("a store that refuses for good marks it refused", async () => {
    const { device, store } = await start();
    await addOffline(device, { kind: "other" }, "Fictional x-ray");
    online = true;

    store.refusePuts = 403;
    for (let drain = 1; drain < STORE_FORBIDDEN_TRIES; drain++) {
      await drainOutbox(device.db, device.user.id);
      expect((await waiting(TEST_USER.id)).map((entry) => entry.refused)).toEqual([undefined]);
    }
    await drainOutbox(device.db, device.user.id);
    expect((await waiting(TEST_USER.id)).map((entry) => entry.refused)).toEqual(["storeRefused"]);
  });

  test("a server's slow down waits, warned with its error, and the next drain uploads it", async () => {
    const { device, server, begins, ready } = await start();
    const id = await addOffline(device, { kind: "other" }, "Fictional prescription");
    online = true;

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    server.slowDown = true;
    await drainOutbox(device.db, device.user.id);
    expect((await waiting(TEST_USER.id)).map((entry) => [entry.id, entry.refused])).toEqual([
      [id, undefined],
    ]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(id), expect.objectContaining({ status: 429 }));
    warn.mockRestore();

    server.slowDown = false;
    await drainOutbox(device.db, device.user.id);
    expect(begins).toEqual([id, id]);
    expect(await ready(id)).toEqual([{ id }]);
    expect(await waitingIds()).toEqual([]);
  });

  test("one left by a slow down is tried again by itself, with nothing else to start a drain", async () => {
    const { device, server, ready } = await start();
    const id = await addOffline(device, { kind: "other" }, "Fictional prescription");
    online = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());
    const waits = window.setTimeout.bind(window);
    const timers = vi
      .spyOn(window, "setTimeout")
      .mockImplementation(((run: () => void, ms?: number, ...rest: []) =>
        waits(run, (ms ?? 0) >= AGAIN_MS.first ? 50 : ms, ...rest)) as typeof window.setTimeout);
    onTestFinished(() => timers.mockRestore());
    let begins = 0;
    server.onBegin = () => Promise.resolve(void (server.slowDown = begins++ === 0));
    await drainOutbox(device.db, device.user.id);
    expect(await waitingIds()).toEqual([id]);
    await expect.poll(() => ready(id)).toEqual([{ id }]);
    expect(begins).toBe(2);
  });

  test("online, a file whose confirm has no good answer waits, known to be maybe on the server, and then finishes", async () => {
    const { device, server, ready } = await start();
    server.loseConfirm = true;
    const added = await addDocument(device.db, {
      groupId: TEST_GROUP.id,
      target: { kind: "other" },
      name: "Fictional discharge paper",
      file: new File([await drawnJpeg()], "photo.jpg", { type: "image/jpeg" }),
      forUser: TEST_USER.id,
      whenOffline: "wait",
    });
    expect(added).toMatchObject({ ok: true, waiting: true });
    expect(await waiting(TEST_USER.id)).toMatchObject([{ confirming: true }]);
    server.loseConfirm = false;
    await drainOutbox(device.db, device.user.id);
    expect(await ready(added.ok ? added.id : "")).toHaveLength(1);
  });

  test("begun and still waiting past the server's hold, it uploads under its first id", async () => {
    const { device, store, begins, ready } = await start();
    const id = await addOffline(device, { kind: "other" }, "Fictional referral letter");
    online = true;

    const begunAt = new Date("2027-06-09T12:00:00Z");
    vi.useFakeTimers({ toFake: ["Date"], now: begunAt });
    store.refusePuts = 503;
    await drainOutbox(device.db, device.user.id);
    delete store.refusePuts;
    vi.setSystemTime(begunAt.getTime() + HOLD_MS + 60_000);
    await drainOutbox(device.db, device.user.id);

    expect(begins).toEqual([id, id]);
    expect(await ready(id)).toEqual([{ id }]);
    expect(await waitingIds()).toEqual([]);
  });

  test("removed on the server meanwhile, it is refused rather than asked for ever", async () => {
    const { device, store } = await start();
    await addOffline(device, { kind: "other" }, "Fictional referral letter");
    online = true;
    store.refusePuts = 503;
    await drainOutbox(device.db, device.user.id);
    delete store.refusePuts;
    for (const document of store.documents) document.deletedAt = new Date().toISOString();
    await drainOutbox(device.db, device.user.id);
    expect((await waiting(TEST_USER.id)).map((entry) => entry.refused)).toEqual(["documentService:exists"]);
  });

  test("confirmed but its mark failed, a drain past the hold begins no second document; it goes once its row arrives", async () => {
    const { device, store, server, begins, ready } = await start();
    const id = await addOffline(device, { kind: "other" }, "Fictional allergy card");
    online = true;

    const begunAt = new Date("2027-06-09T12:00:00Z");
    vi.useFakeTimers({ toFake: ["Date"], now: begunAt });
    server.holdRows = true;
    // The device store fails the confirmed mark once, after the server's confirm went through.
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called below with its store as `this`
    const put = IDBObjectStore.prototype.put;
    let failed = false;
    const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore["put"]>
    ) {
      if (!failed && (args[0] as { confirmed?: string } | undefined)?.confirmed) {
        failed = true;
        throw new DOMException("Fictional disk fault", "UnknownError");
      }
      return put.apply(this, args);
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await drainOutbox(device.db, device.user.id);
    expect(failed).toBe(true);
    spy.mockRestore();

    vi.setSystemTime(begunAt.getTime() + HOLD_MS + 60_000);
    await drainOutbox(device.db, device.user.id);
    await drainOutbox(device.db, device.user.id);
    warn.mockRestore();
    expect(new Set(begins)).toEqual(new Set([id]));
    expect(store.documents.map((document) => document.id)).toEqual([id]);
    expect(await waitingIds()).toEqual([id]);

    server.holdRows = false;
    await device.sync(documentRows(store, ROLE));
    await drainOutbox(device.db, device.user.id);
    expect(await ready(id)).toEqual([{ id }]);
    expect(await waitingIds()).toEqual([]);
  });

  test("confirmed before its row exists, its sealed bytes go when the row arrives, with no drain", async () => {
    const { device, store, server } = await start();
    const id = await addOffline(device, { kind: "other" }, "Fictional vaccination record");
    online = true;

    server.holdRows = true;
    const run = runKeptFiles(device.db, device.user.id);
    runs.push(run);
    await run.settled();
    expect(store.documents.map((document) => [document.id, document.state])).toEqual([[id, "ready"]]);
    expect(await waitingIds()).toEqual([id]);

    await device.sync(documentRows(store, ROLE));
    await expect.poll(waitingIds).toEqual([]);
  });

  test("settling on arrival reads no waiting file's bytes, however large", async () => {
    const large = new Uint8Array(8 * 1024 * 1024);
    const stored = async (confirmed: boolean) => {
      const id = newId();
      await wait({
        userId: TEST_USER.id,
        id,
        groupId: TEST_GROUP.id,
        mime: "application/pdf",
        target: { kind: "other" },
        name: "Fictional scan",
        file: large,
        preview: null,
        fileKey: newFileKey(),
      });
      if (confirmed) await markConfirmed(TEST_USER.id, id);
      return id;
    };
    const arrived = await stored(true);
    const notArrived = await stored(true);
    const unconfirmed = await stored(false);

    const reads = [IDBObjectStore.prototype, IDBIndex.prototype].flatMap((on) =>
      (["get", "getAll", "openCursor"] as const).map((name) => vi.spyOn(on, name)),
    );
    await settleArrived(TEST_USER.id, new Set([arrived, unconfirmed]));
    const called = reads.map((read) => read.mock.calls.length);
    for (const read of reads) read.mockRestore();
    expect(called).toEqual(reads.map(() => 0));

    expect((await waitingIds()).sort()).toEqual([notArrived, unconfirmed].sort());
  });

  test("a file on a note made offline waits until the note has uploaded", async () => {
    const { device, begins, ready } = await start();
    const entryId = newId();
    await device.db.powersync.execute(
      `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, title)
       VALUES (?, ?, ?, 'note', '2027-06-09T12:00:00.000000Z', 'Fictional walk')`,
      [entryId, TEST_GROUP.id, TEST_RECIPIENT.id],
    );
    const id = await addOffline(device, { entryId }, "Fictional wound photo");

    online = true;
    const run = runKeptFiles(device.db, device.user.id);
    runs.push(run);
    await run.settled();
    expect(begins).toEqual([]);

    // PowerSync uploads the note: its queue empties, and its status changes as the upload ends.
    await device.db.powersync.execute("DELETE FROM ps_crud");
    device.connect(true);
    await expect.poll(() => ready(id)).toEqual([{ id }]);
    expect(begins).toEqual([id]);
  });

  test.each(["onBegin", "onConfirm"] as const)(
    "a file taken back while it uploads (%s) doesn't come back, and its Undo brings it",
    async (moment) => {
      const { device, server, ready } = await start();
      const id = await addOffline(device, { kind: "other" }, "Fictional scan");
      online = true;
      let removed: Awaited<ReturnType<typeof discardWaiting>> = null;
      server[moment] = async () => {
        removed ??= await discardWaiting(id);
      };
      await drainOutbox(device.db, device.user.id);
      const live = () =>
        device.query("SELECT id FROM recipient_document WHERE id = ? AND deleted_at IS NULL", [id]);
      expect(removed).not.toBeNull();
      expect(await live()).toEqual([]);

      server[moment] = async () => {};
      await rewait(removed!);
      await drainOutbox(device.db, device.user.id);
      expect(await ready(id)).toEqual([{ id }]);
      expect(await live()).toEqual([{ id }]);
    },
  );

  test("a file removed before its row arrives is removed on the server, and its Undo restores it", async () => {
    const { device, store, server, ready } = await start();
    const id = await addOffline(device, { kind: "other" }, "Fictional scan");
    online = true;
    server.holdRows = true;
    await drainOutbox(device.db, device.user.id);
    expect(await waitingIds()).toEqual([id]);
    const removed = await discardWaiting(id);
    await drainOutbox(device.db, device.user.id);
    server.holdRows = false;
    await device.sync(documentRows(store, ROLE));
    const live = () =>
      device.query("SELECT id FROM recipient_document WHERE id = ? AND deleted_at IS NULL", [id]);
    expect(await live()).toEqual([]);

    await rewait(removed!);
    await drainOutbox(device.db, device.user.id);
    expect(await ready(id)).toEqual([{ id }]);
    expect(await live()).toEqual([{ id }]);
  });

  test("a removal the server couldn't hear of outlives a reload, and is told at the next start", async () => {
    const { device, store, server } = await start();
    const id = await addOffline(device, { kind: "other" }, "Fictional scan");
    online = true;
    server.holdRows = true;
    await drainOutbox(device.db, device.user.id);
    online = false;
    await discardWaiting(id);
    await drainOutbox(device.db, device.user.id);
    expect(store.documents.find((one) => one.id === id)?.deletedAt).toBeNull();

    // The page starts again: its modules hold nothing of what went before.
    vi.resetModules();
    const fresh = await import("./deviceFiles");
    expect(await fresh.owedRemovals(TEST_USER.id)).toEqual([id]);
    online = true;
    await drainOutbox(device.db, device.user.id);
    expect(store.documents.find((one) => one.id === id)?.deletedAt).not.toBeNull();
    expect(await fresh.owedRemovals(TEST_USER.id)).toEqual([]);
  });

  test("a file removed as it is confirmed goes from the server too, though its text then fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { device, store, server } = await start();
    const added = await addDocument(device.db, {
      groupId: TEST_GROUP.id,
      target: { kind: "other" },
      name: "Fictional visit report",
      file: new File([await drawnJpeg()], "page.jpg", { type: "image/jpeg" }),
      text: { text: "Drink plenty of water.", pages: 1, pagesRead: 1, cut: false },
      forUser: TEST_USER.id,
      hold: true,
    });
    if (!added.ok) throw new Error("It wasn't added");
    server.failText = 500;
    let removed = false;
    server.onConfirm = async () => {
      if (!removed) await discardWaiting(added.id);
      removed = true;
    };
    await drainOutbox(device.db, device.user.id);
    await drainOutbox(device.db, device.user.id);
    expect(store.documents.find((one) => one.id === added.id)?.deletedAt).not.toBeNull();
  });

  test.each([
    { asked: "once", drains: 1 },
    { asked: "again, and answered that it's gone", drains: 2 },
  ])("an Undo restores a file whose removal's answer was lost (asked $asked)", async ({ drains }) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { device, store, server, ready } = await start();
    const id = await addOffline(device, { kind: "other" }, "Fictional scan");
    online = true;
    server.holdRows = true;
    await drainOutbox(device.db, device.user.id);
    online = false;
    const removed = await discardWaiting(id);
    await drainOutbox(device.db, device.user.id);
    online = true;
    server.loseRemoval = true;
    for (let n = 0; n < drains; n++) await drainOutbox(device.db, device.user.id);
    expect(store.documents.find((one) => one.id === id)?.deletedAt).not.toBeNull();
    server.holdRows = false;
    await device.sync(documentRows(store, ROLE));

    await rewait(removed!);
    await drainOutbox(device.db, device.user.id);
    expect(store.documents.find((one) => one.id === id)?.deletedAt).toBeNull();
    expect(await ready(id)).toEqual([{ id }]);
  });

  test("an Undo while the server removes the file restores it, though its row arrives in between", async () => {
    const { device, store, server } = await start();
    const id = await addOffline(device, { kind: "other" }, "Fictional scan");
    online = true;
    server.holdRows = true;
    await drainOutbox(device.db, device.user.id);
    let removed: Awaited<ReturnType<typeof discardWaiting>> = null;
    let undone = false;
    server.onRemoved = async () => {
      await rewait(removed!);
      await settleArrived(TEST_USER.id, new Set([id]));
      undone = true;
    };
    online = false;
    removed = await discardWaiting(id);
    await drainOutbox(device.db, device.user.id);
    online = true;
    await drainOutbox(device.db, device.user.id);
    await drainOutbox(device.db, device.user.id);
    expect(undone).toBe(true);
    expect(store.documents.find((one) => one.id === id)?.deletedAt).toBeNull();
  });

  test("an Undo uploads a file whose confirm never got through", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { device, server, ready } = await start();
    const id = await addOffline(device, { kind: "other" }, "Fictional scan");
    online = true;
    server.failConfirm = true;
    await drainOutbox(device.db, device.user.id);
    const removed = await discardWaiting(id);
    await drainOutbox(device.db, device.user.id);
    server.failConfirm = false;
    await rewait(removed!);
    await drainOutbox(device.db, device.user.id);
    await drainOutbox(device.db, device.user.id);
    expect(await ready(id)).toEqual([{ id }]);
  });

  test("an Undo of a file whose confirm's answer was lost, on a note deleted meanwhile, restores it once the note is back", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { device, store, server, ready } = await start();
    const id = await addOffline(device, { kind: "other" }, "Fictional scan");
    online = true;
    server.holdRows = true;
    server.loseConfirm = true;
    await drainOutbox(device.db, device.user.id);
    const removed = await discardWaiting(id);
    await drainOutbox(device.db, device.user.id);
    expect(store.documents.find((one) => one.id === id)?.deletedAt).not.toBeNull();
    server.holdRows = false;
    server.loseConfirm = false;
    await device.sync(documentRows(store, ROLE));

    // What it's on is gone: the server answers both a restore and a new upload that it isn't there.
    server.noEntry = true;
    await rewait(removed!);
    await drainOutbox(device.db, device.user.id);
    await expect.poll(async () => (await waiting(TEST_USER.id))[0]?.refused).toBe("documentService:notFound");

    server.noEntry = false;
    await retryWaiting(device.db, { id });
    expect(store.documents.find((one) => one.id === id)?.deletedAt).toBeNull();
    expect(await ready(id)).toEqual([{ id }]);
  });

  test("an Undo asks the server by itself, and one it refuses keeps the file and its refusal until a retry", async () => {
    const { device, store, server, ready } = await start();
    const id = await addOffline(device, { kind: "other" }, "Fictional scan");
    online = true;
    server.holdRows = true;
    await drainOutbox(device.db, device.user.id);
    const removed = await discardWaiting(id);
    await drainOutbox(device.db, device.user.id);
    server.holdRows = false;
    await device.sync(documentRows(store, ROLE));

    server.refuseRestore = true;
    await rewait(removed!);
    await expect.poll(() => probe()?.waiting).toBe("Fictional scan:documentService:notAllowed");
    expect(server.restores).toBe(1);
    await drainOutbox(device.db, device.user.id);
    await drainOutbox(device.db, device.user.id);
    expect(server.restores).toBe(1);
    expect((await waiting(TEST_USER.id)).map((entry) => entry.refused)).toEqual([
      "documentService:notAllowed",
    ]);

    server.refuseRestore = false;
    expect(await retryWaiting(device.db, { id })).toBe(false);
    expect(await ready(id)).toEqual([{ id }]);
    expect(store.documents.find((one) => one.id === id)?.deletedAt).toBeNull();
  });

  test("the files of an undone save go with an entry the server let go, and upload to one it kept", async () => {
    const { device, server, ready } = await start();
    const id = await addOffline(device, { kind: "other" }, "Fictional scan");
    await undoWaiting([id]);
    online = true;
    await drainOutbox(device.db, device.user.id);
    expect(await ready(id)).toEqual([{ id }]);

    const gone = await addOffline(device, { kind: "other" }, "Fictional last page");
    await undoWaiting([gone]);
    online = true;
    server.noEntry = true;
    await drainOutbox(device.db, device.user.id);
    expect(await waitingIds()).toEqual([]);
  });

  test("a refusal stays with its code; removing it has Undo", async () => {
    const { device, store } = await start();
    const id = await addOffline(device, { kind: "other" }, "Fictional scan");
    online = true;

    // The group's storage fills up before it's back online.
    const archive = await sealDocument(store, { kind: "other", name: "Fictional archive" });
    store.documents.push({ ...archive, fileBytes: GROUP_STORAGE_LIMIT });
    await drainOutbox(device.db, device.user.id);
    expect((await waiting(TEST_USER.id)).map((entry) => entry.refused)).toEqual([
      "documentService:groupFull",
    ]);
    await expect.poll(() => probe()?.waiting).toBe("Fictional scan:documentService:groupFull");

    const removed = await discardWaiting(id);
    await expect.poll(() => probe()?.waiting).toBe("");
    expect(removed && (await rewait(removed))).toBe(true);
    await expect.poll(() => probe()?.waiting).toBe("Fictional scan:documentService:groupFull");
  });

  // Sign-out and a session ended elsewhere close the database under a drain.
  // Each read of it that a drain makes, by where the file has got to.
  test.each([
    { read: "whether its note is sent", begun: 0, confirmed: false },
    { read: "whether the note a server didn't find is sent", begun: 1, confirmed: false },
    { read: "whether its confirmed row arrived", begun: 1, confirmed: true },
  ])(
    "a database closed as a drain reads $read: nothing said, the file kept, the next sign-in's drain runs (B-2167)",
    async ({ read, begun, confirmed }) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const warnings = () => warn.mock.calls.filter(([said]) => String(said).startsWith("Outbox:"));
      let signedInAgain: Device["db"] | undefined;
      const reads: (() => void)[] = [];
      try {
        const { device, server, begins } = await start();
        const { powersync } = device.db;
        server.holdRows = true;
        server.noEntry = begun === 1 && !confirmed;
        const first = await addOffline(device, { entryId: newId() }, "Fictional wound photo");
        const second = await addOffline(device, { kind: "other" }, "Fictional bill");
        online = true;
        const listening = new Set<object>();
        const registerListener = powersync.registerListener.bind(powersync);
        // The drain's own: it alone listens for the close. The screen's queries listen for other things, when they like.
        vi.spyOn(powersync, "registerListener").mockImplementation((listener) => {
          const unlisten = registerListener(listener);
          if (!("closing" in listener)) return unlisten;
          listening.add(listener);
          return () => {
            listening.delete(listener);
            unlisten();
          };
        });
        // The read under test waits here, then fails as a closed database's does (or, past the server's
        // "not found", still answers: the note isn't on its way); those before it answer.
        const closedError = () => new Error("Client has already been closed");
        const held = () =>
          powersync.closed
            ? Promise.reject(closedError())
            : new Promise<never>((resolve, reject) => {
                reads.push(() => (server.noEntry ? resolve({ waits: 0 } as never) : reject(closedError())));
              });
        // Only the drain's reads: the screen's own go through, however late they come.
        const get = powersync.get.bind(powersync);
        const getAll = powersync.getAll.bind(powersync);
        let asked = 0;
        if (confirmed)
          vi.spyOn(powersync, "getAll").mockImplementation((sql, params) =>
            sql === "SELECT id FROM recipient_document WHERE id = ?" ? held() : getAll(sql, params),
          );
        else
          vi.spyOn(powersync, "get").mockImplementation((sql, params) =>
            !sql.includes("ps_crud") || asked++ < begun ? get(sql, params) : held(),
          );

        const drained = drainOutbox(device.db, TEST_USER.id);
        // Asked again meanwhile, as PowerSync's status changes.
        await expect.poll(() => reads.length).toBe(1);
        const queued = drainOutbox(device.db, TEST_USER.id);
        await powersync.close();
        signedInAgain = await openTestDatabase(TEST_USER.id);
        const next = drainOutbox(signedInAgain, TEST_USER.id);
        const before = [...begins];
        reads[0]?.();
        server.noEntry = false;
        await drained;
        await queued;
        expect(before, read).toEqual(begun ? [first] : []);
        await next;

        expect(warnings()).toEqual([]);
        expect(listening.size).toBe(0);
        expect(begins).toEqual(confirmed ? [first, second] : [...before, first, second]);
        expect((await waiting(TEST_USER.id)).map((e) => [e.id, e.refused, !!e.confirmed])).toEqual([
          [first, undefined, true],
          [second, undefined, true],
        ]);
      } finally {
        // A failure above leaves no drain waiting: it holds the lock the next test's drain takes.
        for (const answer of reads) answer();
        warn.mockRestore();
        await signedInAgain?.powersync.close();
      }
    },
  );

  test("a read failing while the database is open still warns", async () => {
    const { device } = await start();
    await addOffline(device, { entryId: newId() }, "Fictional wound photo");
    online = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(device.db.powersync, "get").mockRejectedValue(new Error("Fictional disk fault"));
    await drainOutbox(device.db, TEST_USER.id);
    const said = warn.mock.calls.map(([text]) => String(text)).filter((text) => text.startsWith("Outbox:"));
    warn.mockRestore();
    expect(said).toHaveLength(1);
  });
});
