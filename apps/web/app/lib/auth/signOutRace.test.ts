import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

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
/** The device's clock, held still: a session confirmed an hour before it is fresh. */
const NOW = new Date("2027-06-09T19:00:00Z");

let items: Map<string, string>;
/** Whose rows the device's file holds. */
let file: string | null;
/** What happens while a wipe's close is awaited, before it clears the file. */
let whileClosing: () => Promise<unknown>;
/** What happens while the changes waiting to upload are counted, and how many there are. */
let whileCounting: () => Promise<unknown>;
let waiting: number;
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
    countWaiting: async () => {
      await whileCounting();
      return waiting;
    },
    closeSync: async (how?: { keep?: boolean }) => {
      closed++;
      await whileClosing();
      if (how?.keep) return;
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
  const { expireKeptCopy } = await import("./keptCopy");
  return {
    /** What the sign-in page does before anything else. */
    expire: expireKeptCopy,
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

/** The mark a sign-out still owed leaves, or null. */
const mark = () => JSON.parse(items.get("caretook:sign-out-pending") ?? "null") as unknown;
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
/** Waits as long as a loaded machine may need, inside the test's own limit (Vitest's default is 1 s). */
const until = <T>(read: () => T | Promise<T>) => vi.waitFor(read, { timeout: 15_000 });
/** The other tab's turn is waited for, or it went on without one. */
const waitsOrOpened = () =>
  until(async () => {
    const pending = (await navigator.locks?.query())?.pending ?? [];
    expect(opened.length + pending.length).toBeGreaterThan(0);
  });
/** `n` tabs wait for their turn. */
const waits = (n: number) =>
  until(async () => expect((await navigator.locks.query()).pending).toHaveLength(n));
/** Holds the turn until the returned function is called. */
const holdTurn = async () => {
  let free = () => undefined as void;
  await new Promise<void>((held) => {
    void navigator.locks.request("caretook:device", () => {
      held();
      return new Promise<void>((resolve) => (free = resolve));
    });
  });
  onTestFinished(() => free());
  return () => free();
};

/**
 * `user`'s sign-in on `tab`: the cookie is theirs, the tab checks and caches
 * it, and a setting of theirs is changed and not sent.
 */
const signIn = (tab: Page, user: User) => {
  auth.getSession.mockResolvedValue(signedIn(user));
  const done = tab.start();
  const landed = until(() => {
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
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  items = new Map();
  file = null;
  whileClosing = whileCounting = () => Promise.resolve();
  waiting = 0;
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
    // The wipe outlasts the other tab's wait for its turn, which then wipes too before it lets them in.
    whileClosing = async () => {
      whileClosing = () => Promise.resolve();
      second = signIn(b, OTHER);
      await second.landed;
    };
    await a.signOut(fields);
    await second.done;
  };

  it.each<[string, Record<string, string> | undefined]>([
    ["the account menu", undefined],
    ["the invite", INVITE],
    ["an account deletion", { userId: USER.id }],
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

describe("a sign-out naming nobody, on a device with nobody cached", () => {
  /** An earlier person's copy, its owner's session long over. */
  const leaveCopy = () => {
    file = USER.id;
    items.set(OWNER, USER.id);
    items.set(SETTINGS + USER.id, "fictional");
    // Any call would leave its marker.
    auth.signOut.mockRejectedValue(new TypeError("Failed to fetch"));
  };

  it("another person signs in while the close is awaited: theirs stays, their session too", async () => {
    leaveCopy();
    const [a, b] = [await page(null), await page(null)];
    let second!: ReturnType<typeof signIn>;
    whileClosing = async () => {
      second = signIn(b, OTHER);
      await second.landed;
    };
    expect(await a.signOut()).toBe("/sign-in");
    await second.done;
    expectAllOf(OTHER);
    expect(keysOf(USER)).toEqual([]);
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(items.has("caretook:sign-out-pending")).toBe(false);
  });

  it("tells the other tabs before the wipe and once the server has heard", async () => {
    const tab = await page(USER.id);
    leave(USER);
    const heard: unknown[] = [];
    const other = new BroadcastChannel("caretook:signed-out");
    onTestFinished(() => other.close());
    other.onmessage = ({ data }) => void heard.push(data);
    whileClosing = () => until(() => expect(heard).toEqual([{ userId: USER.id }]));
    await tab.signOut({ userId: USER.id });
    expect(auth.signOut).toHaveBeenCalled();
    await until(() => expect(heard).toHaveLength(2));
  });

  it("nobody does: everything goes, and the server is told", async () => {
    leaveCopy();
    await (await page(null)).signOut();
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect([...items.keys()]).toEqual(["caretook:sign-out-pending"]);
    expect(file).toBeNull();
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
      // It finds the wipe owed and waits for its turn, by when it's done.
      await waits(1);
    };
    await a.signOut();
    expect(await second).toBeInstanceOf(Response);
    expect(closed).toBe(1);
    expect(opened).toEqual([]);
    expect([...items.keys()]).toEqual([]);
    expect(file).toBeNull();
  });

  it("is owed while the wipe runs, the wipe too, and still as the server is told", async () => {
    leave(USER);
    const owed: unknown[] = [];
    const note = () => owed.push(mark());
    whileClosing = () => Promise.resolve(note());
    auth.signOut.mockImplementation(() => {
      note();
      return Promise.resolve({ data: { success: true }, error: null });
    });
    await (await page(USER.id)).signOut();
    expect(owed).toMatchObject([
      { session: "s-u1", user: "u1", wipe: true },
      { session: "s-u1", user: "u1" },
    ]);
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

/** The server's answer: no session. */
const ENDED = { data: null, error: null };

/** `tab`'s check, whose answer says the session ended; resolves once it settles. */
const endOn = (tab: Page) => {
  auth.getSession.mockResolvedValueOnce(ENDED);
  return tab.start().catch((e: unknown) => e);
};

describe("another person signs in while an ended session's wipe is under way", () => {
  const race = async (held: "closing" | "counting") => {
    const [a, b] = [await page(USER.id), await page(null)];
    let second!: ReturnType<typeof signIn>;
    const signInOnB = async () => {
      whileClosing = whileCounting = () => Promise.resolve();
      second = signIn(b, OTHER);
      await second.landed;
    };
    if (held === "closing") whileClosing = signInOnB;
    else whileCounting = signInOnB;
    const first = endOn(a);
    await until(() => expect(second).toBeDefined());
    await Promise.all([first, second.done]);
  };

  it.each(["closing", "counting"] as const)(
    "held %s: their copy, cached user, session id and unsent changes stay",
    async (held) => {
      leave(USER);
      await race(held);
      expectAllOf(OTHER);
      expect(keysOf(USER)).toEqual([]);
    },
  );

  it("with changes waiting, the copy kept: theirs stays, and none of the last person's keys", async () => {
    leave(USER);
    waiting = 2;
    await race("closing");
    expectAllOf(OTHER);
    // Once for each tab: the next person's cached user never went, or theirs would ask again.
    expect(auth.getSession).toHaveBeenCalledTimes(2);
    expect(keysOf(USER)).toEqual([]);
  });

  it("without Web Locks, the cached user, session id and unsent changes stay", async () => {
    vi.stubGlobal("navigator", {});
    leave(USER);
    await race("closing");
    expect(cached()).toBe(OTHER.id);
    expect(items.get(SESSION)).toBe(`s-${OTHER.id}`);
    expect(items.get(SETTINGS + OTHER.id)).toBe("theirs");
    expect(keysOf(USER)).toEqual([]);
  });

  it("before its turn has come: nothing of theirs goes, and the check answers with them", async () => {
    leave(USER);
    const [a, b] = [await page(USER.id), await page(null)];
    const free = await holdTurn();
    const first = endOn(a);
    await waits(1);
    const second = signIn(b, OTHER);
    await second.landed;
    await waits(2);
    free();
    expect(await first).toMatchObject({ user: { id: OTHER.id } });
    await second.done;
    expectAllOf(OTHER);
    expect(closed).toBe(0);
    expect(keysOf(USER)).toEqual([]);
  });
});

describe("a session that ended with nobody else signing in", () => {
  it.each([
    [0, "wiped but for the person's own unsent change", ["caretook:pending-kept", SETTINGS + USER.id]],
    [2, "kept for its owner", [OWNER, SETTINGS + USER.id]],
  ])("in two tabs at once, %d waiting: both finish, the device %s", async (n, _, left) => {
    leave(USER);
    waiting = n;
    const [a, b] = [await page(USER.id), await page(USER.id)];
    auth.getSession.mockResolvedValue(ENDED);
    const answers = await Promise.all([a, b].map((tab) => tab.start().catch((e: unknown) => e)));
    for (const answer of answers) expect(answer).toBeInstanceOf(Response);
    expect([...items.keys()].sort()).toEqual([...left].sort());
    expect(file).toBe(n ? USER.id : null);
    expect((await navigator.locks.query()).held).toEqual([]);
  });

  it("the same person signing in meanwhile is asked about again, and opens a copy", async () => {
    leave(USER);
    const [a, b] = [await page(USER.id), await page(null)];
    let second!: Promise<unknown>;
    whileClosing = async () => {
      whileClosing = () => Promise.resolve();
      auth.getSession.mockResolvedValue(signedIn(USER));
      second = b.start();
      await waits(1);
    };
    await endOn(a);
    await second;
    expect([cached(), file]).toEqual([USER.id, USER.id]);
    expect(items.get(SETTINGS + USER.id)).toBe("fictional");
  });
});

describe("a kept copy past its limit", () => {
  const KEPT = "caretook:sync-kept";
  const leaveKept = () => {
    file = USER.id;
    items.set(OWNER, USER.id);
    items.set(SETTINGS + USER.id, "fictional");
    items.set(KEPT, "1");
  };

  it.each(["the app's start", "the sign-in page"])(
    "wiped by %s as another person signs in: nothing of theirs goes",
    async (where) => {
      leaveKept();
      const [a, b] = [await page(null), await page(null)];
      let second!: Promise<unknown>;
      let wrote = false;
      whileClosing = async () => {
        whileClosing = () => Promise.resolve();
        auth.getSession.mockResolvedValue(signedIn(OTHER));
        second = b.start();
        await waitsOrOpened();
        // Opened with no turn to wait for: a change not sent yet, before the wipe goes on.
        wrote = opened.length > 0;
        if (wrote) items.set(SETTINGS + OTHER.id, "theirs");
      };
      if (where === "the app's start") await a.start();
      else expect(await a.expire()).toBe(true);
      await second;
      expect(items.has(SETTINGS + OTHER.id)).toBe(wrote);
      expect(cached()).toBe(OTHER.id);
      expect(file).toBe(OTHER.id);
      expect(items.get(OWNER)).toBe(OTHER.id);
      expect(keysOf(USER)).toEqual([]);
    },
  );

  it.each([USER.id, null])(
    "its limit come during the other's check, owner %s: theirs stays",
    async (owner) => {
      const [a, b] = [await page(null), await page(null)];
      let answer = (_: unknown) => undefined as void;
      auth.getSession.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      const second = b.start();
      await until(() => expect(auth.getSession).toHaveBeenCalled());
      leaveKept();
      if (owner === null) items.delete(OWNER);
      whileClosing = async () => {
        answer(signedIn(OTHER));
        await until(() => expect(cached()).toBe(OTHER.id));
        items.set(SETTINGS + OTHER.id, "theirs");
        await waitsOrOpened();
      };
      expect(await a.expire()).toBe(true);
      await second;
      expectAllOf(OTHER);
      expect(keysOf(USER)).toEqual([]);
    },
  );

  it("reopened by its owner, or another's by now, before its turn has come: left", async () => {
    leaveKept();
    const a = await page(null);
    const free = await holdTurn();
    const expired = a.expire();
    await waits(1);
    items.delete(KEPT);
    free();
    expect(await expired).toBe(false);
    expect([closed, file]).toEqual([0, USER.id]);
  });

  /** `clear` with a part left: the rows, their owner and the mark are gone by then. */
  const partLeft = (meanwhile = () => undefined as void) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    onTestFinished(() => void vi.restoreAllMocks());
    whileClosing = () => {
      file = null;
      items.delete(OWNER);
      items.delete(KEPT);
      meanwhile();
      return Promise.reject(new Error("Deleted rows are left"));
    };
  };

  it("stays marked when its wipe fails, tried again a day later, its owner's reminders spared", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    onTestFinished(() => void vi.restoreAllMocks());
    leaveKept();
    items.set("caretook:push-reminders", `paused:${USER.id}`);
    whileClosing = () => {
      items.set(OWNER, `leaving:${USER.id}`);
      return Promise.reject(new Error("disk I/O error"));
    };
    expect(await (await page(null)).expire()).toBe(false);
    const a = await page(null);
    expect(await a.expire()).toBe(false);
    expect([closed, file, items.has(KEPT)]).toEqual([1, USER.id, true]);
    whileClosing = () => Promise.resolve();
    vi.setSystemTime(Date.now() + 25 * 3_600_000);
    expect(await a.expire()).toBe(true);
    expect([closed, file, items.has(KEPT)]).toEqual([2, null, false]);
    expect(items.get("caretook:push-reminders")).toBe(`paused:${USER.id}`);
  });

  it("stays marked when only a part is left", async () => {
    leaveKept();
    partLeft();
    expect(await (await page(null)).expire()).toBe(false);
    expect(items.has(KEPT)).toBe(true);
  });

  it("isn't marked again once its owner has opened it while a wipe that fails went on", async () => {
    leaveKept();
    partLeft(() => {
      items.set(OWNER, USER.id);
      file = USER.id;
    });
    expect(await (await page(null)).expire()).toBe(false);
    expect([items.has(KEPT), file]).toEqual([false, USER.id]);
  });

  it("keeps the mark of a copy its owner opened and was signed out of again while a wipe that fails went on", async () => {
    leaveKept();
    const now = String(Date.now());
    partLeft(() => {
      items.set(OWNER, USER.id);
      items.set(KEPT, now);
      file = USER.id;
    });
    expect(await (await page(null)).expire()).toBe(false);
    expect([items.get(KEPT), file]).toEqual([now, USER.id]);
  });

  it("expiring in two tabs at once: both finish, wiped once", async () => {
    leaveKept();
    const [a, b] = [await page(null), await page(null)];
    expect(await Promise.all([a.expire(), b.expire()])).toEqual([true, false]);
    expect(closed).toBe(1);
    expect([...items.keys()]).toEqual([]);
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
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    return () => free();
  };

  it("holds up a sign-in a few seconds, no more", async () => {
    const b = await page(null);
    const free = await stuck();
    auth.getSession.mockResolvedValue(signedIn(OTHER));
    const done = b.start();
    await until(() => expect(cached()).toBe(OTHER.id));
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

  it("holds up an ended session, and a kept copy's limit, a few seconds, no more", async () => {
    leave(USER);
    const a = await page(USER.id);
    const free = await stuck();
    const ended = endOn(a);
    await waits(1);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await ended).toBeInstanceOf(Response);
    expect(file).toBeNull();
    items.set("caretook:sync-kept", "1");
    const expired = a.expire();
    await waits(1);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await expired).toBe(true);
    free();
  });
});

describe("a sign-out whose wipe was cut short or failed", () => {
  const owe = (user: User) =>
    items.set(
      "caretook:sign-out-pending",
      JSON.stringify({ at: Date.now(), session: `s-${user.id}`, user: user.id, wipe: true }),
    );
  const offline = () => {
    auth.getSession.mockRejectedValue(new TypeError("Failed to fetch"));
    auth.signOut.mockRejectedValue(new TypeError("Failed to fetch"));
  };
  const start = (tab: Page) => tab.start().catch((e: unknown) => e);

  it("is wiped at the next start, offline too, and only the server's half stays owed", async () => {
    leave(USER);
    owe(USER);
    offline();
    expect(await start(await page(null))).toBeInstanceOf(Response);
    expect([file, opened]).toEqual([null, []]);
    expect([...items.keys()]).toEqual(["caretook:sign-out-pending"]);
    expect(mark()).not.toHaveProperty("wipe");
  });

  it("is wiped when only the file is left, half cleared", async () => {
    file = USER.id;
    items.set(OWNER, `leaving:${USER.id}`);
    owe(USER);
    offline();
    await start(await page(null));
    expect(file).toBeNull();
  });

  it("is tried again at each start while it fails, and nobody is let in before it is done", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    onTestFinished(() => void vi.restoreAllMocks());
    leave(USER);
    const broken = () => Promise.reject(new Error("disk I/O error"));
    whileClosing = broken;
    const tab = await page(USER.id);
    await tab.signOut();
    // The server has heard: the wipe alone keeps it owed.
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(mark()).toMatchObject({ user: "u1", wipe: true });
    // Someone signed in by a link, past the sign-in page.
    auth.getSession.mockResolvedValue(signedIn(OTHER));
    expect(await start(tab)).toBeInstanceOf(Response);
    expect([file, opened]).toEqual([USER.id, []]);
    whileClosing = () => Promise.resolve();
    await start(tab);
    expect(mark()).toBeNull();
    expect(opened).toEqual([OTHER.id]);
    expect(cached()).toBe(OTHER.id);
  });

  it("wipes another person's copy that was there as the sign-out began, once its wipe failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    onTestFinished(() => void vi.restoreAllMocks());
    leave(OTHER);
    auth.getSession.mockResolvedValue(signedIn(USER));
    whileClosing = () => Promise.reject(new Error("disk I/O error"));
    const tab = await page(null);
    await tab.signOut(INVITE);
    expect([file, mark()]).toMatchObject([OTHER.id, { user: USER.id, wipe: true }]);
    whileClosing = () => Promise.resolve();
    offline();
    await start(tab);
    expect([file, mark()]).toEqual([null, null]);
  });

  it("spares another person's copy that was there as it began, once they have signed in again", async () => {
    leave(OTHER);
    items.set(
      "caretook:sign-out-pending",
      JSON.stringify({ at: Date.now(), session: null, user: USER.id, owner: OTHER.id, wipe: true }),
    );
    auth.getSession.mockResolvedValue(signedIn(OTHER));
    await start(await page(null));
    expect([closed, file]).toEqual([0, OTHER.id]);
  });

  it("naming nobody, never ends the session of someone who signed in after the server had heard", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    onTestFinished(() => void vi.restoreAllMocks());
    file = USER.id;
    items.set(OWNER, USER.id);
    whileClosing = () => Promise.reject(new Error("disk I/O error"));
    const tab = await page(null);
    await tab.signOut();
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    whileClosing = () => Promise.resolve();
    auth.getSession.mockResolvedValue(signedIn(OTHER));
    await start(tab);
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(opened).toEqual([OTHER.id]);
  });

  it("isn't owed again when another tab settled it while this one wiped", async () => {
    leave(USER);
    owe(USER);
    offline();
    whileClosing = () => Promise.resolve(void items.delete("caretook:sign-out-pending"));
    await start(await page(null));
    expect(mark()).toBeNull();
  });

  it("leaves the device to someone who has taken it since", async () => {
    leave(USER);
    leave(OTHER);
    owe(USER);
    auth.getSession.mockResolvedValue(signedIn(OTHER));
    await start(await page(null));
    expect(closed).toBe(0);
    expect(file).toBe(OTHER.id);
    expect(keysOf(USER)).toEqual([]);
    expect(items.get(SETTINGS + OTHER.id)).toBe("fictional");
  });
});
