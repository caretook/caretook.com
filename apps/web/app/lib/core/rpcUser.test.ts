import { NO_AVATAR_CHOICE } from "@caretook/data/schema";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { appUrls } from "../app-shell/appUrls";
import { forgetSettings, loadSettings, saveSettings } from "../app-shell/me";
import { forgetMyAvatar, saveMyAvatar } from "../app-shell/myAvatar";
import { sessionEpoch } from "../auth/sessionEpoch";
import {
  forgetCalendarSettings,
  loadCalendarSettings,
  saveCalendarSettings,
} from "../calendars/calendarSettings";
import { rpc } from "./rpc";

// A tab still showing one person while the cookie is already someone else's
// (they signed in elsewhere in this browser, and nothing here has checked
// yet). The server is a stand-in: it answers as the cookie's user, and as a
// lost session to a call that names anyone else (packages/api's handler.ts).
// useMyAvatar's retries are in avatarCard.browser.test.tsx.

const FIRST = "u1";
const SECOND = "u2";
const GROUP = "g1";
const request = new Request(`http://localhost${appUrls.timeline(GROUP)}`);
const JADE = { color: "jade", icon: "bird" } as const;

const store = new Map<string, string>();
const storage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
  removeItem: (key: string) => void store.delete(key),
};
vi.stubGlobal(
  "localStorage",
  new Proxy(storage, {
    ownKeys: () => [...store.keys()],
    getOwnPropertyDescriptor: (_target, key) =>
      typeof key === "string" && store.has(key)
        ? { enumerable: true, configurable: true, value: store.get(key) }
        : undefined,
  }),
);
vi.stubGlobal("window", { location: { origin: "http://localhost" } });

/** Whose session the cookie holds; null is a lost one. */
let cookie: string | null;
/** Every call that reached someone's account: whose, and what. */
let reached: { user: string; path: string }[];
/** The header of each call, answered or refused. */
let named: (string | null)[];

const ANSWERS: Record<string, unknown> = {
  "me/get": { timelineView: "cards", avatar: JADE },
  "me/setAvatar": { avatar: JADE },
  "me/updatePreferences": {},
  "calendars/settings/get": { groupId: GROUP, remindersOn: true },
  "calendars/settings/update": { groupId: GROUP, remindersOn: true },
};

vi.stubGlobal("fetch", (input: Request) => {
  const path = new URL(input.url).pathname.slice("/rpc/".length);
  const user = input.headers.get("x-caretook-user");
  named.push(user);
  if (cookie === null || (user !== null && user !== cookie)) {
    const json = { defined: false, code: "UNAUTHORIZED", status: 401, message: "Unauthorized" };
    return Promise.resolve(Response.json({ json, meta: [] }, { status: 401 }));
  }
  reached.push({ user: cookie, path });
  return Promise.resolve(Response.json({ json: ANSWERS[path] ?? null, meta: [] }));
});
afterAll(() => vi.unstubAllGlobals());

const put = (key: string, value: unknown) => store.set(key, JSON.stringify(value));
const stored = (key: string) => JSON.parse(store.get(key) ?? "null") as unknown;
/** Everything the device holds, to compare before and after. */
const device = () => Object.fromEntries(store);
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => {
  forgetMyAvatar();
  forgetSettings();
  forgetCalendarSettings();
  store.clear();
  cookie = SECOND;
  reached = [];
  named = [];
});

describe("the avatar, under someone else's session", () => {
  const PENDING = `caretook:avatar-pending:${FIRST}`;

  it("a save reaches nobody and stays pending", async () => {
    expect(await saveMyAvatar(FIRST, JADE)).toBe("pending");
    expect(reached).toEqual([]);
    expect(device()).toEqual({ [PENDING]: JSON.stringify(JADE) });
  });

  it("a later save sends only the latest choice, once the first person is back", async () => {
    await saveMyAvatar(FIRST, JADE);
    cookie = FIRST;
    expect(await saveMyAvatar(FIRST, NO_AVATAR_CHOICE)).toBe("saved");
    expect(reached).toEqual([{ user: FIRST, path: "me/setAvatar" }]);
    expect(stored(PENDING)).toBeNull();
  });
});

describe("the settings, under someone else's session", () => {
  const PENDING = `caretook:settings-pending:${FIRST}`;
  const CACHE = `caretook:settings:${FIRST}`;
  const CHANGE = { timelineView: "rows" } as const;

  it("a save reaches nobody and stays pending", async () => {
    expect(await saveSettings(FIRST, CHANGE)).toBe("pending");
    expect(reached).toEqual([]);
    expect(stored(PENDING)).toEqual(CHANGE);
  });

  it("a load's retry of a pending change reaches nobody, and caches nothing of theirs", async () => {
    put(CACHE, CHANGE);
    put(PENDING, CHANGE);
    const before = device();
    await loadSettings(request, FIRST);
    await settled();
    expect(reached).toEqual([]);
    expect(device()).toEqual(before);
  });

  it("a load with nothing pending caches nothing of theirs", async () => {
    put(CACHE, CHANGE);
    const before = device();
    await loadSettings(request, FIRST);
    await settled();
    expect(reached).toEqual([]);
    expect(device()).toEqual(before);
  });

  it("a load with no copy goes to sign-in, as with a lost session", async () => {
    const thrown: unknown = await loadSettings(request, FIRST).catch((e: unknown) => e);
    expect((thrown as Response).headers.get("location")).toMatch(/^\/sign-in/);
    expect(device()).toEqual({});
  });

  it("what stayed pending is sent by the first person's next load", async () => {
    await saveSettings(FIRST, CHANGE);
    cookie = FIRST;
    await loadSettings(request, FIRST);
    await vi.waitFor(() => expect(stored(PENDING)).toBeNull());
    expect(reached.map(({ user }) => user)).not.toContain(SECOND);
  });
});

describe("the calendar settings, under someone else's session", () => {
  const PENDING = `caretook:calendar-pending:${FIRST}:${GROUP}`;
  const CHANGE = { remindersOn: true };
  const load = () => loadCalendarSettings(request, FIRST, GROUP).catch((e: unknown) => e);

  it("a save reaches nobody and stays pending", async () => {
    expect(await saveCalendarSettings(FIRST, GROUP, CHANGE)).toBe("pending");
    expect(reached).toEqual([]);
    expect(device()).toEqual({ [PENDING]: JSON.stringify(CHANGE) });
  });

  it.each([
    ["a load's retry of a pending change", true],
    ["a load with nothing pending", false],
  ])("%s reaches nobody, caches nothing of theirs and goes to sign-in", async (_name, pending) => {
    if (pending) put(PENDING, CHANGE);
    const before = device();
    const thrown = await load();
    expect(reached).toEqual([]);
    expect(device()).toEqual(before);
    expect((thrown as Response).headers.get("location")).toMatch(/^\/sign-in/);
  });

  it("what stayed pending is sent by the first person's next load", async () => {
    await saveCalendarSettings(FIRST, GROUP, CHANGE);
    cookie = FIRST;
    await load();
    expect(stored(PENDING)).toBeNull();
    expect(reached.map(({ user }) => user)).not.toContain(SECOND);
  });
});

describe("the next session check, after a refusal", () => {
  // A load sent to sign-in comes straight back where there's a session: with
  // this page's old answer it would be refused and sent there again, and again.
  it.each([SECOND, null])("asks the server, with the cookie %s's", async (whose) => {
    cookie = whose;
    const before = sessionEpoch();
    await saveMyAvatar(FIRST, JADE);
    expect(sessionEpoch()).toBeGreaterThan(before);
  });

  it("doesn't after an answer", async () => {
    cookie = FIRST;
    const before = sessionEpoch();
    await saveMyAvatar(FIRST, JADE);
    expect(sessionEpoch()).toBe(before);
  });
});

describe("a call that names nobody", () => {
  it("sends no user, and is answered as the cookie's", async () => {
    await rpc.me.get();
    expect(named).toEqual([null]);
    expect(reached).toEqual([{ user: SECOND, path: "me/get" }]);
  });
});
