import type { StreamFigures } from "./streamRecord";
import type { SyncSteps } from "./syncTurn";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSyncStall, RECONNECT_HIDDEN_MS, TurnLostError } from "./syncStall";
import {
  ANSWER_WITHIN_MS,
  ASK_AFTER_MS,
  ASK_AGAIN_MS,
  CHECK_EVERY_MS,
  FINISH_UPLOAD_MS,
  guardSyncSteps,
  hasGivenUpTurn,
  keepOwnStatus,
  QUIET_AFTER_MS,
  REST_AFTER_MS,
  STALLED_AFTER_MS,
  startUpload,
  uploadTurn,
  watchSyncLocks,
  watchTurnOf,
} from "./syncTurn";

// Pages of one phone, each with its own `navigator.locks` over one table of
// locks, one broadcast channel, and a database that asks for PowerSync's two
// locks as `AbstractStreamingSyncImplementation` does.

const STREAM = "streaming-sync-sync-caretook.sqlite";
const UPLOAD = "streaming-sync-crud-caretook.sqlite";

type LockCallback = (lock: Lock) => unknown;
type Holder = { by: string; break: () => void };
type Waiter = { by: string; run: () => void };

/** The browser's locks: exclusive, queued, with `signal` and `steal` as browsers have them. */
const lockTable = () => {
  const held = new Map<string, Holder>();
  const queues = new Map<string, Waiter[]>();
  const next = (name: string) => queues.get(name)?.shift()?.run();
  /** What reaches a page: kept until it wakes while it sleeps. */
  const asleep = new Map<string, (() => void)[]>();
  const tell = (by: string, news: () => void) => {
    const kept = asleep.get(by);
    if (kept) kept.push(news);
    else news();
  };
  const managerOf = (by: string) =>
    ({
      request: (name: string, ...rest: [LockOptions, LockCallback] | [LockCallback]) =>
        new Promise((resolve, reject) => {
          const [options, callback] = rest.length === 1 ? [{}, rest[0]] : rest;
          if (options.steal && options.signal) return reject(new DOMException("Both", "NotSupportedError"));
          if (options.signal?.aborted) return reject(options.signal.reason as Error);
          const run = () => {
            const mine: Holder = {
              by,
              break: () => tell(by, () => reject(new DOMException("Stolen", "AbortError"))),
            };
            held.set(name, mine);
            Promise.resolve()
              .then(() => callback({ name, mode: "exclusive" }))
              .then(resolve, reject)
              .finally(() => {
                if (held.get(name) !== mine) return;
                held.delete(name);
                next(name);
              });
          };
          const holder = held.get(name);
          if (options.steal) {
            run();
            holder?.break();
          } else if (!holder) run();
          else {
            const waiter = { by, run };
            const queue = queues.get(name) ?? [];
            queues.set(name, [...queue, waiter]);
            options.signal?.addEventListener("abort", () => {
              queues.set(name, queues.get(name)?.filter((w) => w !== waiter) ?? []);
              reject(options.signal?.reason as Error);
            });
          }
        }),
      query: () =>
        Promise.resolve({ held: [...held].map(([name, holder]) => ({ name, clientId: holder.by })) }),
    }) as unknown as LockManager;
  return {
    managerOf,
    holder: (name: string) => held.get(name)?.by ?? null,
    sleep: (by: string) => void asleep.set(by, []),
    tell,
    /** Awake again: it hears everything kept for it, the latest first with `latestFirst`. */
    wake: async (by: string, latestFirst: boolean) => {
      const kept = asleep.get(by) ?? [];
      asleep.delete(by);
      for (const news of latestFirst ? kept.reverse() : kept) {
        news();
        for (let i = 0; i < 20; i++) await Promise.resolve();
      }
    },
  };
};

let table: ReturnType<typeof lockTable>;
let channels: Set<{ name: string; onmessage: ((e: MessageEvent) => void) | null }>;
let posted: unknown[];
let stops: (() => void)[];

const abortion = (signal: AbortSignal) =>
  new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve()));

const openPage = (
  name: string,
  { visible = true, shared = false, uploading = false, hasSynced = true, waiting = 0 } = {},
) => {
  const locks = table.managerOf(name);
  watchSyncLocks(locks);
  const stall = createSyncStall();
  const target = new EventTarget();
  const state = {
    visible,
    online: true,
    uploads: 0,
    uploading: uploading ? new Promise<void>(() => undefined) : null,
    /** The changes waiting to be sent: with some, a hidden page syncs on. */
    waiting,
    /** The file is someone else's by now. */
    theirs: false,
    /** The step of the sync in hand. */
    inHand: Promise.resolve("") as Promise<unknown>,
  };
  const status = { connected: false, hasSynced };
  const figures: StreamFigures = {
    pieces: 0,
    readingSince: null,
  };
  const statusListeners = new Set<(status: { connected: boolean }) => void>();
  const setConnected = (connected: boolean) => {
    status.connected = connected;
    for (const listener of statusListeners) listener({ connected });
  };

  let connection: { controller: AbortController; done: Promise<unknown> } | null = null;
  const disconnect = vi.fn(async () => {
    connection?.controller.abort(new Error("disconnected"));
    await connection?.done;
    connection = null;
  });
  const upload = async () => {
    const turn = startUpload(locks)!;
    state.uploads += 1;
    await Promise.race([state.uploading, abortion(turn)]);
  };
  const connect = async () => {
    await disconnect();
    if (shared) return setConnected(true);
    const controller = new AbortController();
    const { signal } = controller;
    const uploads = locks.request(UPLOAD, { signal }, async () => {
      while (state.uploading && !signal.aborted && !uploadTurn(locks)!.aborted) await upload();
    });
    const stream = locks.request(STREAM, { signal }, async () => {
      setConnected(true);
      figures.readingSince = Date.now();
      await abortion(signal);
      await state.inHand;
      figures.readingSince = null;
      setConnected(false);
    });
    connection = { controller, done: Promise.allSettled([uploads, stream]) };
  };
  const reconnect = vi.fn(() => (hasGivenUpTurn(locks) ? Promise.resolve() : connect()));

  const transactions: string[] = [];
  const steps: SyncSteps = {
    writeTransaction: (run) => run(null as never),
    control(step) {
      return this.writeTransaction(() => Promise.resolve(String(transactions.push(step))));
    },
  };
  guardSyncSteps(steps, locks);

  const channel = {
    onmessage: null as ((e: MessageEvent) => void) | null,
    name,
    postMessage: (data: unknown) => {
      posted.push(data);
      for (const other of channels)
        if (other !== channel)
          queueMicrotask(() => table.tell(other.name, () => other.onmessage?.({ data } as MessageEvent)));
    },
    close: () => void channels.delete(channel),
  };
  channels.add(channel);
  const start = () => {
    const stop = watchTurnOf({
      db: {
        powersync: {
          currentStatus: status,
          registerListener: ({ statusChanged }) => {
            statusListeners.add(statusChanged);
            return () => statusListeners.delete(statusChanged);
          },
          disconnect,
        },
        reconnect,
        // Never answered while the page sleeps.
        waiting: () => new Promise((resolve) => table.tell(name, () => resolve(state.waiting))),
      },
      isTheirs: () => state.theirs,
      page: {
        get visibilityState() {
          return state.visible ? ("visible" as const) : ("hidden" as const);
        },
        addEventListener: target.addEventListener.bind(target),
        removeEventListener: target.removeEventListener.bind(target),
      },
      network: {
        onLine: () => state.online,
        addEventListener: target.addEventListener.bind(target),
        removeEventListener: target.removeEventListener.bind(target),
      },
      channel,
      locks,
      stream: () => figures,
      stall,
    });
    stops.push(stop);
    return stop;
  };
  const stop = start();
  const show = (shown: boolean) => {
    state.visible = shown;
    target.dispatchEvent(new Event("visibilitychange"));
  };
  void connect();
  return {
    state,
    transactions,
    /** A line comes in; resolves to how its step ended. */
    receive: (step = "line_binary") => {
      const ended = steps.control(step, null as never).then(
        () => "saved",
        (e: unknown) => (e instanceof TurnLostError ? "refused" : e),
      );
      state.inHand = ended;
      return ended;
    },
    connect,
    /** A status change that says nothing new. */
    statusChange: () => setConnected(status.connected),
    status,
    figures,
    stall,
    stop,
    reconnect,
    disconnect,
    locks,
    uploadSignal: () => uploadTurn(locks)!,
    show,
    /** The phone puts the page to sleep: it's hidden, and hears and does nothing more. */
    sleep: () => {
      show(false);
      table.sleep(name);
    },
    wake: (latestFirst: boolean) => table.wake(name, latestFirst),
    goOffline: () => {
      state.online = false;
      target.dispatchEvent(new Event("offline"));
    },
    data: () => {
      figures.pieces += 1;
      figures.readingSince = Date.now();
      setConnected(status.connected);
    },
  };
};

const wait = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
/** A page with an upload in hand (or waiting for its lock) that never gets its answer. */
const uploadingPage = async (name: string, options?: Parameters<typeof openPage>[1]) => {
  const page = openPage(name, { ...options, uploading: true });
  await wait();
  return page;
};
const asks = () => posted.filter((m) => (m as { type: string }).type === "ask").length;

beforeEach(() => {
  vi.useFakeTimers();
  table = lockTable();
  channels = new Set();
  posted = [];
  stops = [];
});
afterEach(() => {
  for (const stop of stops) stop();
  vi.useRealTimers();
});

describe("the page in front asks for the sync", () => {
  it("a hidden page lets go, and the page in front gets it", async () => {
    const back = openPage("back", { visible: false });
    await wait();
    openPage("front");
    await wait(ASK_AFTER_MS - 1);
    expect(table.holder(STREAM)).toBe("back");
    await wait(1);
    expect(table.holder(STREAM)).toBe("front");
    expect(back.disconnect).toHaveBeenCalled();
  });

  it("takes both locks from a page that doesn't answer, after 2 s", async () => {
    const back = await uploadingPage("back");
    back.sleep();
    await uploadingPage("front");
    await wait(ASK_AFTER_MS + ANSWER_WITHIN_MS - 1);
    expect([STREAM, UPLOAD].map(table.holder)).toEqual(["back", "back"]);
    await wait(1);
    expect([STREAM, UPLOAD].map(table.holder)).toEqual(["front", "front"]);
  });

  it("a page in front keeps it, however often it's asked", async () => {
    const one = openPage("one");
    await wait();
    openPage("other");
    await wait(ASK_AFTER_MS + 3 * ASK_AGAIN_MS);
    expect(asks()).toBe(4);
    expect(table.holder(STREAM)).toBe("one");
    expect(one.disconnect).toHaveBeenCalledOnce();
  });

  it("a hidden page with only the upload's lock lets go of it", async () => {
    const front = openPage("front");
    await wait();
    await uploadingPage("back", { visible: false });
    expect([STREAM, UPLOAD].map(table.holder)).toEqual(["front", "back"]);
    front.state.uploading = new Promise(() => undefined);
    void front.reconnect();
    await wait(ASK_AFTER_MS + FINISH_UPLOAD_MS);
    expect([STREAM, UPLOAD].map(table.holder)).toEqual(["front", "front"]);
  });

  it("a page shown again while it waits asks at once, and a page that only waited behind it stays out", async () => {
    openPage("holder", { visible: false, waiting: 1 });
    await wait();
    openPage("waiter", { visible: false, waiting: 1 });
    const front = openPage("front", { visible: false, waiting: 1 });
    await wait(60_000);
    expect(asks()).toBe(0);
    front.show(true);
    await wait();
    expect(asks()).toBe(1);
    expect(table.holder(STREAM)).toBe("front");
  });

  it("two pages in front of a silent holder settle on one", async () => {
    const holder = openPage("holder");
    await wait();
    holder.sleep();
    const pages = [openPage("one"), openPage("two")];
    await wait(ASK_AFTER_MS + ANSWER_WITHIN_MS + ASK_AFTER_MS);
    const settled = table.holder(STREAM);
    expect(["one", "two"]).toContain(settled);
    const reconnects = () => pages.map((p) => p.reconnect.mock.calls.length);
    const before = reconnects();
    await wait(3 * ASK_AGAIN_MS);
    expect(table.holder(STREAM)).toBe(settled);
    expect(reconnects()).toEqual(before);
  });

  it("hiding the asker cancels its ask", async () => {
    const holder = openPage("holder");
    await wait();
    holder.sleep();
    const front = openPage("front");
    await wait(ASK_AFTER_MS);
    expect(asks()).toBe(1);
    front.show(false);
    await wait(60_000);
    expect(table.holder(STREAM)).toBe("holder");
    expect(asks()).toBe(1);
  });

  it("a page that requests neither lock (a shared worker syncs) posts nothing and reconnects nothing", async () => {
    const page = openPage("page", { shared: true });
    page.figures.readingSince = Date.now();
    await wait(2 * QUIET_AFTER_MS);
    page.show(false);
    page.show(true);
    await wait(QUIET_AFTER_MS);
    expect(posted).toEqual([]);
    expect(page.reconnect).not.toHaveBeenCalled();
  });

  it("stopped, it leaves no timer", async () => {
    const holder = openPage("holder");
    await wait();
    holder.sleep();
    const front = openPage("front");
    await wait(ASK_AFTER_MS + ANSWER_WITHIN_MS);
    holder.stop();
    front.stop();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("a page that lost the sync", () => {
  it.each([
    ["the ask before the loss", false],
    ["the loss before the ask", true],
  ])("awake and hearing %s, sends nothing, and joins again only when shown", async (_order, latestFirst) => {
    const back = await uploadingPage("back", { visible: false });
    const turn = back.uploadSignal();
    back.sleep();
    const front = await uploadingPage("front");
    await wait(ASK_AFTER_MS + ANSWER_WITHIN_MS);
    expect([STREAM, UPLOAD].map(table.holder)).toEqual(["front", "front"]);
    const { uploads } = back.state;
    await back.wake(latestFirst);
    expect(turn.aborted).toBe(true);
    expect(back.status.connected).toBe(false);
    // The first sync's recovery.
    void back.reconnect();
    await wait(60_000);
    expect(table.holder(STREAM)).toBe("front");
    expect(back.state.uploads).toBe(uploads);

    front.show(false);
    back.show(true);
    await wait(ASK_AFTER_MS + FINISH_UPLOAD_MS);
    expect([STREAM, UPLOAD].map(table.holder)).toEqual(["back", "back"]);
    expect(back.uploadSignal().aborted).toBe(false);
    expect(back.state.uploads).toBeGreaterThan(uploads);
  });

  it("saves nothing it had received, though it hasn't heard of the loss, and may still stop", async () => {
    // Before its first sync is done nothing is held back, so the line gets as far as its transaction.
    const back = openPage("back", { hasSynced: false });
    await wait();
    const saved: string[] = [];
    const steps: SyncSteps = {
      writeTransaction: (run) => run(null as never),
      control(step) {
        return this.writeTransaction(() => Promise.resolve(String(saved.push(step))));
      },
    };
    guardSyncSteps(steps, back.locks);
    const step = (name: string) => steps.control(name, null as never);
    await step("line_binary");
    expect(saved).toEqual(["line_binary"]);

    back.sleep();
    openPage("front");
    await wait(ASK_AFTER_MS + ANSWER_WITHIN_MS);
    expect(table.holder(STREAM)).toBe("front");
    await expect(step("line_binary")).rejects.toThrow(TurnLostError);
    await step("stop");
    expect(saved).toEqual(["line_binary", "stop"]);
  });

  it("saves on, and warns once, while the browser can't say whose the lock is; asks again at each step", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const locks = table.managerOf("page");
    const unknown = new Error("can't say");
    const query = vi.spyOn(locks, "query").mockRejectedValue(unknown);
    const steps: SyncSteps = {
      writeTransaction: (run) => run(null as never),
      control() {
        return this.writeTransaction(() => Promise.resolve("saved"));
      },
    };
    guardSyncSteps(steps, locks);
    const step = () => steps.control("line_binary", null as never);
    expect([await step(), await step()]).toEqual(["saved", "saved"]);
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.any(String), unknown);
    // It can again, and this page has no lock.
    query.mockRestore();
    await expect(step()).rejects.toThrow(TurnLostError);
    warn.mockRestore();
  });

  it("letting go gives an upload in hand 2 s, then cuts it off", async () => {
    const back = await uploadingPage("back", { visible: false });
    const turn = back.uploadSignal();
    await uploadingPage("front");
    await wait(ASK_AFTER_MS + FINISH_UPLOAD_MS - 1);
    expect(turn.aborted).toBe(false);
    expect([STREAM, UPLOAD].map(table.holder)).toEqual(["front", "back"]);
    await wait(1);
    expect(turn.aborted).toBe(true);
    expect(table.holder(UPLOAD)).toBe("front");
  });
});

describe("a page in the background", () => {
  const held = () => [STREAM, UPLOAD].map(table.holder);
  /** A page that syncs, then hidden, with a line come in. */
  const hiddenPage = async (options?: Parameters<typeof openPage>[1]) => {
    const page = await uploadingPage("page", options);
    page.show(false);
    const ended = vi.fn();
    void page.receive().then(ended);
    await wait();
    return { page, ended };
  };

  it("saves nothing more that comes in, and after 5 s lets go of both locks, the line refused", async () => {
    const { page, ended } = await hiddenPage();
    page.state.uploading = null;
    await wait(REST_AFTER_MS - 1);
    expect(ended).not.toHaveBeenCalled();
    expect(page.transactions).toEqual([]);
    expect(held()).toEqual(["page", "page"]);
    await wait(1);
    expect(ended).toHaveBeenCalledExactlyOnceWith("refused");
    await wait(FINISH_UPLOAD_MS);
    expect(held()).toEqual([null, null]);
    expect(page.transactions).toEqual([]);
  });

  it("may stop the sync meanwhile", async () => {
    const { page } = await hiddenPage();
    expect(await page.receive("stop")).toBe("saved");
    expect(page.transactions).toEqual(["stop"]);
  });

  it("with changes waiting syncs on, and lets go 5 s after a later status change finds none", async () => {
    const page = openPage("page");
    await wait();
    page.state.waiting = 1;
    page.show(false);
    const line = page.receive();
    await wait(REST_AFTER_MS);
    expect(await line).toBe("saved");
    await wait(10 * REST_AFTER_MS);
    expect(table.holder(STREAM)).toBe("page");
    // Still one waiting at the next look too.
    page.statusChange();
    await wait(REST_AFTER_MS);
    expect(table.holder(STREAM)).toBe("page");
    page.state.waiting = 0;
    page.statusChange();
    expect(await page.receive()).toBe("saved");
    await wait(REST_AFTER_MS - 1);
    expect(table.holder(STREAM)).toBe("page");
    await wait(1);
    expect(table.holder(STREAM)).toBeNull();
  });

  it("shown within 5 s, saves the line and keeps its connection", async () => {
    const { page, ended } = await hiddenPage();
    await wait(REST_AFTER_MS - 1);
    page.show(true);
    await wait(REST_AFTER_MS);
    expect(ended).toHaveBeenCalledExactlyOnceWith("saved");
    expect(page.reconnect).not.toHaveBeenCalled();
    expect(table.holder(STREAM)).toBe("page");
  });

  describe("hidden while two steps wait for the file, past their first look", () => {
    const waitingSteps = async () => {
      const page = await uploadingPage("page");
      const saved: string[] = [];
      // The file's own lock: one transaction at a time.
      let last: Promise<unknown> = Promise.resolve();
      const steps: SyncSteps = {
        writeTransaction: (run) => {
          const done = last.then(() => run(null as never));
          last = done.catch(() => undefined);
          return done;
        },
        control(step) {
          return this.writeTransaction(() => Promise.resolve(String(saved.push(step))));
        },
      };
      let free: () => void = () => undefined;
      void steps.writeTransaction(() => new Promise<void>((resolve) => (free = resolve)));
      guardSyncSteps(steps, page.locks);
      const ends: string[] = [];
      for (const step of ["one", "two"])
        steps.control(step, null as never).then(
          () => ends.push("saved"),
          (e: unknown) => ends.push(e instanceof TurnLostError ? "refused" : String(e)),
        );
      await wait();
      page.show(false);
      free();
      await wait();
      expect(saved).toEqual([]);
      // Someone else's transaction gets the file.
      await expect(steps.writeTransaction(() => Promise.resolve("free"))).resolves.toBe("free");
      return { page, saved, ends };
    };

    it("saves neither and frees the file; shown again, each is saved once, in order", async () => {
      const { page, saved, ends } = await waitingSteps();
      await wait(REST_AFTER_MS - 1);
      expect(saved).toEqual([]);
      page.show(true);
      await wait();
      expect(saved).toEqual(["one", "two"]);
      expect(ends).toEqual(["saved", "saved"]);
    });

    it("refuses both once the page lets the sync go", async () => {
      const { saved, ends } = await waitingSteps();
      await wait(REST_AFTER_MS);
      expect(ends).toEqual(["refused", "refused"]);
      expect(saved).toEqual([]);
    });
  });

  it("shown later, connects again, once", async () => {
    const page = openPage("page");
    await wait();
    page.show(false);
    await wait(60_000);
    expect(table.holder(STREAM)).toBeNull();
    page.show(true);
    await wait(REST_AFTER_MS);
    expect(page.reconnect).toHaveBeenCalledOnce();
    expect(table.holder(STREAM)).toBe("page");
    expect(await page.receive()).toBe("saved");
  });

  it("asked by a page in front, lets go at once, the line refused", async () => {
    const { ended } = await hiddenPage();
    openPage("front");
    await wait(ASK_AFTER_MS);
    expect(ended).toHaveBeenCalledExactlyOnceWith("refused");
    expect(table.holder(STREAM)).toBe("front");
  });

  it("hidden between two tries to connect, rests once it has a lock again", async () => {
    const page = openPage("page");
    await wait();
    await page.disconnect();
    page.show(false);
    await wait(REST_AFTER_MS);
    expect(hasGivenUpTurn(page.locks)).toBe(false);
    void page.connect();
    await wait();
    const line = page.receive();
    await wait(REST_AFTER_MS);
    expect(await line).toBe("refused");
    expect(table.holder(STREAM)).toBeNull();
  });

  it("hidden before the watch starts, rests", async () => {
    const { page, ended } = await hiddenPage({ visible: false });
    await wait(REST_AFTER_MS + FINISH_UPLOAD_MS);
    expect(ended).toHaveBeenCalledExactlyOnceWith("refused");
    expect(held()).toEqual([null, null]);
    expect(page.transactions).toEqual([]);
  });

  it("goes on with a first sync, and rests once that is done", async () => {
    const page = openPage("page", { hasSynced: false });
    await wait();
    page.show(false);
    await wait(10 * REST_AFTER_MS);
    expect(await page.receive()).toBe("saved");
    page.status.hasSynced = true;
    page.statusChange();
    const line = page.receive();
    await wait(REST_AFTER_MS);
    expect(await line).toBe("refused");
    expect(table.holder(STREAM)).toBeNull();
  });

  it.each<[string, (page: ReturnType<typeof openPage>) => void]>([
    ["shown", (page) => page.show(true)],
    ["after 5 s", () => undefined],
    ["stopped", (page) => page.stop()],
  ])("refuses the line once the file is someone else's: %s", async (_end, end) => {
    const { page, ended } = await hiddenPage();
    page.state.theirs = true;
    end(page);
    await wait(REST_AFTER_MS);
    expect(ended).toHaveBeenCalledExactlyOnceWith("refused");
    expect(page.transactions).toEqual([]);
  });

  it("that requests neither lock (a shared worker syncs) keeps its connection", async () => {
    const page = openPage("page", { shared: true });
    await wait();
    page.show(false);
    page.statusChange();
    await wait(10 * REST_AFTER_MS);
    expect(hasGivenUpTurn(page.locks)).toBe(false);
    expect(page.disconnect).toHaveBeenCalledOnce();
  });

  it("stopped, it leaves no timer and no waiting line", async () => {
    const { page, ended } = await hiddenPage();
    page.stop();
    await wait();
    expect(ended).toHaveBeenCalledExactlyOnceWith("saved");
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("the status of the page that syncs", () => {
  /** A connection as PowerSync makes one: its own status comes as a core, or as its core with a state. */
  const syncOf = (page: ReturnType<typeof openPage>) => {
    const sync = {
      syncStatus: { core: { connected: true } as object, jsState: {} as unknown },
      updateSyncStatus(core: unknown, jsState?: unknown) {
        this.syncStatus = { core: core as object, jsState: jsState ?? this.syncStatus.jsState };
      },
    };
    const database = { generateSyncStreamImplementation: () => sync };
    keepOwnStatus(database, page.locks);
    return database.generateSyncStreamImplementation();
  };

  it("is its own, whatever another page says", async () => {
    const page = openPage("page");
    await wait();
    const sync = syncOf(page);
    sync.updateSyncStatus({ connected: false }, {});
    expect(sync.syncStatus.core).toEqual({ connected: true });
    sync.updateSyncStatus(sync.syncStatus.core, { uploading: true });
    expect(sync.syncStatus).toEqual({ core: { connected: true }, jsState: { uploading: true } });
    sync.updateSyncStatus({ connected: false });
    expect(sync.syncStatus.core).toEqual({ connected: false });
  });

  it("is what a page that doesn't sync shows", async () => {
    openPage("syncs");
    await wait();
    const page = openPage("page");
    await wait();
    const sync = syncOf(page);
    sync.updateSyncStatus({ connected: false }, {});
    expect(sync.syncStatus.core).toEqual({ connected: false });
  });
});

describe("a quiet connection", () => {
  it("is replaced when the page is shown again, though the page's timers stood still", async () => {
    const page = openPage("page");
    await wait();
    page.show(false);
    vi.setSystemTime(Date.now() + QUIET_AFTER_MS + 1);
    page.show(true);
    expect(page.reconnect).toHaveBeenCalledOnce();
    expect(page.stall.get()).toEqual({ reconnecting: true, stalled: false });
    await wait();
    expect(page.status.connected).toBe(true);
    expect(page.stall.get().reconnecting).toBe(false);
  });

  it("is replaced while the page is in front, at the next check past 45 s", async () => {
    const page = openPage("page");
    await wait(QUIET_AFTER_MS);
    expect(page.reconnect).not.toHaveBeenCalled();
    await wait(CHECK_EVERY_MS);
    expect(page.reconnect).toHaveBeenCalledOnce();
  });

  it("is replaced though the status says not connected, as a page that lost the sync tells the others", async () => {
    const page = openPage("page");
    await wait();
    page.status.connected = false;
    await wait(QUIET_AFTER_MS + CHECK_EVERY_MS);
    expect(page.reconnect).toHaveBeenCalledOnce();
  });

  it.each<[string, (page: ReturnType<typeof openPage>) => void, number]>([
    ["after 44 s", () => undefined, 44_000],
    ["before the first sync is done", (page) => (page.status.hasSynced = false), 60_000],
    ["offline", (page) => page.goOffline(), 60_000],
    ["while a piece is being saved", (page) => (page.figures.readingSince = null), 60_000],
  ])("is left alone %s", async (_name, set, ms) => {
    const page = openPage("page");
    await wait();
    set(page);
    page.show(false);
    vi.setSystemTime(Date.now() + ms);
    page.show(true);
    expect(page.reconnect).not.toHaveBeenCalled();
  });
});

describe("a stall", () => {
  const stalledPage = async () => {
    const page = openPage("page");
    await wait(QUIET_AFTER_MS + CHECK_EVERY_MS);
    expect(page.stall.get().stalled).toBe(false);
    await wait(QUIET_AFTER_MS + CHECK_EVERY_MS);
    return page;
  };

  it("shows when the connection is quiet again after a reconnect, until something comes in", async () => {
    const page = await stalledPage();
    expect(page.stall.get().stalled).toBe(true);
    page.data();
    expect(page.stall.get().stalled).toBe(false);
  });

  it("is passed on to a page in front that waits", async () => {
    const page = await stalledPage();
    const other = openPage("other");
    await wait(ASK_AFTER_MS);
    expect(other.stall.get().stalled).toBe(true);
    page.data();
    await wait(ASK_AGAIN_MS);
    expect(other.stall.get().stalled).toBe(false);
  });

  it("ends when the browser goes offline, and when the page is hidden", async () => {
    const page = await stalledPage();
    page.goOffline();
    expect(page.stall.get().stalled).toBe(false);
    await wait(2 * QUIET_AFTER_MS + 2 * CHECK_EVERY_MS);
    expect(page.stall.get().stalled).toBe(false);
  });

  it("shows when a lock taken doesn't come within 10 s", async () => {
    const holder = openPage("holder");
    await wait();
    holder.sleep();
    const front = openPage("front");
    // Its old connection never ends, so it never asks again.
    front.disconnect.mockImplementation(() => new Promise(() => undefined));
    await wait(ASK_AFTER_MS + ANSWER_WITHIN_MS + STALLED_AFTER_MS - 1);
    expect(front.stall.get().stalled).toBe(false);
    await wait(1);
    expect(front.stall.get().stalled).toBe(true);
  });
});

it("a reconnect is hidden for 5 s at most", async () => {
  const stall = createSyncStall();
  stall.startReconnect();
  await wait(RECONNECT_HIDDEN_MS - 1);
  expect(stall.get().reconnecting).toBe(true);
  await wait(1);
  expect(stall.get().reconnecting).toBe(false);
});
