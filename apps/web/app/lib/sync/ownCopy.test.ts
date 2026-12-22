import type { PowerSyncBackendConnector } from "@powersync/web";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionEpoch } from "../auth/sessionEpoch";
import { open } from "./client";

// What PowerSync asks of a tab that opened the first person's copy, while the
// cookie, or the file itself (another tab wiped it and made someone else its
// owner), is another person's. The server is a stand-in, as in
// core/rpcUser.test.ts: it answers as the cookie's user, and as a lost session
// to a call that names anyone else. Not saved's "Try again" is in
// routes/app/settings/not-saved/notSaved.browser.test.tsx.

vi.hoisted(() => vi.stubGlobal("window", { location: { origin: "http://localhost" } }));

const seen = vi.hoisted(() => ({ connectors: [] as unknown[] }));
vi.mock("@powersync/web", () => ({
  PowerSyncDatabase: class {
    init = () => Promise.resolve();
    disconnectAndClear = () => Promise.resolve();
    execute = () => Promise.resolve();
    disconnect = () => Promise.resolve();
    connect = (connector: unknown) => Promise.resolve(void seen.connectors.push(connector));
  },
}));
vi.mock("@powersync/drizzle-driver", () => ({
  DrizzleAppSchema: class {},
  wrapPowerSyncWithDrizzle: () => ({}),
}));
vi.mock("./schema", () => ({ drizzleSchema: {}, powerSyncSchema: {} }));
vi.mock("./pageCache", () => ({ releaseSyncLocksWhenCached: () => undefined }));
vi.mock("../search/searchTables.sync", () => ({ dropSearchTables: () => Promise.resolve() }));
vi.mock("../auth/auth-client", () => ({ authClient: { $fetch: () => tokenRequest() } }));
vi.mock("../../components/ui/toastQueue", () => ({ toast: () => "", dismissToast: () => undefined }));

const FIRST = "u1";
const SECOND = "u2";
const OWNER_KEY = "caretook:sync-owner";

const base64url = (value: unknown) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
/** A token as Better Auth signs one (`sub` and more); `note` varies its length and characters. */
const tokenOf = (sub: unknown, note = "") => `${base64url({ alg: "EdDSA" })}.${base64url({ sub, note })}.sig`;

/** Whose session the cookie holds; null is a lost one. */
let cookie: string | null;
let tokenRequests: number;
/** The token the server gives, in place of the cookie's own. */
let token: string | null;
/** Runs while a request is on its way. */
let meanwhile: () => void;
/** Whose account each upload reached. */
let reached: string[];
/** The upload's answer, when not "applied". */
let answer: (() => Response | Promise<Response>) | null;

const tokenRequest = () => {
  tokenRequests++;
  const by = cookie;
  meanwhile();
  return Promise.resolve(
    by === null
      ? { data: null, error: { status: 401 } }
      : { data: { token: token ?? tokenOf(by) }, error: null },
  );
};

vi.stubGlobal("fetch", (input: Request) => {
  const named = input.headers.get("x-caretook-user");
  if (cookie === null || (named !== null && named !== cookie)) {
    const json = { defined: false, code: "UNAUTHORIZED", status: 401, message: "Unauthorized" };
    return Promise.resolve(Response.json({ json, meta: [] }, { status: 401 }));
  }
  reached.push(cookie);
  meanwhile();
  return Promise.resolve(
    answer?.() ?? Response.json({ json: { results: [{ id: "e1", status: "applied" }] }, meta: [] }),
  );
});

const store = new Map<string, string>();
const storage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
  removeItem: (key: string) => void store.delete(key),
};
const blocked = () => {
  throw new Error("Storage is blocked");
};
vi.stubEnv("VITE_POWERSYNC_URL", "https://sync.example.com");
afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const complete = vi.fn(() => Promise.resolve());
const recorded = vi.fn(() => Promise.resolve());
/** A queue of one change. */
const queue = {
  getClientId: () => Promise.resolve("device"),
  getCrudBatch: () =>
    Promise.resolve({
      crud: [{ clientId: 1, id: "e1", op: "PUT", table: "todo", opData: { title: "Fictional" } }],
      complete,
    }),
  writeTransaction: recorded,
  getOptional: () => Promise.resolve(null),
};

const openFor = async (userId: string) => {
  await open(userId);
  const connector = seen.connectors.at(-1) as PowerSyncBackendConnector;
  return {
    upload: () => connector.uploadData(queue as never),
    credentials: () => connector.fetchCredentials(),
  };
};

const untouched = () => {
  expect(complete).not.toHaveBeenCalled();
  expect(recorded).not.toHaveBeenCalled();
};

beforeEach(() => {
  vi.stubGlobal("localStorage", storage);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  store.clear();
  store.set(OWNER_KEY, FIRST);
  cookie = FIRST;
  token = null;
  answer = null;
  meanwhile = () => undefined;
  tokenRequests = 0;
  reached = [];
  complete.mockClear();
  recorded.mockClear();
});

describe("an upload", () => {
  it("under another person's session reaches nobody; the queue stays and the session is asked about", async () => {
    const tab = await openFor(FIRST);
    cookie = SECOND;
    const before = sessionEpoch();
    await expect(tab.upload()).rejects.toMatchObject({ status: 401 });
    expect(reached).toEqual([]);
    untouched();
    expect(sessionEpoch()).toBeGreaterThan(before);
  });

  it("with no session keeps the queue, as before", async () => {
    const tab = await openFor(FIRST);
    cookie = null;
    await expect(tab.upload()).rejects.toMatchObject({ status: 401 });
    untouched();
  });

  it("goes out on the same connection once the first person is back", async () => {
    const tab = await openFor(FIRST);
    cookie = SECOND;
    await expect(tab.upload()).rejects.toThrow();
    cookie = FIRST;
    await tab.upload();
    expect(reached).toEqual([FIRST]);
    expect(complete).toHaveBeenCalledOnce();
  });

  it("from a file now someone else's is never sent, even in the first person's own session", async () => {
    const tab = await openFor(FIRST);
    store.set(OWNER_KEY, SECOND);
    const before = sessionEpoch();
    await expect(tab.upload()).rejects.toMatchObject({ status: 401 });
    expect(reached).toEqual([]);
    untouched();
    expect(sessionEpoch()).toBeGreaterThan(before);
  });

  it.each([
    ["applied", null],
    [
      "refused",
      () =>
        Response.json({
          json: { results: [{ id: "e1", status: "rejected", code: "todoService:invalid" }] },
          meta: [],
        }),
    ],
    [
      "a 400",
      () =>
        Response.json(
          { json: { defined: false, code: "BAD_REQUEST", status: 400, message: "Bad" }, meta: [] },
          { status: 400 },
        ),
    ],
  ])("answered (%s) after the file became someone else's leaves their queue alone", async (_name, result) => {
    const tab = await openFor(FIRST);
    answer = result;
    meanwhile = () => store.set(OWNER_KEY, SECOND);
    await expect(tab.upload()).rejects.toMatchObject({ status: 401 });
    untouched();
  });

  it("each open's connector keeps to its own person", async () => {
    const first = await openFor(FIRST);
    cookie = SECOND;
    const second = await openFor(SECOND);
    await second.upload();
    expect(reached).toEqual([SECOND]);
    await expect(first.upload()).rejects.toMatchObject({ status: 401 });
    expect(reached).toEqual([SECOND]);
  });
});

describe("an upload once another page has the uploading", () => {
  const LOCK = "streaming-sync-crud-caretook.sqlite";
  /** PowerSync's uploading in this page: holds the lock until the returned function is called. */
  const takeTurn = async () => {
    let finish: () => void = () => undefined;
    const over = new Promise<void>((resolve) => (finish = resolve));
    await new Promise<void>((granted) => {
      navigator.locks.request(LOCK, () => (granted(), over)).catch(() => undefined);
    });
    return finish;
  };
  /** Another page takes the lock, and is done with it at once. */
  const loseTurn = () =>
    (Object.getPrototypeOf(navigator.locks) as LockManager).request.call(
      navigator.locks,
      LOCK,
      { steal: true },
      () => undefined,
    );

  it("isn't sent, until the lock is this page's again", async () => {
    const tab = await openFor(FIRST);
    await takeTurn();
    await loseTurn();
    await expect(tab.upload()).rejects.toMatchObject({ name: "TurnLostError" });
    expect(reached).toEqual([]);
    untouched();
    const finish = await takeTurn();
    await tab.upload();
    expect(reached).toEqual([FIRST]);
    expect(complete).toHaveBeenCalledOnce();
    finish();
  });

  it("acknowledges nothing when the lock went while the answer was on its way", async () => {
    const tab = await openFor(FIRST);
    await takeTurn();
    answer = async () => {
      await loseTurn();
      return Response.json({ json: { results: [{ id: "e1", status: "applied" }] }, meta: [] });
    };
    await expect(tab.upload()).rejects.toMatchObject({ name: "TurnLostError" });
    expect(reached).toEqual([FIRST]);
    untouched();
    (await takeTurn())();
  });
});

describe("the sync token", () => {
  it("another person's isn't used, and the session is asked about", async () => {
    const tab = await openFor(FIRST);
    cookie = SECOND;
    const before = sessionEpoch();
    expect(await tab.credentials()).toBeNull();
    expect(sessionEpoch()).toBeGreaterThan(before);
  });

  it.each(["", "a", "ab", "Zoë ÿÿÿ ???>>>"])("this person's is used as it came (%j)", async (note) => {
    const tab = await openFor(FIRST);
    token = tokenOf(FIRST, note);
    const before = sessionEpoch();
    expect(await tab.credentials()).toEqual({ endpoint: "https://sync.example.com", token });
    expect(sessionEpoch()).toBe(before);
  });

  it.each(["", "opaque", "a.b.c", "a.%%%.c", `a.${base64url(null)}.c`, tokenOf(undefined), tokenOf("u12")])(
    "one that doesn't say it's theirs isn't used (%j)",
    async (bad) => {
      const tab = await openFor(FIRST);
      token = bad;
      expect(await tab.credentials()).toBeNull();
    },
  );

  it("a plain lost session is none, and asks nothing more", async () => {
    const tab = await openFor(FIRST);
    cookie = null;
    const before = sessionEpoch();
    expect(await tab.credentials()).toBeNull();
    expect(sessionEpoch()).toBe(before);
  });

  it("is fetched again by the same connection once the first person is back", async () => {
    const tab = await openFor(FIRST);
    cookie = SECOND;
    expect(await tab.credentials()).toBeNull();
    cookie = FIRST;
    expect(await tab.credentials()).toMatchObject({ token: tokenOf(FIRST) });
  });

  it("isn't asked for when the file is someone else's", async () => {
    const tab = await openFor(FIRST);
    store.set(OWNER_KEY, SECOND);
    const before = sessionEpoch();
    expect(await tab.credentials()).toBeNull();
    expect(tokenRequests).toBe(0);
    expect(sessionEpoch()).toBeGreaterThan(before);
  });

  it("isn't used when the file became someone else's meanwhile", async () => {
    const tab = await openFor(FIRST);
    meanwhile = () => store.set(OWNER_KEY, SECOND);
    expect(await tab.credentials()).toBeNull();
  });
});

describe("with the owner unknown, the session alone decides", () => {
  it.each([
    ["storage is blocked", () => vi.stubGlobal("localStorage", { ...storage, getItem: blocked })],
    ["nothing is stored", () => store.clear()],
  ])("%s", async (_name, lose) => {
    const tab = await openFor(FIRST);
    lose();
    expect(await tab.credentials()).toMatchObject({ token: tokenOf(FIRST) });
    await tab.upload();
    expect(reached).toEqual([FIRST]);
    cookie = SECOND;
    expect(await tab.credentials()).toBeNull();
    await expect(tab.upload()).rejects.toMatchObject({ status: 401 });
    expect(reached).toEqual([FIRST]);
  });
});
