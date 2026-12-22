import type { PowerSyncBackendConnector } from "@powersync/web";
import type * as Session from "./session";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A background recheck that got no answer leaves the page open; the server
// then refuses this person's sync token or upload as signed out. The page's
// own connector, uploader and session code, with PowerSync and the server
// stand-ins: get-session, the token and the upload each answer as set.

const TIMELINE = "https://caretook.invalid/app/groups/g1/timeline";
const SIGN_IN = `/sign-in?${new URLSearchParams({ redirectTo: "/app/groups/g1/timeline" }).toString()}`;
const USER = { id: "u1", name: "Fictional Caretaker", email: "caretaker@example.com", emailVerified: true };
const OTHER = { ...USER, id: "u2", name: "Fictional Relative", email: "relative@example.com" };
const USER_KEY = "caretook:session-user";
const OWNER_KEY = "caretook:sync-owner";
const MINUTE = 60_000;

/** The stand-ins' state. */
type State = {
  getSession: ReturnType<typeof vi.fn<() => Promise<unknown>>>;
  tokenStatus: number | "offline";
  connector: unknown;
  waiting: number;
  disconnectAndClear: ReturnType<typeof vi.fn<() => Promise<void>>>;
};
const s = vi.hoisted((): State => ({
  getSession: vi.fn(),
  tokenStatus: 401,
  connector: null,
  waiting: 0,
  disconnectAndClear: vi.fn(() => Promise.resolve()),
}));

vi.mock("@powersync/web", () => ({
  PowerSyncDatabase: class {
    currentStatus = {};
    registerListener = () => () => undefined;
    init = () => Promise.resolve();
    disconnectAndClear = s.disconnectAndClear;
    disconnect = () => Promise.resolve();
    close = () => Promise.resolve();
    execute = () => Promise.resolve();
    get = () => Promise.resolve({ n: s.waiting });
    connect = (connector: unknown) => Promise.resolve(void (s.connector = connector));
  },
}));
vi.mock("@powersync/drizzle-driver", () => ({
  DrizzleAppSchema: class {},
  wrapPowerSyncWithDrizzle: () => ({}),
}));
vi.mock("../sync/schema", () => ({ drizzleSchema: {}, powerSyncSchema: {} }));
vi.mock("../sync/pageCache", () => ({ releaseSyncLocksWhenCached: () => undefined }));
vi.mock("../search/searchTables.sync", () => ({ dropSearchTables: () => Promise.resolve() }));
vi.mock("../search/search.sync", () => ({
  startSearchIndex: () => Promise.resolve(),
  stopSearchIndex: () => Promise.resolve(),
}));
vi.mock("../../components/ui/toastQueue", () => ({ toast: () => "", dismissToast: () => undefined }));
vi.mock("./auth-client", () => ({
  authClient: {
    getSession: s.getSession,
    $fetch: () =>
      s.tokenStatus === "offline"
        ? Promise.reject(new TypeError("Failed to fetch"))
        : Promise.resolve({ data: null, error: { status: s.tokenStatus } }),
  },
}));

const signedIn = (user: typeof USER) => ({ data: { user, session: { id: `s-${user.id}` } }, error: null });
const SIGNED_OUT = { data: null, error: null };
const failed = (status: number) => ({ data: null, error: { status } });

let uploadStatus: number | "offline";
let tab: PowerSyncBackendConnector;
let session: typeof Session;
let release: () => void;
let location: { href: string; origin: string; assign: ReturnType<typeof vi.fn> };
const replaced = vi.fn<(url: string) => void>();
let store: Map<string, string>;

const queue = {
  getClientId: () => Promise.resolve("device"),
  getCrudBatch: () =>
    Promise.resolve({
      crud: [{ clientId: 1, id: "e1", op: "PUT", table: "todo", opData: { title: "Fictional" } }],
      complete: () => Promise.resolve(),
    }),
};
const refused = {
  token: async (status: typeof s.tokenStatus = 401) => {
    s.tokenStatus = status;
    await tab.fetchCredentials().catch(() => null);
  },
  upload: async (status: typeof uploadStatus = 401) => {
    uploadStatus = status;
    await expect(tab.uploadData(queue as never)).rejects.toThrow();
  },
};
const WAYS = ["token", "upload"] as const;

/** Every answer on its way has arrived. */
const settled = () => vi.advanceTimersByTimeAsync(100);
/** get-session's requests since the page opened. */
const asked = () => s.getSession.mock.calls.length;
const stays = () => {
  expect(location.assign).not.toHaveBeenCalled();
  expect(replaced).not.toHaveBeenCalled();
  expect(s.disconnectAndClear).not.toHaveBeenCalled();
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  store = new Map();
  vi.stubGlobal(
    "localStorage",
    new Proxy(
      {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value),
        removeItem: (key: string) => void store.delete(key),
      },
      {
        ownKeys: () => [...store.keys()],
        getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
      },
    ),
  );
  location = { href: TIMELINE, origin: "https://caretook.invalid", assign: vi.fn() };
  vi.stubGlobal("window", { location });
  vi.stubGlobal("document", Object.assign(new EventTarget(), { body: { hidden: false }, title: "" }));
  vi.stubGlobal("fetch", () =>
    uploadStatus === "offline"
      ? Promise.reject(new TypeError("Failed to fetch"))
      : Promise.resolve(
          Response.json(
            { json: { defined: false, code: "REFUSED", status: uploadStatus, message: "" }, meta: [] },
            { status: uploadStatus },
          ),
        ),
  );
  vi.stubEnv("VITE_POWERSYNC_URL", "https://sync.example.com");
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  s.waiting = 0;
  store.set(OWNER_KEY, USER.id);
  session = await import("./session");
  session.pageLoad.replace = replaced;
  s.getSession.mockReset().mockResolvedValue(signedIn(USER));
  await session.requireSession(new Request(TIMELINE));
  tab = s.connector as PowerSyncBackendConnector;
  release = session.holdPage(USER.id);
  for (const f of [s.getSession, s.disconnectAndClear, replaced]) f.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** A navigation whose background recheck fails on the network, the session revoked meanwhile. */
const recheckUnanswered = async () => {
  store.set(`caretook:session-confirmed:${USER.id}`, String(Date.now() - 5 * MINUTE));
  s.getSession.mockRejectedValueOnce(new TypeError("net::ERR_CONNECTION_RESET"));
  await session.requireSession(new Request(TIMELINE));
  await settled();
  expect(asked()).toBe(1);
  stays();
  s.getSession.mockClear();
  s.getSession.mockResolvedValue(SIGNED_OUT);
};

describe.each(WAYS)("a %s refused as signed out", (way) => {
  it("after a recheck that got no answer, the page goes to sign-in", async () => {
    await recheckUnanswered();
    await refused[way]();
    await settled();
    expect(location.assign.mock.calls).toEqual([[SIGN_IN]]);
    expect(s.disconnectAndClear).toHaveBeenCalled();
    expect(store.has(USER_KEY)).toBe(false);
  });

  it("with changes unsent, keeps the copy for its owner", async () => {
    await recheckUnanswered();
    s.waiting = 1;
    await refused[way]();
    await settled();
    expect(location.assign.mock.calls).toEqual([[SIGN_IN]]);
    expect(s.disconnectAndClear).not.toHaveBeenCalled();
    expect(store.get(OWNER_KEY)).toBe(USER.id);
    expect(store.has("caretook:sync-kept")).toBe(true);
  });

  it("just after the server confirmed the session, asks at once too", async () => {
    s.getSession.mockResolvedValue(SIGNED_OUT);
    await refused[way]();
    await settled();
    expect(location.assign.mock.calls).toEqual([[SIGN_IN]]);
  });

  it("another tab having ended the session, the page goes to sign-in", async () => {
    await recheckUnanswered();
    store.delete(USER_KEY);
    await refused[way]();
    await settled();
    expect(location.assign.mock.calls).toEqual([[SIGN_IN]]);
  });

  it("asks one question at a time", async () => {
    let answer = (_: unknown) => undefined as void;
    s.getSession.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    for (let i = 0; i < 3; i++) await refused[way]();
    await settled();
    expect(asked()).toBe(1);
    answer(signedIn(USER));
    await settled();
    expect(asked()).toBe(1);
    stays();
  });

  it("but the session confirmed: no more questions on its retries for a minute, then one", async () => {
    for (let i = 0; i < 10; i++) {
      await refused[way]();
      await vi.advanceTimersByTimeAsync(5_000);
    }
    expect(asked()).toBe(1);
    await vi.advanceTimersByTimeAsync(MINUTE);
    await refused[way]();
    await settled();
    expect(asked()).toBe(2);
    stays();
  });

  it.each([
    ["a network error", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["a 429", () => Promise.resolve(failed(429))],
    ["a 500", () => Promise.resolve(failed(500))],
  ])("with %s for an answer the page stays, and the next refusal asks again", async (_name, unanswered) => {
    s.getSession.mockImplementation(unanswered);
    await refused[way]();
    await vi.advanceTimersByTimeAsync(5_000);
    stays();
    expect(store.get(USER_KEY)).toContain(USER.id);
    s.getSession.mockReset().mockResolvedValue(SIGNED_OUT);
    await refused[way]();
    await settled();
    expect(location.assign.mock.calls).toEqual([[SIGN_IN]]);
  });

  it("under someone else's session, the page stays as it is, unsent changes too", async () => {
    s.getSession.mockResolvedValue(signedIn(OTHER));
    const before = new Map(store);
    for (let i = 0; i < 3; i++) {
      await refused[way]();
      await settled();
    }
    expect(asked()).toBe(1);
    expect(store).toEqual(before);
    stays();
  });

  it.each([
    ["the file someone else's", () => store.set(OWNER_KEY, OTHER.id)],
    ["the file being wiped for someone else", () => store.set(OWNER_KEY, `leaving:${USER.id}`)],
    ["someone else signed in on the device", () => store.set(USER_KEY, JSON.stringify(OTHER))],
    ["no frame up", () => release()],
    ["the frame someone else's", () => void session.holdPage(OTHER.id)],
  ])("asks nothing with %s", async (_name, change) => {
    s.getSession.mockResolvedValue(SIGNED_OUT);
    change();
    await refused[way]();
    await settled();
    expect(asked()).toBe(0);
    stays();
  });

  it.each([
    ["no frame up", () => release()],
    ["someone else signed in on the device", () => void store.set(USER_KEY, JSON.stringify(OTHER))],
  ])("does nothing with the answer once there's %s", async (_name, change) => {
    let answer = (_: unknown) => undefined as void;
    s.getSession.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await refused[way]();
    change();
    answer(SIGNED_OUT);
    await settled();
    expect(asked()).toBe(1);
    stays();
  });

  it.each(["offline", 403, 429, 500, 503] as const)(
    "%s isn't a refusal, and asks nothing",
    async (status) => {
      s.getSession.mockResolvedValue(SIGNED_OUT);
      await refused[way](status);
      await settled();
      expect(asked()).toBe(0);
      stays();
    },
  );
});

it("a refusal with a check already under way leaves it to that one", async () => {
  store.set(`caretook:session-confirmed:${USER.id}`, String(Date.now() - 5 * MINUTE));
  let answer = (_: unknown) => undefined as void;
  s.getSession.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  await session.requireSession(new Request(TIMELINE));
  await settled();
  await refused.token();
  await settled();
  expect(asked()).toBe(1);
  answer(SIGNED_OUT);
  await settled();
  expect(location.assign.mock.calls).toEqual([[SIGN_IN]]);
});
