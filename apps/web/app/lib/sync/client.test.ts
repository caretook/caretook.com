import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type * as StreamRecord from "./streamRecord";
import type * as SyncTurn from "./syncTurn";

import { clear, closeKept, open, TOKEN_ANSWER_MS } from "./client";
import { closeSync, openSync } from "./index";
import { fetchSqlite } from "./sqliteFile";
import { inTurn } from "../auth/deviceTurn";
import { NETWORK_ANSWER_MS } from "../auth/sessionRules";

// The module registers its back/forward cache handler on `window` as it loads.
vi.hoisted(() => vi.stubGlobal("window", {}));

// PowerSync is faked: `open` only needs init, disconnectAndClear and connect.
// `close`, `disconnect` and `execute` (the wipe's VACUUM) for `openSync` and `closeSync`.
const disconnectAndClear = vi.fn(() => Promise.resolve());
const closed = vi.fn(() => Promise.resolve());
const connected = vi.fn((_connector: unknown) => Promise.resolve());
const vacuumed = vi.fn((_sql: string) => Promise.resolve());
vi.mock("@powersync/web", () => ({
  PowerSyncDatabase: class {
    init = () => Promise.resolve();
    disconnectAndClear = disconnectAndClear;
    connect = connected;
    disconnect = () => Promise.resolve();
    close = closed;
    execute = vacuumed;
  },
}));
vi.mock("../search/search.sync", () => ({
  startSearchIndex: () => Promise.resolve(),
  stopSearchIndex: () => Promise.resolve(),
}));
vi.mock("@powersync/drizzle-driver", () => ({
  DrizzleAppSchema: class {},
  wrapPowerSyncWithDrizzle: () => ({}),
}));
vi.mock("./schema", () => ({ drizzleSchema: {}, powerSyncSchema: {} }));
// The page's lock watching, which the module starts as it loads, on the web only.
const lockWatch = vi.hoisted(() => ({ cached: vi.fn(), locks: vi.fn() }));
/** What `open` sets up on a page that syncs: the stream's record, and the web's two turn guards. */
const guards = vi.hoisted(() => ({ record: vi.fn(), steps: vi.fn(), status: vi.fn() }));
vi.mock("./streamRecord", async (original) => ({
  ...(await original<typeof StreamRecord>()),
  recordStream: guards.record,
}));
vi.mock("./pageCache", () => ({ releaseSyncLocksWhenCached: lockWatch.cached }));
vi.mock("./syncTurn", async (original) => ({
  ...(await original<typeof SyncTurn>()),
  watchSyncLocks: lockWatch.locks,
  guardSyncSteps: guards.steps,
  keepOwnStatus: guards.status,
}));
// The native SDK's class, faked like the web's: each instance says which it is.
const opened = vi.hoisted(() => ({ classes: [] as string[] }));
/** What the phone's database was asked as it was wiped, in order, and its checkpoint's answers. */
const phone = vi.hoisted(() => ({ asked: [] as string[], checkpoint: vi.fn() }));
vi.mock("@powersync/capacitor", () => ({
  PowerSyncDatabase: class {
    constructor() {
      opened.classes.push("native");
    }
    init = () => Promise.resolve();
    disconnectAndClear = () => Promise.resolve();
    connect = () => Promise.resolve();
    disconnect = () => Promise.resolve();
    close = () => Promise.resolve(void phone.asked.push("close"));
    execute = (sql: string) => Promise.resolve(void phone.asked.push(sql));
    readLock = (run: () => unknown) => run();
    writeLock = (run: (tx: unknown) => unknown) =>
      run({
        get: (sql: string) => {
          phone.asked.push(sql);
          return phone.checkpoint() as unknown;
        },
      });
  },
}));
// The app's lifecycle: the listeners, called by the test.
const lifecycle = vi.hoisted(() => ({ resume: [] as (() => void)[], pause: [] as (() => void)[] }));
vi.mock("../native/platform", () => ({
  onResume: (fn: () => void) => {
    lifecycle.resume.push(fn);
    return () => lifecycle.resume.splice(lifecycle.resume.indexOf(fn), 1);
  },
  onPause: (fn: () => void) => {
    lifecycle.pause.push(fn);
    return () => lifecycle.pause.splice(lifecycle.pause.indexOf(fn), 1);
  },
}));
const indexDropped = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("../search/searchTables.sync", () => ({ dropSearchTables: indexDropped }));
const askToken = vi.hoisted(() =>
  vi.fn<(path: string, options: { signal: AbortSignal }) => Promise<unknown>>(),
);
vi.mock("../auth/auth-client", () => ({ authClient: { $fetch: askToken } }));
vi.mock("../core/rpc", () => ({ rpc: {} }));
// The forget list clears the recent actions, whose toasts' React Aria queue can't load on the stubbed `window`.
vi.mock("../../components/ui/toastQueue", () => ({ toast: () => "", dismissToast: () => undefined }));

/** A localStorage stand-in: a Map, with `Object.keys` listing its keys as the real one does. */
const memoryStorage = () => {
  const items: Record<string, string> = {};
  return new Proxy(
    {
      getItem: (key: string) => (key in items ? items[key]! : null),
      setItem: (key: string, value: string) => {
        items[key] = String(value);
      },
      removeItem: (key: string) => {
        delete items[key];
      },
    },
    {
      ownKeys: () => Object.keys(items),
      getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
    },
  );
};

/** One key per entry on the forget list, as user u1 leaves them in group g1. */
const PREVIOUS_USER_KEYS = [
  "caretook:settings:u1",
  "caretook:settings-pending:u1",
  "caretook:calendar:u1:g1",
  "caretook:calendar-pending:u1:g1",
  "caretook:lastGroup:u1",
  "caretook:recentSearches:u1",
  "caretook:recentLines:u1:g1",
  "caretook:quickEntryTips:u1",
  "caretook:easyMode:u1:g1",
];

const storedKeys = () => Object.keys(localStorage);

describe("open: the device's owner", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", memoryStorage());
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    disconnectAndClear.mockClear();
    localStorage.setItem("caretook:sync-owner", "u1");
    for (const key of PREVIOUS_USER_KEYS) localStorage.setItem(key, "fictional");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("forgets the previous user's keys, and clears the database, when someone else signs in", async () => {
    await open("u2");
    expect(storedKeys().filter((key) => PREVIOUS_USER_KEYS.includes(key))).toEqual([]);
    expect(disconnectAndClear).toHaveBeenCalledOnce();
    expect(localStorage.getItem("caretook:sync-owner")).toBe("u2");
  });

  it("with no owner left (a wipe), spares only the opener's own pending changes and clears their mark", async () => {
    localStorage.removeItem("caretook:sync-owner");
    localStorage.setItem("caretook:pending-kept", "1000");
    // One id that starts another's isn't its owner.
    for (const key of ["settings-pending:u12", "avatar-pending:u12", "calendar-pending:u12:g1"])
      localStorage.setItem(`caretook:${key}`, "fictional");
    await open("u1");
    expect(storedKeys().sort()).toEqual([
      "caretook:calendar-pending:u1:g1",
      "caretook:settings-pending:u1",
      "caretook:sync-owner",
    ]);
    expect(disconnectAndClear).toHaveBeenCalledOnce();
  });

  it("clears the mark when the owner's database opens again", async () => {
    localStorage.setItem("caretook:pending-kept", "1000");
    await open("u1");
    expect(localStorage.getItem("caretook:pending-kept")).toBeNull();
    expect(storedKeys()).toEqual(expect.arrayContaining(PREVIOUS_USER_KEYS));
  });

  it("keeps the session's own keys when someone else signs in", async () => {
    localStorage.setItem("caretook:session-user", JSON.stringify({ id: "u2" }));
    await open("u2");
    expect(localStorage.getItem("caretook:session-user")).not.toBeNull();
  });

  it("keeps everything when the same user opens it again", async () => {
    await open("u1");
    expect(storedKeys()).toEqual(expect.arrayContaining(PREVIOUS_USER_KEYS));
    expect(disconnectAndClear).not.toHaveBeenCalled();
  });
});

describe("open: wiping the previous person's copy", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", memoryStorage());
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubEnv("VITE_POWERSYNC_URL", "https://sync.example.com");
    localStorage.setItem("caretook:sync-owner", "u1");
    for (const f of [connected, disconnectAndClear]) f.mockClear();
  });
  afterEach(() => {
    disconnectAndClear.mockImplementation(() => Promise.resolve());
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("takes the running sync over first, with the file nobody's meanwhile", async () => {
    const during: unknown[] = [];
    disconnectAndClear.mockImplementation(() => {
      during.push(localStorage.getItem("caretook:sync-owner"), connected.mock.calls.length);
      return Promise.resolve();
    });
    await open("u2");
    expect(during).toEqual(["leaving:u1", 1]);
    expect(localStorage.getItem("caretook:sync-owner")).toBe("u2");
    expect(connected).toHaveBeenCalledTimes(2);
  });

  it("goes on after a second when the running sync doesn't stop", async () => {
    vi.useFakeTimers();
    try {
      connected.mockImplementationOnce(() => new Promise<void>(() => undefined));
      const opening = open("u2");
      await vi.advanceTimersByTimeAsync(1_000);
      expect((await opening).userId).toBe("u2");
    } finally {
      vi.useRealTimers();
    }
  });

  it("that never finished leaves the copy to its owner, unsent changes included", async () => {
    disconnectAndClear.mockImplementation(() => Promise.reject(new Error("The page went away")));
    await expect(open("u2")).rejects.toThrow("went away");
    await expect(open("u3")).rejects.toThrow("went away");
    disconnectAndClear.mockClear();
    await open("u1");
    expect(disconnectAndClear).not.toHaveBeenCalled();
    expect(localStorage.getItem("caretook:sync-owner")).toBe("u1");
  });

  it("the same person's open takes nothing over", async () => {
    await open("u1");
    expect(connected).toHaveBeenCalledOnce();
    expect(disconnectAndClear).not.toHaveBeenCalled();
  });
});

describe("open: the sync token (B-3187)", () => {
  type Connector = { fetchCredentials: (givenUp?: AbortSignal) => Promise<unknown> };
  let connector: Connector;
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubEnv("VITE_POWERSYNC_URL", "https://sync.example.com");
    localStorage.setItem("caretook:sync-owner", "u1");
    connected.mockClear();
    // A server that never answers.
    askToken.mockImplementation(
      (_path, { signal }) =>
        new Promise((_resolve, reject) => {
          const end = () => reject(new Error("Given up"));
          if (signal.aborted) end();
          signal.addEventListener("abort", end);
        }),
    );
    await open("u1");
    connector = connected.mock.calls[0]![0] as Connector;
  });
  afterEach(() => {
    askToken.mockReset();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("is given up after its limit, so PowerSync tries again", async () => {
    const ended = vi.fn();
    connector.fetchCredentials().catch(ended);
    await vi.advanceTimersByTimeAsync(TOKEN_ANSWER_MS - 1);
    expect(ended).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(ended).toHaveBeenCalledOnce();
  });

  it("is given up as PowerSync disconnects, before or after it was asked for", async () => {
    const disconnect = new AbortController();
    const asked = expect(connector.fetchCredentials(disconnect.signal)).rejects.toThrow("Given up");
    disconnect.abort();
    await asked;
    await expect(connector.fetchCredentials(disconnect.signal)).rejects.toThrow("Given up");
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("openSync: a stale tab hands over to the session's new user (B-296)", () => {
  beforeEach(async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("offline")));
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    localStorage.setItem("caretook:sync-owner", "u1");
    // This tab holds u1's database.
    await openSync("u1");
    for (const f of [disconnectAndClear, closed, vacuumed]) f.mockClear();
  });
  afterEach(async () => {
    await closeSync();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("keeps the copy when another tab already made the new user its owner", async () => {
    // Another tab signed u2 in and opened the file for them.
    localStorage.setItem("caretook:sync-owner", "u2");
    localStorage.setItem("caretook:settings-pending:u2", "fictional");
    const db = await openSync("u2");
    expect(db.userId).toBe("u2");
    expect(closed).toHaveBeenCalledOnce();
    expect(disconnectAndClear).not.toHaveBeenCalled();
    expect(vacuumed).not.toHaveBeenCalled();
    expect(localStorage.getItem("caretook:settings-pending:u2")).toBe("fictional");
  });

  it("wipes it through the owner rule when the file is still the old user's, freed pages too", async () => {
    localStorage.setItem("caretook:settings:u1", "fictional");
    await openSync("u2");
    expect(disconnectAndClear).toHaveBeenCalledOnce();
    // The old user's rows linger in freed pages until a VACUUM after the clear.
    expect(vacuumed).toHaveBeenCalledExactlyOnceWith("VACUUM");
    expect(disconnectAndClear.mock.invocationCallOrder[0]).toBeLessThan(
      vacuumed.mock.invocationCallOrder[0]!,
    );
    // Not sign-out's wipe (which forgets the owner): `open`'s.
    expect(localStorage.getItem("caretook:sync-owner")).toBe("u2");
    expect(localStorage.getItem("caretook:settings:u1")).toBeNull();
  });
});

describe("a wipe that leaves deleted rows in the file", () => {
  it.each([
    ["the freed pages", vacuumed],
    ["the search index", indexDropped],
  ])("fails for %s, all else done, and goes through the next time", async (_, step) => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("wasm")));
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    onTestFinished(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });
    await openSync("u1");
    step.mockRejectedValueOnce(new Error("database or disk is full"));
    await expect(closeSync()).rejects.toThrow();
    expect(localStorage.getItem("caretook:sync-owner")).toBeNull();
    expect(await closeSync()).toBe(true);
  });
});

describe("a wipe with no database open, whose SQLite can't be fetched", () => {
  it.each([
    ["the connection drops", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["the server has it no more", () => Promise.resolve(new Response("", { status: 404 }))],
  ])("is told as unloaded and leaves the copy as it was: %s", async (_, answer) => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("fetch", answer);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    onTestFinished(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });
    localStorage.setItem("caretook:sync-owner", "u1");
    disconnectAndClear.mockClear();
    expect(await closeSync()).toBe("unloaded");
    expect(disconnectAndClear).not.toHaveBeenCalled();
    expect(localStorage.getItem("caretook:sync-owner")).toBe("u1");
  });

  it("is told as unloaded when the server never answers", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal(
      "fetch",
      (_: string, { signal }: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason as Error));
        }),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    onTestFinished(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });
    const told = clear(null, ["u1"]);
    await vi.runAllTimersAsync();
    expect(await told).toBe("unloaded");
  });

  it("lets a slow download take its time", async () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });
    let body!: ReadableStreamDefaultController<Uint8Array>;
    const answer = () =>
      Promise.resolve(new Response(new ReadableStream<Uint8Array>({ start: (c) => void (body = c) })));
    vi.stubGlobal("fetch", answer);

    const slow = fetchSqlite(1_000);
    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(900);
      body.enqueue(new Uint8Array(1));
    }
    await vi.advanceTimersByTimeAsync(900);
    body.close();
    await expect(slow).resolves.toBeUndefined();
  });
});

describe("a phone's wipe empties the database's log too, where the deleted rows' last copy waits", () => {
  const LOG = "PRAGMA wal_checkpoint(TRUNCATE)";
  const wipedOnPhone = async () => {
    vi.stubEnv("BUILD_TARGET", "native");
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", memoryStorage());
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });
    // A module of its own: the class is picked once.
    vi.resetModules();
    phone.asked = [];
    localStorage.setItem("caretook:sync-owner", "u1");
    const wiping = (await import("./client")).clear(null);
    await vi.runAllTimersAsync();
    return wiping;
  };

  it("after the vacuum and before the close, again while it's in use", async () => {
    phone.checkpoint.mockReset().mockResolvedValueOnce({ busy: 1 }).mockResolvedValue({ busy: 0 });
    expect(await wipedOnPhone()).toBe(true);
    expect(phone.asked).toEqual(["VACUUM", LOG, LOG, "close"]);
  });

  it.each([
    ["stays in use", () => Promise.resolve({ busy: 1 })],
    ["fails", () => Promise.reject(new Error("disk I/O error"))],
  ])("and is done, so that people can sign in, when it %s", async (_, answer) => {
    phone.checkpoint.mockReset().mockImplementation(answer);
    expect(await wipedOnPhone()).toBe(true);
    expect(localStorage.getItem("caretook:sync-owner")).toBeNull();
  });
});

describe("closing the copy to keep it for its owner", () => {
  const KEPT = "caretook:sync-kept";
  const closedWith = async (owner: string | null) => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", memoryStorage());
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const db = await open("u1");
    if (owner === null) localStorage.removeItem("caretook:sync-owner");
    else localStorage.setItem("caretook:sync-owner", owner);
    await closeKept(db);
    return localStorage.getItem(KEPT);
  };
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("marks their own", async () => expect(await closedWith("u1")).not.toBeNull());
  it("marks it half wiped: it's theirs again if that never finishes", async () =>
    expect(await closedWith("leaving:u1")).not.toBeNull());
  it("marks one whose owner isn't known", async () => expect(await closedWith(null)).not.toBeNull());
  it("leaves the next person's, unsent changes included, without a limit to wipe it at", async () =>
    expect(await closedWith("u2")).toBeNull());

  /** Whether it marks with no database open, for `userId`'s session; the owner `blocked` is storage that refuses reads. */
  const closedWithNone = async (userId: string | undefined, owner: string | null) => {
    const written: string[] = [];
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => {
        if (owner === "blocked") throw new Error("Storage is blocked");
        return key === "caretook:sync-owner" ? owner : null;
      },
      setItem: (key: string) => void written.push(key),
      removeItem: () => undefined,
    });
    expect(await closeSync({ keep: true, userId })).toBe(false);
    return written.includes(KEPT);
  };

  it("with none open, leaves another person's without a limit to wipe it at", async () =>
    expect(await closedWithNone("u1", "u2")).toBe(false));
  it.each([
    ["their own", "u1", "u1"],
    ["theirs, half wiped", "u1", "leaving:u1"],
    ["one whose owner isn't known", "u1", null],
    ["one whose owner can't be read", "u1", "blocked"],
    ["whoever's it is, with nobody known", undefined, "u2"],
  ])("with none open, marks %s", async (_, userId, owner) =>
    expect(await closedWithNone(userId, owner)).toBe(true),
  );
  it("with one open, goes by whose that is, whoever is named", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", memoryStorage());
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await closeKept(await open("u1"), "u2");
    expect(localStorage.getItem(KEPT)).not.toBeNull();
    localStorage.removeItem(KEPT);
    const db = await open("u1");
    localStorage.setItem("caretook:sync-owner", "u2");
    await closeKept(db, "u2");
    expect(localStorage.getItem(KEPT)).toBeNull();
  });
});

describe("clear: whose file it wipes", () => {
  const OWNER = "caretook:sync-owner";
  const owner = () => localStorage.getItem(OWNER);
  beforeEach(() => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("wasm")));
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const f of [disconnectAndClear, closed, vacuumed]) f.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** The wipe of `held`'s handle for `whose`, with the owner `next` from before its first check or after. */
  const wipeWith = async (
    whose: (string | null)[],
    next: string | null,
    when: "before" | "starting" | "clearing" = "starting",
  ) => {
    const held = await open("u1");
    // The open wiped the file nobody owned; only the sign-out's wipe counts here.
    for (const f of [disconnectAndClear, vacuumed]) f.mockClear();
    const set = () => {
      if (next === null) localStorage.removeItem(OWNER);
      else localStorage.setItem(OWNER, next);
      localStorage.setItem("caretook:sync-kept", "1000");
      return Promise.resolve();
    };
    if (when === "before") await set();
    else if (when === "starting") held.powersync.init = set;
    else disconnectAndClear.mockImplementationOnce(set);
    const wiped = await clear(held, whose);
    expect(closed).toHaveBeenCalledOnce();
    return wiped;
  };

  it.each(["before", "starting"] as const)("only closes one that's another person's (%s)", async (when) => {
    expect(await wipeWith(["u1", "u1"], "u2", when)).toBe(false);
    expect(disconnectAndClear).not.toHaveBeenCalled();
    expect(vacuumed).not.toHaveBeenCalled();
    expect([owner(), localStorage.getItem("caretook:sync-kept")]).toEqual(["u2", "1000"]);
  });

  it.each<[string, (string | null)[], string | null]>([
    ["its owner's again", ["u1", "u1"], "u1"],
    ["wiped by another tab", ["u1", "u1"], null],
    ["being wiped for someone else", ["u1", "u1"], "leaving:u1"],
    ["another's all along: the wipe was decided on it", ["u1", "u2"], "u2"],
    ["opened for the person signing out, over a leftover", ["u1", "u0"], "u1"],
    ["the previous owner's again, a wipe of it never having finished", [null, "leaving:u1"], "u1"],
    ["nobody's known when it was decided", [null, null], "u2"],
    ["of an unknown previous owner when it was decided", [null, "leaving:"], "u2"],
  ])("wipes one that's %s", async (_, whose, next) => {
    expect(await wipeWith(whose, next)).toBe(true);
    expect(disconnectAndClear).toHaveBeenCalledOnce();
    expect(vacuumed).toHaveBeenCalledOnce();
    expect([owner(), localStorage.getItem("caretook:sync-kept")]).toEqual([null, null]);
  });

  it("with storage blocked, wipes", async () => {
    const held = await open("u1");
    disconnectAndClear.mockClear();
    const blocked = () => {
      throw new Error("Storage is blocked");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, removeItem: blocked });
    expect(await clear(held, ["u1", null])).toBe(true);
    expect(disconnectAndClear).toHaveBeenCalledOnce();
  });

  it("leaves the owner and the kept mark of a person who opened it once it was cleared", async () => {
    expect(await wipeWith(["u1", "u1"], "u2", "clearing")).toBe(false);
    expect([owner(), localStorage.getItem("caretook:sync-kept")]).toEqual(["u2", "1000"]);
  });

  it("that never finishes leaves it its owner's, unsent changes included", async () => {
    const held = await open("u1");
    disconnectAndClear.mockRejectedValueOnce(new Error("The page went away"));
    await expect(clear(held, ["u1", "u1"])).rejects.toThrow("went away");
    expect(owner()).toBe("leaving:u1");
    disconnectAndClear.mockClear();
    await open("u1");
    expect(disconnectAndClear).not.toHaveBeenCalled();
    expect(owner()).toBe("u1");
  });

  it("with nothing open, and nobody named, wipes the owner's", async () => {
    localStorage.setItem(OWNER, "u1");
    const during: unknown[] = [];
    disconnectAndClear.mockImplementationOnce(() => Promise.resolve(void during.push(owner())));
    expect(await clear(null)).toBe(true);
    expect(during).toEqual(["leaving:u1"]);
    expect(owner()).toBeNull();
  });
});

describe("the file's turn", () => {
  const FILE = "caretook:file";
  const OWNER = "caretook:sync-owner";
  const owner = () => localStorage.getItem(OWNER);
  beforeEach(() => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", memoryStorage());
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const f of [disconnectAndClear, closed, vacuumed]) f.mockReset().mockResolvedValue(undefined);
    connected.mockReset().mockResolvedValue(undefined);
    localStorage.setItem(OWNER, "u1");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** The turns held now. */
  const held = async () => ((await navigator.locks.query()).held ?? []).map(({ name }) => name ?? "");
  /** A turn let go of is gone some turns later. */
  const noneHeld = () => vi.waitFor(async () => expect(await held()).toEqual([]));
  /** Someone holds the file's turn until the returned function is called. */
  const holdFile = async () => {
    let free = () => undefined as void;
    await new Promise<void>((got) => {
      void navigator.locks.request(FILE, () => {
        got();
        return new Promise<void>((resolve) => (free = resolve));
      });
    });
    onTestFinished(() => free());
    return () => free();
  };
  const waits = () =>
    vi.waitFor(async () => expect((await navigator.locks.query()).pending).toMatchObject([{ name: FILE }]));

  it("is held by an open's wipe, and let go of before it connects", async () => {
    const during: string[][] = [];
    disconnectAndClear.mockImplementationOnce(async () => void during.push(await held()));
    await open("u2");
    expect(during).toEqual([[FILE]]);
    await noneHeld();
  });

  it("is held by a wipe inside the device's turn, to its end", async () => {
    const db = await open("u1");
    const during: string[][] = [];
    const note = async () => void during.push((await held()).sort());
    disconnectAndClear.mockImplementationOnce(note);
    closed.mockImplementationOnce(note);
    expect(await inTurn(() => clear(db, ["u1"]))).toBe(true);
    expect(during).toEqual([
      ["caretook:device", FILE],
      ["caretook:device", FILE],
    ]);
    await noneHeld();
  });

  it("is let go of by one that failed", async () => {
    const db = await open("u1");
    disconnectAndClear.mockRejectedValue(new Error("The page went away"));
    await expect(clear(db, ["u1"])).rejects.toThrow("went away");
    await noneHeld();
    await expect(open("u2")).rejects.toThrow("went away");
    await noneHeld();
  });

  it("an open waits for it before reading whose the file is", async () => {
    const free = await holdFile();
    const opening = open("u2");
    await waits();
    localStorage.setItem(OWNER, "u2");
    free();
    await opening;
    expect(disconnectAndClear).not.toHaveBeenCalled();
  });

  it("a wipe waits for it before its last check", async () => {
    const db = await open("u1");
    const free = await holdFile();
    const wiping = clear(db, ["u1"]);
    await waits();
    localStorage.setItem(OWNER, "u2");
    free();
    expect(await wiping).toBe(false);
    expect(disconnectAndClear).not.toHaveBeenCalled();
    expect(owner()).toBe("u2");
  });

  it.each(["open", "clear"] as const)("%s goes on without it once its wait runs out", async (which) => {
    const db = await open("u1");
    await holdFile();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const going = which === "open" ? open("u2") : clear(db, ["u1"]);
    // Its timer is set some turns later than its call.
    for (let i = 0; vi.getTimerCount() === 0 && i < 1_000; i++) await Promise.resolve();
    await vi.advanceTimersByTimeAsync(NETWORK_ANSWER_MS - 1);
    expect(disconnectAndClear).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await going;
    expect(disconnectAndClear).toHaveBeenCalledOnce();
    expect(owner()).toBe(which === "open" ? "u2" : null);
  });

  it("without Web Locks, an open and a wipe go on at once", async () => {
    vi.stubGlobal("navigator", {});
    const db = await open("u2");
    expect(owner()).toBe("u2");
    expect(await clear(db, ["u2"])).toBe(true);
    expect(owner()).toBeNull();
  });
});

// The native app: PowerSync's native SDK, one page, so none of the web's lock
// watching between pages; the sync made anew as the app comes back, and the
// waiting changes sent as it goes.
describe("in the native app", () => {
  /** The module as the native build (or the web's) loads it. */
  const load = async (target: "native" | "web") => {
    vi.resetModules();
    vi.stubEnv("BUILD_TARGET", target);
    // Web Locks that grant at once, with none held.
    vi.stubGlobal("navigator", {
      locks: {
        request: (_name: string, _options: unknown, granted: () => unknown) => Promise.resolve(granted()),
        query: () => Promise.resolve({ held: [], pending: [] }),
      },
    });
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", memoryStorage());
    lockWatch.cached.mockClear();
    lockWatch.locks.mockClear();
    opened.classes.length = 0;
    return import("./client");
  };

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    lifecycle.resume.length = 0;
    lifecycle.pause.length = 0;
  });

  it("opens the native SDK's database, and watches no page's locks", async () => {
    const client = await load("native");
    await client.open("u1");
    expect(opened.classes).toEqual(["native"]);
    expect(lockWatch.cached).not.toHaveBeenCalled();
    expect(lockWatch.locks).not.toHaveBeenCalled();
  });

  it("on the web, opens the web's database and watches the page's locks", async () => {
    const client = await load("web");
    await client.open("u1");
    expect(opened.classes).toEqual([]);
    expect(lockWatch.cached).toHaveBeenCalledTimes(1);
    expect(lockWatch.locks).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["native", 0],
    ["web", 1],
  ] as const)(
    "records the sync's stream (%s), with the turn guards on the web only",
    async (target, turns) => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      vi.stubEnv("VITE_POWERSYNC_URL", "https://sync.example.com");
      for (const guard of Object.values(guards)) guard.mockClear();
      const client = await load(target);
      await client.open("u1");
      expect(guards.record).toHaveBeenCalledExactlyOnceWith(window, "https://sync.example.com");
      expect(guards.status).toHaveBeenCalledTimes(turns);
      if (target === "native") expect(guards.steps).not.toHaveBeenCalled();
    },
  );

  it("reconnects as the app comes back and uploads as it goes, until stopped", async () => {
    const client = await load("native");
    const reconnect = vi.fn(() => Promise.resolve());
    const triggerCrudUpload = vi.fn();
    const db = { userId: "u1", powersync: { syncStreamImplementation: { triggerCrudUpload } }, reconnect };
    const stop = client.watchTurn(db as never);
    lifecycle.resume.forEach((fn) => fn());
    lifecycle.pause.forEach((fn) => fn());
    expect(reconnect).toHaveBeenCalledTimes(1);
    expect(triggerCrudUpload).toHaveBeenCalledTimes(1);
    stop();
    expect(lifecycle.resume).toEqual([]);
    expect(lifecycle.pause).toEqual([]);
  });

  it("sends nothing on a pause before the sync has connected", async () => {
    const client = await load("native");
    const stop = client.watchTurn({ userId: "u1", powersync: {}, reconnect: undefined } as never);
    expect(() => lifecycle.pause.forEach((fn) => fn())).not.toThrow();
    stop();
  });
});
