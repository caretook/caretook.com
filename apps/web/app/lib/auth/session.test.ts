import type * as ForgetUserData from "./forgetUserData";

import { ORPCError } from "@orpc/client";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { confirmedSessionId, signOutOnServer } from "./pendingSignOut";
import { saveSettings } from "../app-shell/me";
import { saveMyAvatar } from "../app-shell/myAvatar";
import { clientAction as signOutAction } from "../../routes/sign-out";
import { expireKeptCopy } from "./keptCopy";
import { KEPT_COPY_LIMIT_MS } from "./localCopyRules";
import { sessionChanged, sessionEpoch } from "./sessionEpoch";
import {
  endSession,
  FILE_WIPE_WAIT_MS,
  onSessionUser,
  pageSessionUser,
  requireSession,
  updateSessionUser,
  wipeDevice,
} from "./session";

// The session check's two new duties (B-290), with the
// server and the local database faked:
// - a sign-out left pending offline is finished first, and the answer is
//   signed out without asking who is signed in; the marker clears only once
//   the server has the sign-out (a marker naming no session, as "1" here);
// - a marker naming its session (B-730) asks first whose session the cookie
//   holds: the same is signed out, a newer one kept, none drops the marker;
// - a session the server ended keeps the local copy for its owner when
//   changes wait to upload, else wipes it, all but that person's own unsent
//   settings, avatar and calendar changes (the real forget list, spied on).

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  signOut: vi.fn(),
}));
const sync = vi.hoisted(() => ({
  closeSync: vi.fn((_options?: { keep?: boolean }) => Promise.resolve()),
  countWaiting: vi.fn(() => Promise.resolve(0)),
  openSync: vi.fn((userId: string) => Promise.resolve({ userId })),
  syncUserId: vi.fn((): string | null => null),
}));
const files = vi.hoisted(() => ({
  waitingCount: vi.fn((_userId: string) => Promise.resolve(0)),
  forgetDeviceFiles: vi.fn((_options?: object) => Promise.resolve()),
}));
vi.mock("../documents/deviceFiles", async (original) => ({
  ...(await original<object>()),
  waitingCount: files.waitingCount,
  forgetDeviceFiles: files.forgetDeviceFiles,
}));
const forget = vi.hoisted(() => vi.fn((_options?: { keepPending?: true | { of: string } }) => undefined));

const token = vi.hoisted(() => ({ readable: vi.fn(() => Promise.resolve(true)), clear: vi.fn() }));
vi.mock("../native/tokenStore", () => ({ tokenStore: token }));
vi.mock("./auth-client", () => ({ authClient: auth }));
vi.mock("../sync", () => sync);
vi.mock("./forgetUserData", async (original) => {
  const real = await original<typeof ForgetUserData>();
  return {
    forgetUserData: (...args: Parameters<typeof real.forgetUserData>) => {
      forget(...args);
      return real.forgetUserData(...args);
    },
  };
});
const me = vi.hoisted(() => ({ updatePreferences: vi.fn(), setAvatar: vi.fn(), get: vi.fn() }));
vi.mock("../core/rpc", () => ({ rpc: { me } }));
// The forget list clears the recent actions, whose toasts' React Aria queue can't load here.
vi.mock("../../components/ui/toastQueue", () => ({ toast: () => "", dismissToast: () => undefined }));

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
      get length() {
        return Object.keys(items).length;
      },
      key: (i: number) => Object.keys(items)[i] ?? null,
    },
    {
      ownKeys: () => Object.keys(items),
      getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
    },
  );
};

const PENDING = "caretook:sign-out-pending";
const USER = { id: "u1", name: "Fictional Caretaker", email: "caretaker@example.com" };
const OTHER = { id: "u2", name: "Fictional Relative", email: "relative@example.com" };
/** get-session's answer for `user` signed in with session `sessionId`. */
const signedIn = (user: typeof USER, sessionId: string) => ({
  data: { user: { ...user, emailVerified: true }, session: { id: sessionId } },
  error: null,
});
/** The pending marker an offline sign-out of `sessionId` leaves. */
const markerFor = (sessionId: string) => JSON.stringify({ at: Date.now(), session: sessionId });
const request = () => new Request("https://caretook.invalid/app/groups/g1/timeline");

/** `requireSession`'s redirect, as the location it sends to. */
const redirectOf = async (promise: Promise<unknown>) => {
  const thrown = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  return thrown instanceof Response
    ? new URL(thrown.headers.get("Location")!, "https://x.invalid").pathname
    : thrown;
};

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  for (const f of [auth.getSession, auth.signOut, sync.closeSync, sync.countWaiting, sync.openSync, forget])
    f.mockClear();
  files.waitingCount.mockReset().mockResolvedValue(0);
  files.forgetDeviceFiles.mockReset().mockResolvedValue(undefined);
  auth.getSession.mockResolvedValue({ data: null, error: null });
  token.readable.mockResolvedValue(true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("requireSession with a sign-out pending", () => {
  it("signs out on the server first, answers signed out without asking, and clears the marker", async () => {
    localStorage.setItem(PENDING, "1");
    auth.signOut.mockResolvedValue({ data: { success: true }, error: null });
    expect(await redirectOf(requireSession(request()))).toBe("/sign-in");
    expect(auth.signOut).toHaveBeenCalledOnce();
    expect(auth.getSession).not.toHaveBeenCalled();
    expect(localStorage.getItem(PENDING)).toBeNull();
  });

  it("keeps the marker while the server can't be reached, still signed out", async () => {
    localStorage.setItem(PENDING, "1");
    auth.signOut.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await redirectOf(requireSession(request()))).toBe("/sign-in");
    expect(auth.getSession).not.toHaveBeenCalled();
    expect(localStorage.getItem(PENDING)).not.toBeNull();
  });

  it("keeps the marker on a server error", async () => {
    localStorage.setItem(PENDING, "1");
    auth.signOut.mockResolvedValue({ data: null, error: { status: 503 } });
    expect(await redirectOf(requireSession(request()))).toBe("/sign-in");
    expect(localStorage.getItem(PENDING)).not.toBeNull();
  });

  it("asks the server as usual with no marker", async () => {
    auth.getSession.mockResolvedValue(signedIn(USER, "s1"));
    const session = await requireSession(request());
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(session.user.id).toBe("u1");
  });
});

describe("wipeDevice waits for the device file wipe (B-1895)", () => {
  /** A file wipe that finishes when `finish` is called. */
  const heldWipe = () => {
    let finish = () => undefined as void;
    files.forgetDeviceFiles.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    return () => finish();
  };
  /** Whether `promise` has settled once pending work has run. */
  const settled = async (promise: Promise<unknown>) => {
    let done = false;
    void promise.then(() => (done = true));
    for (let i = 0; i < 20; i++) await Promise.resolve();
    return done;
  };

  it("resolves only after the file wipe has finished", async () => {
    const finish = heldWipe();
    const wiping = wipeDevice();
    expect(await settled(wiping)).toBe(false);
    finish();
    await wiping;
    expect(files.forgetDeviceFiles).toHaveBeenCalledOnce();
  });

  it("logs a file wipe that fails and still resolves", async () => {
    const failure = new Error("IndexedDB broke");
    files.forgetDeviceFiles.mockRejectedValue(failure);
    // Not done: a sign-out stays owed, and wipes again.
    expect(await wipeDevice()).toBe(false);
    expect(console.error).toHaveBeenCalledWith(expect.any(String), failure);
  });

  it("logs a file wipe that never finishes and resolves after the limit", async () => {
    vi.useFakeTimers();
    try {
      heldWipe();
      const wiping = wipeDevice();
      expect(await settled(wiping)).toBe(false);
      await vi.advanceTimersByTimeAsync(FILE_WIPE_WAIT_MS);
      await wiping;
      expect(console.error).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a pending sign-out names its session (B-730)", () => {
  it("is the session the last confirmed check recorded, read before the wipe forgets it", async () => {
    auth.getSession.mockResolvedValue(signedIn(USER, "s1"));
    await requireSession(request());
    const sessionId = confirmedSessionId();
    expect(sessionId).toBe("s1");
    await wipeDevice();
    expect(confirmedSessionId()).toBeNull();
    auth.signOut.mockRejectedValue(new TypeError("Failed to fetch"));
    await signOutOnServer(sessionId);
    expect(JSON.parse(localStorage.getItem(PENDING)!)).toMatchObject({ session: "s1" });
  });

  it("signs out when the cookie still holds that session", async () => {
    localStorage.setItem(PENDING, markerFor("s1"));
    auth.getSession.mockResolvedValue(signedIn(USER, "s1"));
    auth.signOut.mockResolvedValue({ data: { success: true }, error: null });
    expect(await redirectOf(requireSession(request()))).toBe("/sign-in");
    expect(auth.signOut).toHaveBeenCalledOnce();
    expect(localStorage.getItem(PENDING)).toBeNull();
  });

  it("keeps a newer session (a magic-link or invite sign-in) and drops the marker", async () => {
    localStorage.setItem(PENDING, markerFor("s1"));
    auth.getSession.mockResolvedValue(signedIn(OTHER, "s2"));
    const session = await requireSession(request());
    expect(session.user.id).toBe("u2");
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(localStorage.getItem(PENDING)).toBeNull();
    expect(confirmedSessionId()).toBe("s2");
  });

  it("drops the marker when the cookie holds no session", async () => {
    localStorage.setItem(PENDING, markerFor("s1"));
    expect(await redirectOf(requireSession(request()))).toBe("/sign-in");
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(localStorage.getItem(PENDING)).toBeNull();
  });

  it("stays pending offline, still signed out", async () => {
    localStorage.setItem(PENDING, markerFor("s1"));
    auth.getSession.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await redirectOf(requireSession(request()))).toBe("/sign-in");
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(PENDING)!)).toMatchObject({ session: "s1" });
  });
});

describe("a phone whose keychain can't be read", () => {
  beforeEach(() => token.readable.mockResolvedValue(false));

  it("keeps the cached user and their copy, asking the server nothing", async () => {
    localStorage.setItem("caretook:session-user", JSON.stringify(USER));
    localStorage.setItem(`caretook:session-confirmed:${USER.id}`, String(Date.now() - 60 * 60 * 1000));
    const session = await requireSession(request());
    expect(session.user.id).toBe(USER.id);
    expect(auth.getSession).not.toHaveBeenCalled();
    expect(sync.closeSync).not.toHaveBeenCalled();
    expect(forget).not.toHaveBeenCalled();
  });

  it.each([
    ["naming its session", markerFor("s1")],
    ["naming none", "1"],
  ])("leaves a sign-out (%s) owed to the server", async (_name, marker) => {
    localStorage.setItem(PENDING, marker);
    expect(await redirectOf(requireSession(request()))).toBe("/sign-in");
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(token.clear).not.toHaveBeenCalled();
    expect(localStorage.getItem(PENDING)).toBe(marker);
  });
});

describe("a sign-out the server is slow to answer", () => {
  const ended = { data: { success: true }, error: null };

  it("is owed from before the server is asked, and no more once it answers", async () => {
    let answer = (_: unknown) => {};
    auth.signOut.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const done = signOutOnServer("s1", USER.id);
    await vi.waitFor(() => expect(auth.signOut).toHaveBeenCalledOnce());
    // Quit here, the next start still finds it.
    expect(JSON.parse(localStorage.getItem(PENDING)!)).toMatchObject({ session: "s1", user: USER.id });
    answer(ended);
    await done;
    expect(localStorage.getItem(PENDING)).toBeNull();
  });

  it("ends after a few seconds, still owed, and its late answer clears no one's token", async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    token.clear.mockClear();
    let answer = (_: unknown) => {};
    auth.signOut.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const done = signOutOnServer("s1", USER.id);
    await vi.advanceTimersByTimeAsync(3_000);
    await done;
    answer(ended);
    await vi.advanceTimersByTimeAsync(0);
    expect(token.clear).not.toHaveBeenCalled();
    expect(localStorage.getItem(PENDING)).not.toBeNull();
  });
});

describe("a sign-out names whose it is", () => {
  const OWNER = "caretook:sync-owner";
  const CACHED = "caretook:session-user";
  /** The real /sign-out action's redirect, for a form's fields. */
  const signOut = (fields: Record<string, string> = {}) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    const post = new Request("https://caretook.invalid/sign-out", { method: "POST", body: form });
    return redirectOf(signOutAction({ request: post } as Parameters<typeof signOutAction>[0]));
  };
  /** The users the server was told to sign out (undefined: whoever the cookie is). */
  const named = () =>
    auth.signOut.mock.calls.map(
      ([options]) =>
        (options as { fetchOptions?: { headers?: Record<string, string> } } | undefined)?.fetchOptions
          ?.headers?.["x-caretook-user"],
    );
  const onDevice = (owner: typeof USER, cached: typeof USER) => {
    localStorage.setItem(OWNER, owner.id);
    localStorage.setItem(CACHED, JSON.stringify(cached));
  };
  const OTHERS = { data: null, error: { status: 401, code: "UNAUTHORIZED" } };

  beforeEach(() => {
    auth.signOut.mockReset();
    auth.signOut.mockResolvedValue({ data: { success: true }, error: null });
    sync.syncUserId.mockReturnValue(USER.id);
    onDevice(USER, USER);
  });
  afterEach(() => void sync.syncUserId.mockReturnValue(null));

  it("wipes the device and signs its user out", async () => {
    expect(await signOut({ userId: USER.id })).toBe("/sign-in");
    expect(sync.closeSync).toHaveBeenCalledWith();
    expect(named()).toEqual([USER.id]);
  });

  it("from the account menu, which names nobody, it's whose copy the tab has open", async () => {
    await signOut();
    expect(named()).toEqual([USER.id]);
  });

  it("from a page outside /app, it's whoever the cookie is", async () => {
    onDevice(OTHER, OTHER);
    expect(await signOut({ redirectTo: "/invite/fictional" })).toBe("/invite/fictional");
    expect(named()).toEqual([undefined]);
    expect(sync.closeSync).toHaveBeenCalledOnce();
  });

  it.each<[string, Record<string, string>, typeof USER, typeof USER]>([
    ["the copy and cached user", { userId: USER.id }, OTHER, OTHER],
    ["the copy (from the menu)", {}, OTHER, OTHER],
    ["the copy alone", {}, OTHER, USER],
    ["the cached user alone", {}, USER, OTHER],
  ])(
    "%s someone else's now: nothing is wiped or ended, and home loads afresh",
    async (_, form, owner, cached) => {
      onDevice(owner, cached);
      localStorage.setItem("caretook:settings-pending:u2", "fictional");
      const epoch = sessionEpoch();
      expect(await signOut(form)).toBe("/app");
      expect(sessionEpoch()).toBeGreaterThan(epoch);
      expect(sync.closeSync).not.toHaveBeenCalled();
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(localStorage.getItem(OWNER)).toBe(owner.id);
      expect(localStorage.getItem(CACHED)).toBe(JSON.stringify(cached));
      expect(localStorage.getItem("caretook:settings-pending:u2")).toBe("fictional");
      expect(localStorage.getItem(PENDING)).toBeNull();
    },
  );

  // A page outside /app shows the cookie's account, whose copy the device may
  // not have (a link's sign-in), so there the cookie says whose sign-out it is.
  const INVITE = { userId: USER.id, redirectTo: "/invite/fictional" };

  it.each([
    ["someone else's", () => Promise.resolve(signedIn(OTHER, "s2"))],
    ["ended", () => Promise.resolve({ data: null, error: null })],
    ["unknown (offline)", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])(
    "from the invite, the copy someone else's and the session %s: nothing is touched, and it's back to the invite",
    async (_, getSession) => {
      onDevice(OTHER, OTHER);
      localStorage.setItem("caretook:settings-pending:u2", "fictional");
      auth.getSession.mockImplementation(getSession);
      const epoch = sessionEpoch();
      expect(await signOut(INVITE)).toBe("/invite/fictional");
      expect(sessionEpoch()).toBeGreaterThan(epoch);
      expect(sync.closeSync).not.toHaveBeenCalled();
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(localStorage.getItem(OWNER)).toBe(OTHER.id);
      expect(localStorage.getItem("caretook:settings-pending:u2")).toBe("fictional");
      expect(localStorage.getItem(PENDING)).toBeNull();
    },
  );

  it("from the invite, a person still signed in signs out, whoever's copy was left", async () => {
    onDevice(OTHER, OTHER);
    auth.getSession.mockResolvedValue(signedIn(USER, "s1"));
    expect(await signOut(INVITE)).toBe("/invite/fictional");
    expect(sync.closeSync).toHaveBeenCalledOnce();
    expect(named()).toEqual([USER.id]);
  });

  it.each([
    ["nobody's copy", null],
    ["their own", USER],
  ])("from the invite, with %s here, only the cookie someone else's: the session stays", async (_, user) => {
    if (user) onDevice(user, user);
    else for (const key of [OWNER, CACHED]) localStorage.removeItem(key);
    auth.signOut.mockResolvedValue(OTHERS);
    expect(await signOut(INVITE)).toBe("/invite/fictional");
    expect(named()).toEqual([USER.id]);
    expect(localStorage.getItem(PENDING)).toBeNull();
  });

  it("from the invite, offline on their own copy, wipes it and is owed, as from /app", async () => {
    auth.signOut.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect(await signOut(INVITE)).toBe("/invite/fictional");
    expect(sync.closeSync).toHaveBeenCalledOnce();
    expect(JSON.parse(localStorage.getItem(PENDING)!)).toMatchObject({ user: USER.id });
  });

  describe("with no copy or cached user, and unsent changes kept", () => {
    const SETTINGS = "caretook:settings-pending:";
    const kept = (user: typeof USER) => {
      for (const key of [OWNER, CACHED]) localStorage.removeItem(key);
      localStorage.setItem(SETTINGS + user.id, "fictional");
      localStorage.setItem("caretook:pending-kept", String(Date.now()));
    };

    it("someone else's: a stale tab's sign-out leaves them", async () => {
      kept(OTHER);
      expect(await signOut()).toBe("/app");
      expect(localStorage.getItem(SETTINGS + OTHER.id)).toBe("fictional");
      expect(auth.signOut).not.toHaveBeenCalled();
    });

    it("their own (a lost session): they go", async () => {
      kept(USER);
      expect(await signOut()).toBe("/sign-in");
      expect(localStorage.getItem(SETTINGS + USER.id)).toBeNull();
    });
  });

  it("only the cookie someone else's: their own copy goes, the session stays and nothing is owed", async () => {
    auth.signOut.mockResolvedValue(OTHERS);
    expect(await signOut()).toBe("/sign-in");
    expect(sync.closeSync).toHaveBeenCalledWith();
    expect(named()).toEqual([USER.id]);
    expect(localStorage.getItem(PENDING)).toBeNull();
  });

  it("offline, the marker names the user; one naming no session never ends someone else's", async () => {
    auth.signOut.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await signOut();
    expect(JSON.parse(localStorage.getItem(PENDING)!)).toMatchObject({ session: null, user: USER.id });

    auth.signOut.mockResolvedValue(OTHERS);
    auth.getSession.mockResolvedValue(signedIn(OTHER, "s2"));
    const session = await requireSession(request());
    expect(session.user.id).toBe(OTHER.id);
    expect(named()).toEqual([USER.id, USER.id]);
    expect(localStorage.getItem(PENDING)).toBeNull();
  });
});

describe("endSession: the server ended the session", () => {
  beforeEach(() => localStorage.setItem("caretook:session-user", JSON.stringify(USER)));

  it("keeps the copy for its owner when changes wait to upload", async () => {
    sync.countWaiting.mockResolvedValue(2);
    expect(await endSession()).toBe("keep");
    expect(sync.closeSync).toHaveBeenCalledWith({ keep: true, userId: USER.id });
    expect(forget).toHaveBeenCalledWith({ keepPending: true, push: { pauseFor: USER.id } });
    expect(localStorage.getItem("caretook:session-user")).toBeNull();
  });

  it("wipes it with nothing waiting", async () => {
    sync.countWaiting.mockResolvedValue(0);
    expect(await endSession()).toBe("wipe");
    expect(sync.closeSync).toHaveBeenCalledWith();
    expect(forget).toHaveBeenCalledWith({ push: { pauseFor: USER.id } });
  });

  it("wipes it with only files waiting to upload, sparing that person's", async () => {
    sync.countWaiting.mockResolvedValue(0);
    files.waitingCount.mockResolvedValue(1);
    expect(await endSession()).toBe("wipe");
    expect(files.waitingCount).toHaveBeenCalledWith(USER.id);
    expect(forget).toHaveBeenCalledWith({ keepPending: { of: USER.id }, push: { pauseFor: USER.id } });
  });

  it("is what a signed-out answer does for a cached user", async () => {
    sync.countWaiting.mockResolvedValue(1);
    expect(await redirectOf(requireSession(request()))).toBe("/sign-in");
    expect(sync.closeSync).toHaveBeenCalledWith({ keep: true, userId: USER.id });
  });
});

describe("whose reminders on a phone outlast a wipe", () => {
  it("nobody's when the person signs out", async () => {
    localStorage.setItem("caretook:session-user", JSON.stringify(USER));
    await wipeDevice();
    expect(forget).toHaveBeenCalledWith({});
  });

  it("the owner's, as they are, when their kept copy's time is up", async () => {
    localStorage.setItem("caretook:sync-owner", USER.id);
    localStorage.setItem("caretook:sync-kept", "1000");
    await expireKeptCopy(1001 + KEPT_COPY_LIMIT_MS);
    expect(forget).toHaveBeenCalledWith({ push: { keepFor: USER.id } });
  });
});

describe("a fresh session's background recheck finds it ended (B-869)", () => {
  const TIMELINE = "https://caretook.invalid/app/groups/g1/timeline";
  const FILTERED = `${TIMELINE}?kind=symptom`;
  const signInBackTo = (path: string) => `/sign-in?${new URLSearchParams({ redirectTo: path }).toString()}`;

  /** Signed in and confirmed 5 minutes ago (fresh, due a recheck), on the timeline; the recheck's answer held. */
  const freshOnTimeline = async () => {
    const location = { href: TIMELINE, assign: vi.fn(), reload: vi.fn() };
    vi.stubGlobal("window", { location });
    auth.getSession.mockResolvedValueOnce(signedIn(USER, "s1"));
    await requireSession(new Request(TIMELINE));
    localStorage.setItem(`caretook:session-confirmed:${USER.id}`, String(Date.now() - 5 * 60 * 1000));
    let answer = (_: unknown) => undefined as void;
    auth.getSession.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const ended = async () => {
      answer({ data: null, error: null });
      await vi.waitFor(() => expect(location.assign).toHaveBeenCalled());
    };
    return { location, ended };
  };

  it("goes ahead without waiting for the server", async () => {
    const { location, ended } = await freshOnTimeline();
    const session = await requireSession(new Request(FILTERED));
    expect(session.user.id).toBe(USER.id);
    expect(location.assign).not.toHaveBeenCalled();
    await ended();
  });

  it("answering before the navigation has changed the address: sign-in comes back to where it was going", async () => {
    const { location, ended } = await freshOnTimeline();
    await requireSession(new Request(FILTERED));
    await ended();
    expect(location.assign).toHaveBeenCalledWith(signInBackTo("/app/groups/g1/timeline?kind=symptom"));
  });

  it("answering once the user has moved on: sign-in comes back to where they are now", async () => {
    const { location, ended } = await freshOnTimeline();
    await requireSession(new Request(FILTERED));
    location.href = "https://caretook.invalid/app/groups/g1/todos";
    await ended();
    expect(location.assign).toHaveBeenCalledWith(signInBackTo("/app/groups/g1/todos"));
  });
});

describe("updateSessionUser: a name the server took", () => {
  it("shows in the known session and the cached user, without asking again", async () => {
    auth.getSession.mockResolvedValue(signedIn(USER, "s1"));
    await requireSession(request());
    updateSessionUser({ name: "Fictional Renamed" });
    const session = await requireSession(request());
    expect(session.user).toMatchObject({ id: "u1", name: "Fictional Renamed", email: USER.email });
    expect(auth.getSession).toHaveBeenCalledOnce();
    expect(JSON.parse(localStorage.getItem("caretook:session-user")!)).toMatchObject({
      name: "Fictional Renamed",
    });
  });
});

describe("pageSessionUser: a change storage didn't take", () => {
  const told = vi.fn();
  let stop = () => {};
  beforeEach(() => {
    told.mockClear();
    stop = onSessionUser(told);
  });
  afterEach(() => stop());
  /** The page's storage as it is, but every write refused. */
  const refuseWrites = () => {
    const { localStorage: storage } = globalThis;
    vi.stubGlobal(
      "localStorage",
      new Proxy(storage, {
        get: (target, key) =>
          key === "setItem"
            ? () => {
                throw new DOMException("full", "QuotaExceededError");
              }
            : (Reflect.get(target, key) as unknown),
      }),
    );
    return storage;
  };
  const turnOn = async () => {
    await requireSession(request());
    told.mockClear();
    updateSessionUser({ twoFactorEnabled: true });
    expect(told).toHaveBeenCalled();
    expect(pageSessionUser()).toMatchObject({ id: "u1", twoFactorEnabled: true });
  };

  it("is told with storage full, until storage says otherwise", async () => {
    auth.getSession.mockResolvedValue(signedIn(USER, "s1"));
    await requireSession(request());
    const stored = localStorage.getItem("caretook:session-user")!;
    const storage = refuseWrites();
    await turnOn();
    updateSessionUser({ name: "Fictional Renamed" });
    expect(pageSessionUser()).toMatchObject({ name: "Fictional Renamed", twoFactorEnabled: true });
    // Another tab signed someone else in.
    storage.setItem("caretook:session-user", JSON.stringify(OTHER));
    expect(pageSessionUser()?.id).toBe("u2");
    // Dropped for good: the same words as before bring back the stored user alone.
    storage.setItem("caretook:session-user", stored);
    expect(pageSessionUser()).toEqual(JSON.parse(stored));
  });

  it("outlasts a session check that gets no answer, with storage full", async () => {
    auth.getSession.mockResolvedValue(signedIn(USER, "s1"));
    await requireSession(request());
    refuseWrites();
    await turnOn();
    auth.getSession.mockRejectedValue(new TypeError("Failed to fetch"));
    sessionChanged();
    expect((await requireSession(request())).user).toMatchObject({ id: "u1", twoFactorEnabled: true });
    expect(pageSessionUser()).toMatchObject({ id: "u1", twoFactorEnabled: true });
  });

  it("is told with storage blocked, and nothing is written", async () => {
    auth.getSession.mockResolvedValue(signedIn(USER, "s1"));
    refuseWrites();
    await turnOn();
    expect(localStorage.getItem("caretook:session-user")).toBeNull();
  });
});

describe("unsent settings changes outlive a session the server ended", () => {
  const MARK = "caretook:pending-kept";
  const KEYS = [
    "caretook:settings-pending:u1",
    "caretook:avatar-pending:u1",
    "caretook:calendar-pending:u1:g1",
  ];
  const left = () => [...KEYS, MARK].filter((key) => localStorage.getItem(key) !== null);
  const signedInAs = (user: typeof USER) =>
    localStorage.setItem("caretook:session-user", JSON.stringify(user));
  const leaveChanges = () => {
    for (const key of KEYS) localStorage.setItem(key, "fictional");
  };

  beforeEach(async () => {
    sync.countWaiting.mockResolvedValue(0);
    // Another test's session isn't still known to this page.
    await wipeDevice();
    signedInAs(USER);
    leaveChanges();
  });
  afterEach(() => void sync.openSync.mockImplementation((userId: string) => Promise.resolve({ userId })));

  it("a signed-out answer keeps them, marked", async () => {
    expect(await redirectOf(requireSession(request()))).toBe("/sign-in");
    expect(left()).toEqual([...KEYS, MARK]);
    expect(localStorage.getItem("caretook:session-user")).toBeNull();
  });

  it("the same person's session check leaves them for the open", async () => {
    await endSession();
    auth.getSession.mockResolvedValue(signedIn(USER, "s2"));
    await requireSession(request());
    expect(left()).toEqual([...KEYS, MARK]);
  });

  it("someone else's session check deletes them before the database opens", async () => {
    await endSession();
    let atOpen: string[] | null = null;
    sync.openSync.mockImplementation((userId: string) => {
      atOpen = left();
      return Promise.resolve({ userId });
    });
    auth.getSession.mockResolvedValue(signedIn(OTHER, "s2"));
    await requireSession(request());
    expect(atOpen).toEqual([]);
  });

  it("someone else's session check deletes them even when the database can't open", async () => {
    await endSession();
    sync.openSync.mockImplementation(() => Promise.reject(new Error("no database")));
    auth.getSession.mockResolvedValue(signedIn(OTHER, "s2"));
    await expect(requireSession(request())).rejects.toThrow("no database");
    expect(left()).toEqual([]);
  });

  it("someone else's check leaves a kept copy's changes to the open", async () => {
    sync.countWaiting.mockResolvedValue(1);
    await endSession();
    // The faked close leaves no mark of its own.
    localStorage.setItem("caretook:sync-kept", String(Date.now()));
    sync.openSync.mockImplementation(() => Promise.reject(new Error("no database")));
    auth.getSession.mockResolvedValue(signedIn(OTHER, "s2"));
    await expect(requireSession(request())).rejects.toThrow("no database");
    expect(left()).toEqual(KEYS);
  });

  it("a second ended session doesn't restart the clock", async () => {
    await endSession();
    localStorage.setItem(MARK, "12345");
    signedInAs(USER);
    await endSession();
    expect(localStorage.getItem(MARK)).toBe("12345");
    expect(left()).toEqual([...KEYS, MARK]);
  });

  it("at the limit they stay, past it they go", async () => {
    await endSession();
    localStorage.setItem(MARK, "1000");
    await expireKeptCopy(1000 + KEPT_COPY_LIMIT_MS);
    expect(left()).toEqual([...KEYS, MARK]);
    await expireKeptCopy(1001 + KEPT_COPY_LIMIT_MS);
    expect(left()).toEqual([]);
  });

  it("the app's start expires them, before asking who is signed in", async () => {
    await endSession();
    localStorage.setItem(MARK, "1000");
    auth.getSession.mockRejectedValue(new TypeError("Failed to fetch"));
    await requireSession(request()).catch(() => undefined);
    expect(left()).toEqual([]);
  });

  it("an unreadable mark counts as past the limit", async () => {
    await endSession();
    localStorage.setItem(MARK, "fictional");
    await expireKeptCopy();
    expect(left()).toEqual([]);
  });

  it("expiry never touches a signed-in user's choice, but does anyone else's", async () => {
    await endSession();
    localStorage.setItem(MARK, "1000");
    signedInAs(USER);
    await expireKeptCopy();
    expect(left().filter((key) => key !== MARK)).toEqual(KEYS);
    signedInAs(OTHER);
    await expireKeptCopy();
    expect(left()).toEqual([]);
  });

  it("with no mark and nobody's data on the device, they go at the next start", async () => {
    localStorage.removeItem("caretook:session-user");
    await expireKeptCopy();
    expect(left()).toEqual([]);
  });

  it.each(["caretook:session-user", "caretook:sync-kept", "caretook:sync-owner"])(
    "with no mark but a %s, they stay",
    async (key) => {
      localStorage.removeItem("caretook:session-user");
      localStorage.setItem(key, key.endsWith("kept") ? String(Date.now()) : "u1");
      await expireKeptCopy();
      expect(left()).toEqual(KEYS);
    },
  );

  const signOut = () =>
    signOutAction({
      request: new Request("https://caretook.invalid/sign-out", { method: "POST" }),
    } as Parameters<typeof signOutAction>[0]).catch(() => undefined);

  it("an explicit sign-out (an account deletion's too) deletes them and the mark", async () => {
    await endSession();
    auth.signOut.mockResolvedValue({ data: { success: true }, error: null });
    await signOut();
    expect(left()).toEqual([]);
  });

  it("an offline sign-out finished later leaves none, nor any written since", async () => {
    await endSession();
    auth.signOut.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await signOut();
    expect(left()).toEqual([]);
    // A page still open writes one more before the server hears of it.
    leaveChanges();
    auth.signOut.mockResolvedValue({ data: { success: true }, error: null });
    expect(await redirectOf(requireSession(request()))).toBe("/sign-in");
    expect(localStorage.getItem(PENDING)).toBeNull();
    expect(left()).toEqual([]);
  });

  it.each(["answer", "refusal"])("a settings save's late %s clears nothing kept", async (late) => {
    localStorage.removeItem(KEYS[0]!);
    let settle = () => undefined as void;
    me.updatePreferences.mockReturnValue(
      new Promise((resolve, reject) => {
        settle = () => (late === "answer" ? resolve({}) : reject(new ORPCError("BAD_REQUEST")));
      }),
    );
    const saving = saveSettings("u1", { easyMode: "easy" });
    await endSession();
    settle();
    await saving.catch(() => undefined);
    expect(localStorage.getItem(KEYS[0]!)).toBe(JSON.stringify({ easyMode: "easy" }));
  });

  it.each(["answer", "refusal"])("an avatar save's late %s clears nothing kept", async (late) => {
    const choice = { color: "teal", icon: null } as unknown as Parameters<typeof saveMyAvatar>[1];
    let settle = () => undefined as void;
    me.setAvatar.mockReturnValue(
      new Promise((resolve, reject) => {
        settle = () =>
          late === "answer" ? resolve({ avatar: choice }) : reject(new ORPCError("BAD_REQUEST"));
      }),
    );
    const saving = saveMyAvatar("u1", choice);
    await endSession();
    settle();
    await saving.catch(() => undefined);
    expect(localStorage.getItem(KEYS[1]!)).toBe(JSON.stringify(choice));
  });

  it.each(["the mark", "a change"])(
    "storage that refuses %s keeps nothing, and the wipe completes",
    async (which) => {
      const storage = localStorage;
      const refuses = which === "the mark" ? MARK : KEYS[1]!;
      vi.stubGlobal(
        "localStorage",
        new Proxy(storage, {
          get: (target, name) =>
            name === "setItem"
              ? (key: string, value: string) => {
                  if (key === refuses) throw new DOMException("full", "QuotaExceededError");
                  target.setItem(key, value);
                }
              : (Reflect.get(target, name) as unknown),
        }),
      );
      expect(await endSession()).toBe("wipe");
      expect(left()).toEqual([]);
      expect(localStorage.getItem("caretook:session-user")).toBeNull();
      expect(sync.closeSync).toHaveBeenCalledWith();
    },
  );

  it("storage that throws at everything still lets the wipe complete", async () => {
    const throws = () => {
      throw new DOMException("denied", "SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: throws, setItem: throws, removeItem: throws, key: throws });
    expect(await endSession()).toBe("wipe");
    expect(sync.closeSync).toHaveBeenCalledWith();
  });
});

describe("an answer that is no longer the newest", () => {
  const USER_KEY = "caretook:session-user";
  const SESSION = "caretook:session-id";
  const asked = () => auth.getSession.mock.calls.length;

  /** This page's check, its answer held; what's answered after it is `next`. */
  const heldCheck = async (next: unknown) => {
    // Each test is a page of its own.
    sessionChanged();
    let answer = (_: unknown) => undefined as void;
    auth.getSession.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const session = requireSession(request());
    session.catch(() => undefined);
    await vi.waitFor(() => expect(asked()).toBe(1));
    if (next instanceof Error) auth.getSession.mockRejectedValue(next);
    else auth.getSession.mockResolvedValue(next);
    return { session, answer };
  };
  /** Another tab signs `user` in: what its check leaves on the device. */
  const otherTab = (user: typeof USER, sessionId: string) => {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    localStorage.setItem(`caretook:session-confirmed:${user.id}`, String(Date.now()));
    localStorage.setItem(SESSION, sessionId);
  };
  const cached = () => (JSON.parse(localStorage.getItem(USER_KEY) ?? "null") as { id: string } | null)?.id;

  for (const before of [USER, null])
    it(`never replaces the next person another tab signed in (${before ? "with" : "with no"} user cached)`, async () => {
      if (before) otherTab(before, "s1");
      const check = await heldCheck(signedIn(OTHER, "s2"));
      otherTab(OTHER, "s2");
      localStorage.setItem(`caretook:settings-pending:${OTHER.id}`, "fictional");
      localStorage.setItem("caretook:pending-kept", String(Date.now()));
      check.answer(signedIn(USER, "s1"));
      expect((await check.session).user.id).toBe(OTHER.id);
      expect(sync.openSync.mock.calls).toEqual([[OTHER.id]]);
      expect(cached()).toBe(OTHER.id);
      expect(localStorage.getItem(SESSION)).toBe("s2");
      // Nor does it delete what's kept for them.
      expect(localStorage.getItem(`caretook:settings-pending:${OTHER.id}`)).toBe("fictional");
    });

  it("with no network after it, the device stays the next person's", async () => {
    otherTab(USER, "s1");
    const check = await heldCheck(new TypeError("Failed to fetch"));
    otherTab(OTHER, "s2");
    check.answer(signedIn(USER, "s1"));
    expect((await check.session).user.id).toBe(OTHER.id);
    expect(cached()).toBe(OTHER.id);
    // The check that used to switch back once.
    sessionChanged();
    expect((await requireSession(request())).user.id).toBe(OTHER.id);
    expect(sync.openSync).not.toHaveBeenCalledWith(USER.id);
  });

  it("saying the first session ended never ends the next person's", async () => {
    otherTab(USER, "s1");
    const check = await heldCheck(signedIn(OTHER, "s2"));
    otherTab(OTHER, "s2");
    check.answer({ data: null, error: null });
    expect((await check.session).user.id).toBe(OTHER.id);
    expect(sync.closeSync).not.toHaveBeenCalled();
    expect(forget).not.toHaveBeenCalled();
  });

  it("a sign-in on this page meanwhile: the check answers with who signed in", async () => {
    otherTab(USER, "s1");
    const check = await heldCheck(signedIn(OTHER, "s2"));
    sessionChanged();
    check.answer(signedIn(USER, "s1"));
    expect((await check.session).user.id).toBe(OTHER.id);
    expect(sync.openSync.mock.calls).toEqual([[OTHER.id]]);
  });

  it("a sign-out in another tab meanwhile: the person isn't cached again", async () => {
    otherTab(USER, "s1");
    const check = await heldCheck({ data: null, error: null });
    localStorage.removeItem(USER_KEY);
    check.answer(signedIn(USER, "s1"));
    expect(await redirectOf(check.session)).toBe("/sign-in");
    expect(cached()).toBeUndefined();
    expect(sync.openSync).not.toHaveBeenCalled();
  });

  it("the same person signing in again in another tab: one answer is enough", async () => {
    otherTab(USER, "s1");
    const check = await heldCheck(signedIn(OTHER, "s2"));
    otherTab({ ...USER, name: "Fictional New Name" }, "s1b");
    check.answer(signedIn(USER, "s1b"));
    expect((await check.session).user.id).toBe(USER.id);
    expect(asked()).toBe(1);
  });

  for (const [days, where] of [
    [2, "in"],
    [4, "/sign-in"],
  ] as const)
    it(`offline, ${days} days after the last confirmed check: ${where}, asking once`, async () => {
      otherTab(USER, "s1");
      localStorage.setItem(
        `caretook:session-confirmed:${USER.id}`,
        String(Date.now() - days * 24 * 60 * 60 * 1000),
      );
      sessionChanged();
      auth.getSession.mockRejectedValue(new TypeError("Failed to fetch"));
      const went = requireSession(request()).then(() => "in");
      expect(await (where === "in" ? went : redirectOf(went))).toBe(where);
      expect(asked()).toBe(1);
    });
});
