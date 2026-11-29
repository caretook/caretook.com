import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { confirmedSessionId, signOutOnServer } from "./pendingSignOut";
import { endSession, requireSession, updateSessionUser, wipeDevice } from "./session";

// The session check's two new duties (B-290), with the
// server and the local database faked:
// - a sign-out left pending offline is finished first, and the answer is
//   signed out without asking who is signed in; the marker clears only once
//   the server has the sign-out (a marker naming no session, as "1" here);
// - a marker naming its session (B-730) asks first whose session the cookie
//   holds: the same is signed out, a newer one kept, none drops the marker;
// - a session the server ended keeps the local copy for its owner when
//   changes wait to upload, else wipes it.

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  signOut: vi.fn(),
}));
const sync = vi.hoisted(() => ({
  closeSync: vi.fn((_options?: { keep?: boolean }) => Promise.resolve()),
  countWaiting: vi.fn(() => Promise.resolve(0)),
  openSync: vi.fn((userId: string) => Promise.resolve({ userId })),
}));
const forget = vi.hoisted(() => vi.fn((_options?: { keepPending?: boolean }) => undefined));

vi.mock("./auth-client", () => ({ authClient: auth }));
vi.mock("../sync", () => sync);
vi.mock("./forgetUserData", () => ({ forgetUserData: forget }));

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
  auth.getSession.mockResolvedValue({ data: null, error: null });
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

describe("endSession: the server ended the session", () => {
  beforeEach(() => localStorage.setItem("caretook:session-user", JSON.stringify(USER)));

  it("keeps the copy for its owner when changes wait to upload", async () => {
    sync.countWaiting.mockResolvedValue(2);
    expect(await endSession()).toBe("keep");
    expect(sync.closeSync).toHaveBeenCalledWith({ keep: true });
    expect(forget).toHaveBeenCalledWith({ keepPending: true });
    expect(localStorage.getItem("caretook:session-user")).toBeNull();
  });

  it("wipes it with nothing waiting", async () => {
    sync.countWaiting.mockResolvedValue(0);
    expect(await endSession()).toBe("wipe");
    expect(sync.closeSync).toHaveBeenCalledWith();
    expect(forget).toHaveBeenCalledWith();
  });

  it("is what a signed-out answer does for a cached user", async () => {
    sync.countWaiting.mockResolvedValue(1);
    expect(await redirectOf(requireSession(request()))).toBe("/sign-in");
    expect(sync.closeSync).toHaveBeenCalledWith({ keep: true });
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
