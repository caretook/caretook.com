import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expireKeptCopy } from "./keptCopy";
import { KEPT_COPY_LIMIT_MS } from "./localCopyRules";

// Code the session check or the sign-in page loads lazily, that never arrives
// (offline, or a deploy replaced the files): what's owed stays owed, nobody's
// data opens, and the session check's own wipe needs none of it.

const auth = vi.hoisted(() => ({ getSession: vi.fn(), signOut: vi.fn() }));
const sync = vi.hoisted(() => ({
  closeSync: vi.fn(() => Promise.resolve()),
  countWaiting: vi.fn(() => Promise.resolve(0)),
  openSync: vi.fn((userId: string) => Promise.resolve({ userId })),
}));
const missing = () => {
  throw new TypeError("Failed to fetch dynamically imported module");
};

const PENDING = "caretook:sign-out-pending";
const KEPT = "caretook:sync-kept";
const USER_KEY = "caretook:session-user";
const USER = JSON.stringify({ id: "u1", name: "Fictional Caretaker", email: "caretaker@example.com" });
const past = () => String(Date.now() - KEPT_COPY_LIMIT_MS - 60_000);
let items: Map<string, string>;

/** The session module afresh, its other modules as they are and `gone` failing to load (or answering `as`). */
const sessionWithout = async (gone?: () => unknown) => {
  if (gone) vi.doMock("./pendingSignOut", gone as () => object);
  return import("./session");
};
const go = (session: { requireSession: (request: Request) => Promise<unknown> }) =>
  session.requireSession(new Request("https://caretook.test/app")).then(
    () => "in",
    (e: unknown) => new URL((e as Response).headers.get("Location")!, "https://caretook.test").pathname,
  );

beforeEach(() => {
  vi.resetModules();
  items = new Map();
  vi.stubGlobal(
    "localStorage",
    new Proxy(
      {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => void items.set(key, value),
        removeItem: (key: string) => void items.delete(key),
      },
      {
        ownKeys: () => [...items.keys()],
        getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
      },
    ),
  );
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.doMock("./auth-client", () => ({ authClient: auth }));
  vi.doMock("../sync", () => sync);
  vi.doMock("./forgetUserData", () => ({ forgetUserData: () => undefined }));
  for (const f of [auth.getSession, auth.signOut, sync.closeSync, sync.openSync]) f.mockClear();
});
afterEach(() => {
  for (const path of [
    "./auth-client",
    "../sync",
    "../sync/client",
    "./forgetUserData",
    "./pendingSignOut",
    "./session",
  ])
    vi.doUnmock(path);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const expectStillOwed = () => {
  expect(auth.getSession).not.toHaveBeenCalled();
  expect(sync.openSync).not.toHaveBeenCalled();
  expect(items.get(PENDING)).toBe("1");
};

describe("a pending sign-out whose code can't be loaded", () => {
  it("stays owed, and the answer is signed out", async () => {
    items.set(PENDING, "1");
    items.set(USER_KEY, USER);
    items.set("caretook:session-confirmed:u1", String(Date.now()));
    expect(await go(await sessionWithout(missing))).toBe("/sign-in");
    expectStillOwed();
  });

  it("never holds the check up when it doesn't arrive", async () => {
    items.set(PENDING, "1");
    const session = await sessionWithout(() => new Promise(() => undefined));
    vi.useFakeTimers();
    const answer = go(session);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await answer).toBe("/sign-in");
    expectStillOwed();
  });

  it("isn't asked for with nothing pending", async () => {
    auth.getSession.mockResolvedValue({ data: null, error: null });
    const load = vi.fn(missing);
    expect(await go(await sessionWithout(load))).toBe("/sign-in");
    expect(load).not.toHaveBeenCalled();
  });
});

describe("a sign-in with a wipe still owed, the server's half done", () => {
  const refusal = async (client: () => object) => {
    items.set(PENDING, JSON.stringify({ at: 1, session: "s1", user: "u1", wipe: true, told: true }));
    vi.doUnmock("../sync");
    vi.doMock("../sync/client", client);
    return (await import("./pendingSignOut")).signInRefusal(false);
  };

  it("says offline when the database's code can't be loaded, and to clear the site only when the wipe failed", async () => {
    expect(await refusal(missing)).toBe("offline");
    expect(JSON.parse(items.get(PENDING)!)).toMatchObject({ wipe: true, told: true });
    vi.resetModules();
    expect(await refusal(() => ({ clear: () => Promise.reject(new Error("disk")) }))).toBe("unwipedBrowser");
  });
});

describe("a kept copy past its limit", () => {
  it("is wiped by the session check with no code loaded for it, before the server is asked", async () => {
    items.set(KEPT, past());
    const session = await sessionWithout(missing);
    vi.doMock("./session", missing);
    auth.getSession.mockImplementation(() => {
      expect(items.has(KEPT)).toBe(false);
      return Promise.resolve({ data: null, error: null });
    });
    expect(await go(session)).toBe("/sign-in");
    expect(sync.closeSync).toHaveBeenCalledWith();
    expect(auth.getSession).toHaveBeenCalled();
  });

  it("keeps its mark when the sign-in page can't load the wipe, so the next start tries again", async () => {
    items.set(KEPT, past());
    vi.doMock("./session", missing);
    await expect(expireKeptCopy()).rejects.toThrow();
    expect(items.has(KEPT)).toBe(true);
  });
});
