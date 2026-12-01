import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A sign-out in one tab and another person's sign-in in a second one, at the
// same time: two pages (each its own copy of the modules) on one device (one
// localStorage, one set of Web Locks, one fake database file). Whichever comes
// first, the person signing out leaves nothing, and the other one loses nothing.

const auth = vi.hoisted(() => ({ getSession: vi.fn(), signOut: vi.fn() }));
const USER = { id: "u1", name: "Fictional Caretaker", email: "caretaker@example.com" };
const OTHER = { id: "u2", name: "Fictional Relative", email: "relative@example.com" };
const THIRD = { id: "u3", name: "Fictional Neighbor", email: "neighbor@example.com" };
type User = typeof USER;

const OWNER = "caretook:sync-owner";
const CACHED = "caretook:session-user";
const SESSION = "caretook:session-id";
const CONFIRMED = "caretook:session-confirmed:";
const SETTINGS = "caretook:settings-pending:";

let items: Map<string, string>;
/** Whose rows the device's file holds. */
let file: string | null;
/** What happens while a wipe's close is awaited, before it clears the file. */
let whileClosing: () => Promise<unknown>;
let closed: number;
let opened: string[];

const signedIn = (user: User) => ({
  data: { user: { ...user, emailVerified: true }, session: { id: `s-${user.id}` } },
  error: null,
});

/** One page's modules; `syncUserId` is whose copy it has open. */
const page = async (open: string | null) => {
  vi.resetModules();
  vi.doMock("./auth-client", () => ({ authClient: auth }));
  vi.doMock("../core/rpc", () => ({ rpc: {} }));
  vi.doMock("../../components/ui/toastQueue", () => ({ toast: () => "", dismissToast: () => undefined }));
  vi.doMock("../sync", () => ({
    syncUserId: () => open,
    countWaiting: () => Promise.resolve(0),
    closeSync: async () => {
      closed++;
      await whileClosing();
      file = null;
      items.delete(OWNER);
    },
    openSync: (userId: string) => {
      opened.push(userId);
      file = userId;
      items.set(OWNER, userId);
      return Promise.resolve({ userId });
    },
  }));
  const session = await import("./session");
  const { clientAction } = await import("../../routes/sign-out");
  return {
    /** What the /app layout does for whoever the cookie is now. */
    start: () => session.requireSession(new Request("https://caretook.test/app")),
    signOut: async (fields: Record<string, string> = {}) => {
      const form = new FormData();
      for (const [name, value] of Object.entries(fields)) form.set(name, value);
      const post = new Request("https://caretook.test/sign-out", { method: "POST", body: form });
      const thrown: unknown = await clientAction({ request: post } as Parameters<
        typeof clientAction
      >[0]).then(
        () => null,
        (e: unknown) => e,
      );
      if (!(thrown instanceof Response)) throw thrown;
      return thrown.headers.get("Location");
    },
  };
};
type Page = Awaited<ReturnType<typeof page>>;

const cached = () => (JSON.parse(items.get(CACHED) ?? "null") as User | null)?.id ?? null;
/** Every key on the device that names `user`. */
const keysOf = (user: User) => [...items.keys()].filter((key) => key.split(":").includes(user.id));
const leave = (user: User) => {
  file = user.id;
  items.set(OWNER, user.id);
  items.set(CACHED, JSON.stringify(user));
  items.set(SESSION, `s-${user.id}`);
  items.set(CONFIRMED + user.id, String(Date.now() - 3_600_000));
  items.set(SETTINGS + user.id, "fictional");
};
/** The other tab's turn is waited for, or it went on without one. */
const waitsOrOpened = () =>
  vi.waitFor(async () => {
    const pending = (await navigator.locks?.query())?.pending ?? [];
    expect(opened.length + pending.length).toBeGreaterThan(0);
  });

/**
 * `user`'s sign-in on `tab`: the cookie is theirs, the tab checks and caches
 * it, and a setting of theirs is changed and not sent.
 */
const signIn = (tab: Page, user: User) => {
  auth.getSession.mockResolvedValue(signedIn(user));
  const done = tab.start();
  const landed = vi.waitFor(() => {
    expect([cached(), items.get(SESSION)]).toEqual([user.id, `s-${user.id}`]);
    items.set(SETTINGS + user.id, "theirs");
  });
  return { done, landed: landed.then(waitsOrOpened) };
};

const expectAllOf = (user: User) => {
  expect(cached()).toBe(user.id);
  expect(items.get(SESSION)).toBe(`s-${user.id}`);
  expect(items.has(CONFIRMED + user.id)).toBe(true);
  expect(items.get(SETTINGS + user.id)).toBe("theirs");
  expect(file).toBe(user.id);
  expect(items.get(OWNER)).toBe(user.id);
};

beforeEach(() => {
  items = new Map();
  file = null;
  whileClosing = () => Promise.resolve();
  closed = 0;
  opened = [];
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
  auth.getSession.mockReset();
  auth.signOut.mockReset();
  // The server refuses a sign-out that names anyone but the cookie's user.
  auth.signOut.mockResolvedValue({ data: null, error: { status: 401 } });
});
afterEach(() => {
  for (const path of ["./auth-client", "../core/rpc", "../../components/ui/toastQueue", "../sync"])
    vi.doUnmock(path);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const INVITE = { userId: USER.id, redirectTo: "/invite/fictional" };

describe("another person signs in between the session's answer and the wipe", () => {
  it.each<[string, User, User]>([
    ["the copy's own owner", OTHER, OTHER],
    ["someone new to the device", THIRD, OTHER],
  ])("%s: nothing of theirs goes", async (_, next, left) => {
    leave(left);
    items.set(SETTINGS + USER.id, "fictional");
    items.set(CONFIRMED + USER.id, "1");
    items.delete(SESSION);
    const [a, b] = [await page(null), await page(null)];
    let second!: ReturnType<typeof signIn>;
    auth.getSession.mockImplementationOnce(async () => {
      second = signIn(b, next);
      await second.landed;
      return signedIn(USER);
    });
    expect(await a.signOut(INVITE)).toBe("/invite/fictional");
    await second.done;
    expectAllOf(next);
    expect(closed).toBe(0);
    expect(keysOf(USER)).toEqual([]);
  });

  it("nobody does: the copy left is wiped, as ever", async () => {
    leave(OTHER);
    const a = await page(null);
    auth.getSession.mockResolvedValue(signedIn(USER));
    await a.signOut(INVITE);
    expect(closed).toBe(1);
    expect([...items.keys()]).toEqual([]);
  });
});

describe("another person signs in while the wipe's close is awaited", () => {
  const race = async (fields?: Record<string, string>) => {
    const [a, b] = [await page(USER.id), await page(null)];
    let second!: ReturnType<typeof signIn>;
    whileClosing = async () => {
      second = signIn(b, OTHER);
      await second.landed;
    };
    await a.signOut(fields);
    await second.done;
  };

  it.each<[string, Record<string, string> | undefined]>([
    ["the account menu", undefined],
    ["the invite", INVITE],
  ])("from %s: their copy, cached user, session id and unsent changes stay", async (_, fields) => {
    leave(USER);
    await race(fields);
    expectAllOf(OTHER);
    expect(keysOf(USER)).toEqual([]);
  });

  it("without Web Locks, the cached user, session id and unsent changes stay", async () => {
    vi.stubGlobal("navigator", {});
    leave(USER);
    await race();
    expect(cached()).toBe(OTHER.id);
    expect(items.get(SESSION)).toBe(`s-${OTHER.id}`);
    expect(items.get(SETTINGS + OTHER.id)).toBe("theirs");
    expect(keysOf(USER)).toEqual([]);
  });
});

describe("a sign-out with nobody else signing in", () => {
  it("leaves nothing, in one tab", async () => {
    leave(USER);
    await (await page(USER.id)).signOut();
    expect([...items.keys()]).toEqual([]);
    expect(file).toBeNull();
  });

  it("leaves nothing with another tab of theirs checking meanwhile", async () => {
    leave(USER);
    const [a, b] = [await page(USER.id), await page(USER.id)];
    auth.getSession.mockResolvedValue(signedIn(USER));
    auth.signOut.mockImplementation(() => {
      auth.getSession.mockResolvedValue({ data: null, error: null });
      return Promise.resolve({ data: { success: true }, error: null });
    });
    let second!: Promise<unknown>;
    whileClosing = async () => {
      whileClosing = () => Promise.resolve();
      second = b.start().catch((e: unknown) => e);
      await waitsOrOpened();
    };
    await a.signOut();
    expect(await second).toBeInstanceOf(Response);
    expect([...items.keys()]).toEqual([]);
    expect(file).toBeNull();
  });

  it("offline, leaves only what is owed to the server", async () => {
    leave(USER);
    auth.signOut.mockRejectedValue(new TypeError("Failed to fetch"));
    await (await page(USER.id)).signOut();
    expect([...items.keys()]).toEqual(["caretook:sign-out-pending"]);
    expect(JSON.parse(items.get("caretook:sign-out-pending")!)).toMatchObject({
      session: "s-u1",
      user: "u1",
    });
  });

  it("twice at once, in two tabs: both end signed out, the marker naming the session", async () => {
    leave(USER);
    auth.signOut.mockRejectedValue(new TypeError("Failed to fetch"));
    const [a, b] = [await page(USER.id), await page(USER.id)];
    expect(await Promise.all([a.signOut(), b.signOut()])).toEqual(["/sign-in", "/sign-in"]);
    expect(JSON.parse(items.get("caretook:sign-out-pending")!)).toMatchObject({
      session: "s-u1",
      user: "u1",
    });
    expect([...items.keys()]).toEqual(["caretook:sign-out-pending"]);
  });
});

describe("a tab that never gives its turn back", () => {
  /** Holds the turn until the test ends. */
  const stuck = async () => {
    let free = () => undefined as void;
    await new Promise<void>((held) => {
      void navigator.locks.request("caretook:device", () => {
        held();
        return new Promise<void>((resolve) => (free = resolve));
      });
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    return () => free();
  };

  it("holds up a sign-in a few seconds, no more", async () => {
    const b = await page(null);
    const free = await stuck();
    auth.getSession.mockResolvedValue(signedIn(OTHER));
    const done = b.start();
    await vi.waitFor(() => expect(cached()).toBe(OTHER.id));
    expect(opened).toEqual([]);
    await vi.advanceTimersByTimeAsync(3_000);
    await done;
    expect(opened).toEqual([OTHER.id]);
    free();
  });

  it("holds up a sign-out a few seconds, no more", async () => {
    leave(USER);
    const a = await page(USER.id);
    const free = await stuck();
    const done = a.signOut();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await done).toBe("/sign-in");
    expect([...items.keys()]).toEqual([]);
    free();
  });
});
