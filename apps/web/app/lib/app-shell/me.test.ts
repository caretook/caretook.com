import { ORPCError } from "@orpc/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appUrls } from "./appUrls";

const api = vi.hoisted(() => ({ get: vi.fn(), updatePreferences: vi.fn() }));
vi.mock("../core/rpc", () => ({ rpc: { me: api } }));

const {
  cachedSettings,
  contactDetailsSaver,
  forgetSettings,
  loadSettings,
  saveSettings,
  settingsKnown,
  startSettings,
  subscribeSettings,
  termsAgreed,
  termsOwed,
} = await import("./me");
const { forgetUserData } = await import("../auth/forgetUserData");

const USER = "u1";
const request = new Request(`http://localhost${appUrls.timeline("g")}`);
const offline = () => new TypeError("Failed to fetch");
const serverSettings = (timelineView: "rows" | "cards") => ({
  units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL" },
  timelineView,
});

const store = new Map<string, string>();
const stubStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
};
// `Object.keys(localStorage)` lists the stored keys, as in a browser.
vi.stubGlobal(
  "localStorage",
  new Proxy(stubStorage, {
    ownKeys: () => [...store.keys()],
    getOwnPropertyDescriptor: (_t, k) =>
      typeof k === "string" && store.has(k)
        ? { enumerable: true, configurable: true, value: store.get(k) }
        : undefined,
  }),
);

const pending = () => JSON.parse(store.get(`caretook:settings-pending:${USER}`) ?? "null") as unknown;
const cached = () =>
  JSON.parse(store.get(`caretook:settings:${USER}`) ?? "null") as { timelineView?: string };

/** The changes sent, in order. */
const sent = () => api.updatePreferences.mock.calls.map(([change]) => change as unknown);

type Gate = { resolve: (value?: unknown) => void; reject: (e: unknown) => void; signal?: AbortSignal };
/** Every send waits until the test answers it. */
const held = () => {
  const gates: Gate[] = [];
  api.updatePreferences.mockImplementation(
    (_change: unknown, options?: { signal?: AbortSignal }) =>
      new Promise((resolve, reject) => {
        gates.push({ resolve, reject, signal: options?.signal });
      }),
  );
  return {
    gates,
    call: (n: number) => vi.waitFor(() => gates[n] ?? Promise.reject(new Error(`no send ${n}`))),
  };
};
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
const CARDS = { timelineView: "cards" } as const;
const ROWS = { timelineView: "rows" } as const;

beforeEach(() => {
  forgetSettings();
  store.clear();
  api.get.mockReset();
  api.updatePreferences.mockReset();
});

describe("saveSettings", () => {
  it("saves straight away online, leaving nothing pending", async () => {
    api.updatePreferences.mockResolvedValue({});
    expect(await saveSettings(USER, { timelineView: "cards" })).toBe("saved");
    expect(sent()).toContainEqual({ timelineView: "cards" });
    expect(cached()?.timelineView).toBe("cards");
    expect(pending()).toBeNull();
  });

  it("keeps the change pending when offline", async () => {
    api.updatePreferences.mockRejectedValue(offline());
    expect(await saveSettings(USER, { timelineView: "cards" })).toBe("pending");
    expect(cached()?.timelineView).toBe("cards");
    expect(pending()).toEqual({ timelineView: "cards" });
  });

  it("propagates an API error and drops the refused change", async () => {
    const refused = new ORPCError("BAD_REQUEST");
    api.updatePreferences.mockRejectedValue(refused);
    await expect(saveSettings(USER, { timelineView: "cards" })).rejects.toBe(refused);
    expect(pending()).toBeNull();
  });

  it("keeps a later change pending when an earlier one lands", async () => {
    let finish!: () => void;
    api.updatePreferences.mockReturnValueOnce(new Promise<void>((r) => (finish = r)));
    const first = saveSettings(USER, { timelineView: "cards" });
    api.updatePreferences.mockRejectedValueOnce(offline());
    const second = saveSettings(USER, { timelineView: "rows" });
    finish();
    expect(await Promise.all([first, second])).toEqual(["saved", "pending"]);
    expect(pending()).toEqual({ timelineView: "rows" });
  });
});

describe("loadSettings", () => {
  it("reads the server's settings and caches them", async () => {
    api.get.mockResolvedValue(serverSettings("cards"));
    expect((await loadSettings(request, USER)).timelineView).toBe("cards");
    expect(api.updatePreferences).not.toHaveBeenCalled();
    expect(cached()?.timelineView).toBe("cards");
  });

  it("offline, returns the cache with the pending change on top", async () => {
    api.updatePreferences.mockRejectedValue(offline());
    api.get.mockRejectedValue(offline());
    await saveSettings(USER, { timelineView: "cards" });
    store.set(`caretook:settings:${USER}`, JSON.stringify(serverSettings("rows")));
    expect((await loadSettings(request, USER)).timelineView).toBe("cards");
    expect(api.get).not.toHaveBeenCalled();
    expect(pending()).toEqual({ timelineView: "cards" });
  });

  it("sends a pending change first when back online", async () => {
    api.updatePreferences.mockRejectedValueOnce(offline());
    await saveSettings(USER, { timelineView: "cards" });
    api.updatePreferences.mockResolvedValue({});
    api.get.mockResolvedValue(serverSettings("cards"));
    expect((await loadSettings(request, USER)).timelineView).toBe("cards");
    await vi.waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(sent().at(-1)).toEqual({ timelineView: "cards" });
    expect(api.updatePreferences.mock.invocationCallOrder[1]).toBeLessThan(
      api.get.mock.invocationCallOrder[0] ?? 0,
    );
    await vi.waitFor(() => expect(pending()).toBeNull());
  });

  it("drops a pending change the server refuses, and uses the server's copy", async () => {
    store.set(`caretook:settings-pending:${USER}`, JSON.stringify({ timelineView: "grid" }));
    api.updatePreferences.mockRejectedValue(new ORPCError("BAD_REQUEST"));
    api.get.mockResolvedValue(serverSettings("rows"));
    expect((await loadSettings(request, USER)).timelineView).toBe("rows");
    expect(pending()).toBeNull();
  });

  it("upgrades a change queued before the easy rename, sends it and clears it (B-472)", async () => {
    store.set(
      `caretook:settings-pending:${USER}`,
      JSON.stringify({ simpleMode: "simple", timelineView: "cards" }),
    );
    store.set(`caretook:settings:${USER}`, JSON.stringify(serverSettings("rows")));
    api.updatePreferences.mockResolvedValue({});
    api.get.mockResolvedValue({ ...serverSettings("cards"), easyMode: "easy" });
    const settings = await loadSettings(request, USER);
    expect(settings).toMatchObject({ easyMode: "easy", timelineView: "cards" });
    await vi.waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(sent()).toContainEqual({ timelineView: "cards", easyMode: "easy" });
    await vi.waitFor(() => expect(pending()).toBeNull());
  });

  it("keeps an old full setting, drops an unknown one, and lets a newer easyMode win", async () => {
    const key = `caretook:settings-pending:${USER}`;
    api.updatePreferences.mockRejectedValue(offline());
    api.get.mockRejectedValue(offline());
    store.set(`caretook:settings:${USER}`, JSON.stringify(serverSettings("rows")));

    store.set(key, JSON.stringify({ simpleMode: "full" }));
    await loadSettings(request, USER);
    expect(pending()).toEqual({ easyMode: "full" });

    store.set(key, JSON.stringify({ simpleMode: "tiny", timelineView: "cards" }));
    await loadSettings(request, USER);
    expect(pending()).toEqual({ timelineView: "cards" });

    store.set(key, JSON.stringify({ simpleMode: "simple", easyMode: "full" }));
    await loadSettings(request, USER);
    expect(pending()).toEqual({ easyMode: "full" });

    store.set(key, JSON.stringify({ simpleMode: "tiny" }));
    await loadSettings(request, USER);
    expect(pending()).toBeNull();
  });

  it("propagates a non-network error", async () => {
    api.get.mockRejectedValue(new ORPCError("INTERNAL_SERVER_ERROR"));
    await expect(loadSettings(request, USER)).rejects.toBeInstanceOf(ORPCError);
  });

  it("sends a lost session to sign-in, keeping the pending change", async () => {
    store.set(`caretook:settings-pending:${USER}`, JSON.stringify({ timelineView: "cards" }));
    api.updatePreferences.mockRejectedValue(new ORPCError("UNAUTHORIZED"));
    await expect(loadSettings(request, USER)).rejects.toBeInstanceOf(Response);
    expect(pending()).toEqual({ timelineView: "cards" });
  });
});

describe("dismissed setup cards", () => {
  const [A, B] = ["group-a", "group-b"];

  it("adds to the list offline, and sends only what's still pending", async () => {
    api.updatePreferences.mockRejectedValue(offline());
    await saveSettings(USER, { setupDismissed: [A] });
    await saveSettings(USER, { setupDismissed: [B] });
    expect(pending()).toEqual({ setupDismissed: [A, B] });
    expect(cachedSettings(USER).setupDismissed).toEqual([A, B]);

    api.updatePreferences.mockResolvedValue({});
    await saveSettings(USER, { setupDismissed: [A] });
    expect(pending()).toEqual({ setupDismissed: [B] });
  });

  it("keeps a pending dismissal on top of the server's list", () => {
    store.set(`caretook:settings:${USER}`, JSON.stringify({ setupDismissed: [A] }));
    store.set(`caretook:settings-pending:${USER}`, JSON.stringify({ setupDismissed: [B] }));
    expect(cachedSettings(USER).setupDismissed).toEqual([A, B]);
  });
});

describe("the group setup record", () => {
  const [A, B] = ["group-a", "group-b"];

  it("adds to each group offline, and sends only what's still pending", async () => {
    api.updatePreferences.mockRejectedValue(offline());
    await saveSettings(USER, { groupSetup: { [A]: { opened: true } } });
    await saveSettings(USER, { groupSetup: { [A]: { retired: ["help"] }, [B]: { retired: ["entry"] } } });
    expect(pending()).toEqual({
      groupSetup: { [A]: { opened: true, retired: ["help"] }, [B]: { retired: ["entry"] } },
    });

    api.updatePreferences.mockResolvedValue({});
    await saveSettings(USER, { groupSetup: { [A]: { opened: true }, [B]: { retired: ["entry"] } } });
    expect(pending()).toEqual({ groupSetup: { [A]: { retired: ["help"] } } });
    expect(cachedSettings(USER).groupSetup).toEqual({
      [A]: { opened: true, retired: ["help"] },
      [B]: { retired: ["entry"] },
    });
  });

  it("keeps openedInApp pending until it's sent, and cached after (B-3985)", async () => {
    api.updatePreferences.mockRejectedValue(offline());
    await saveSettings(USER, { groupSetup: { [A]: { opened: true, openedInApp: true } } });
    api.updatePreferences.mockResolvedValue({});
    // Sent without it (as a tab saving `opened` alone): what's left is the app's mark.
    await saveSettings(USER, { groupSetup: { [A]: { opened: true } } });
    expect(pending()).toEqual({ groupSetup: { [A]: { openedInApp: true } } });
    await saveSettings(USER, { groupSetup: { [A]: { openedInApp: true } } });
    expect(pending()).toBeNull();
    expect(cachedSettings(USER).groupSetup).toEqual({ [A]: { opened: true, openedInApp: true } });
  });

  it("merges a pending change over a refreshed copy without losing either", async () => {
    store.set(`caretook:settings:${USER}`, JSON.stringify({ groupSetup: { [A]: { opened: true } } }));
    let answer!: (value: unknown) => void;
    api.get.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await loadSettings(request, USER);
    api.updatePreferences.mockRejectedValue(offline());
    await saveSettings(USER, { groupSetup: { [A]: { retired: ["help"] } } });
    answer({ ...serverSettings("rows"), groupSetup: { [A]: { opened: true }, [B]: { opened: true } } });
    await vi.waitFor(() => expect(cached()).toMatchObject({ groupSetup: { [B]: { opened: true } } }));
    expect(cachedSettings(USER).groupSetup).toEqual({
      [A]: { opened: true, retired: ["help"] },
      [B]: { opened: true },
    });
    expect(pending()).toEqual({ groupSetup: { [A]: { retired: ["help"] } } });
  });
});

describe("the language", () => {
  it("is cached from the server's copy, and unset again when the account has none", async () => {
    api.get.mockResolvedValueOnce({ ...serverSettings("rows"), language: "es" });
    expect((await loadSettings(request, USER)).language).toBe("es");
    api.get.mockResolvedValueOnce(serverSettings("rows"));
    await loadSettings(request, USER);
    await vi.waitFor(() => expect(cachedSettings(USER).language).toBeUndefined());
  });

  it("chosen again while a save is on its way, stays pending", async () => {
    let land = (_: unknown) => {};
    api.updatePreferences.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)));
    const first = saveSettings(USER, { language: "es" });
    api.updatePreferences.mockRejectedValueOnce(offline());
    const second = saveSettings(USER, { language: "en" });
    land({});
    expect(await Promise.all([first, second])).toEqual(["saved", "pending"]);
    expect(pending()).toEqual({ language: "en" });
    expect(cachedSettings(USER).language).toBe("en");
  });
});

describe("whether the account has contact details", () => {
  const KEY = `caretook:settings:${USER}`;

  it("is unknown until the server says, kept offline, and kept when an older server doesn't say", async () => {
    store.set(KEY, JSON.stringify(serverSettings("rows")));
    expect(cachedSettings(USER).hasContactDetails).toBeUndefined();
    api.get.mockResolvedValueOnce({ ...serverSettings("rows"), hasContactDetails: true });
    await loadSettings(request, USER);
    await vi.waitFor(() => expect(cachedSettings(USER).hasContactDetails).toBe(true));
    api.get.mockRejectedValueOnce(offline());
    expect((await loadSettings(request, USER)).hasContactDetails).toBe(true);
    await settled();
    api.get.mockResolvedValueOnce(serverSettings("cards"));
    await loadSettings(request, USER);
    await vi.waitFor(() => expect(cachedSettings(USER).timelineView).toBe("cards"));
    expect(cachedSettings(USER).hasContactDetails).toBe(true);
  });

  it("set by a save here, is never pending, and an answer read before the save doesn't undo it", async () => {
    store.set(KEY, JSON.stringify(serverSettings("rows")));
    let answer!: (value: unknown) => void;
    api.get.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await loadSettings(request, USER);
    contactDetailsSaver(USER)(true);
    expect(cachedSettings(USER).hasContactDetails).toBe(true);
    expect(pending()).toBeNull();
    answer({ ...serverSettings("cards"), hasContactDetails: false });
    await vi.waitFor(() => expect(cachedSettings(USER).timelineView).toBe("cards"));
    expect(cachedSettings(USER).hasContactDetails).toBe(true);
    expect(api.updatePreferences).not.toHaveBeenCalled();
  });

  it("isn't kept by a save answered after a sign-out, nor makes a cache of defaults", () => {
    store.set(KEY, JSON.stringify(serverSettings("rows")));
    const saved = contactDetailsSaver(USER);
    forgetSettings();
    saved(true);
    expect(cached()).toBeNull();
    contactDetailsSaver(USER)(true);
    expect(cached()).toBeNull();
  });
});

describe("never showing the install tip", () => {
  it("saved offline, is pending and read back at once", async () => {
    expect(cachedSettings(USER).installTip).toBeUndefined();
    api.updatePreferences.mockRejectedValue(offline());
    expect(await saveSettings(USER, { installTip: "never" })).toBe("pending");
    expect(pending()).toEqual({ installTip: "never" });
    expect(cachedSettings(USER).installTip).toBe("never");
  });

  it("once sent, is no longer pending, and still read back", async () => {
    api.updatePreferences.mockResolvedValue({});
    expect(await saveSettings(USER, { installTip: "never" })).toBe("saved");
    expect(sent()).toEqual([{ installTip: "never" }]);
    expect(pending()).toBeNull();
    expect(cachedSettings(USER).installTip).toBe("never");
  });

  it("said on another device, reaches this one's cache with the server's answer", async () => {
    api.get.mockResolvedValue({ ...serverSettings("rows"), installTip: "never" });
    expect((await loadSettings(request, USER)).installTip).toBe("never");
    expect(cached()).toMatchObject({ installTip: "never" });
    expect(pending()).toBeNull();
  });
});

describe("settingsKnown", () => {
  it("is unknown with no cache until the server answers, then says so", async () => {
    expect(settingsKnown(USER)).toBe(false);
    api.get.mockRejectedValue(offline());
    await loadSettings(request, USER);
    expect(settingsKnown(USER)).toBe(false);

    api.get.mockResolvedValue(serverSettings("rows"));
    const heard = vi.fn();
    const stop = subscribeSettings(heard);
    await loadSettings(request, USER);
    expect(settingsKnown(USER)).toBe(true);
    expect(heard).toHaveBeenCalled();
    stop();
  });

  it("isn't known from a change saved offline on a new device", async () => {
    api.updatePreferences.mockRejectedValue(offline());
    await saveSettings(USER, { timelineView: "cards" });
    expect(cached()?.timelineView).toBe("cards");
    expect(settingsKnown(USER)).toBe(false);
  });

  it("isn't known once the cache is gone, though this page heard the server (storage cleared or refusing writes)", async () => {
    api.get.mockResolvedValue(serverSettings("rows"));
    await loadSettings(request, USER);
    expect(settingsKnown(USER)).toBe(true);
    store.clear();
    expect(settingsKnown(USER)).toBe(false);
  });

  it("stays known on a later visit, offline, until sign-out", async () => {
    api.get.mockResolvedValue(serverSettings("rows"));
    await loadSettings(request, USER);
    const kept = new Map(store);
    forgetSettings();
    expect(settingsKnown(USER)).toBe(false);

    // A later visit: what the earlier one stored, a fresh page, no connection.
    for (const [key, value] of kept) store.set(key, value);
    api.get.mockRejectedValue(offline());
    await loadSettings(request, USER);
    expect(settingsKnown(USER)).toBe(true);
  });
});

describe("termsOwed", () => {
  const owing = { ...serverSettings("rows"), termsDue: true };

  it("is true once the server says the terms are owed", async () => {
    api.get.mockResolvedValue(owing);
    await loadSettings(request, USER);
    expect(await termsOwed(USER)).toBe(true);
  });

  it("counts the server's answer for this page when storage refuses writes (B-2664)", async () => {
    vi.spyOn(stubStorage, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    try {
      api.get.mockResolvedValue(owing);
      await loadSettings(request, USER);
      expect(settingsKnown(USER)).toBe(false);
      expect(await termsOwed(USER)).toBe(true);
      termsAgreed(USER);
      expect(await termsOwed(USER)).toBe(false);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("is false with no answer, whatever storage does", async () => {
    vi.spyOn(stubStorage, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    try {
      api.get.mockRejectedValue(offline());
      await loadSettings(request, USER);
      expect(await termsOwed(USER)).toBe(false);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("forgets this page's answer at sign-out", async () => {
    vi.spyOn(stubStorage, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    try {
      api.get.mockResolvedValue(owing);
      await loadSettings(request, USER);
      forgetSettings();
      expect(await termsOwed(USER)).toBe(false);
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe("loadSettings, cache first", () => {
  afterEach(() => vi.useRealTimers());

  it("answers from the cache at once, without waiting for the server", async () => {
    store.set(`caretook:settings:${USER}`, JSON.stringify(serverSettings("cards")));
    api.get.mockReturnValue(new Promise(() => undefined));
    expect((await loadSettings(request, USER)).timelineView).toBe("cards");
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("publishes what a background refresh brings, and caches it", async () => {
    store.set(`caretook:settings:${USER}`, JSON.stringify(serverSettings("rows")));
    let answer!: (value: unknown) => void;
    api.get.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const heard = vi.fn();
    const stop = subscribeSettings(heard);
    expect((await loadSettings(request, USER)).timelineView).toBe("rows");
    heard.mockClear();
    answer(serverSettings("cards"));
    await vi.waitFor(() => expect(heard).toHaveBeenCalled());
    expect(cached()?.timelineView).toBe("cards");
    stop();
  });

  it("caches the server's providers layout, changed on another device (B-1087)", async () => {
    store.set(
      `caretook:settings:${USER}`,
      JSON.stringify({ ...serverSettings("rows"), providersView: "rows" }),
    );
    api.get.mockResolvedValue({ ...serverSettings("rows"), providersView: "cards" });
    await loadSettings(request, USER);
    await vi.waitFor(() =>
      expect((cached() as { providersView?: string } | null)?.providersView).toBe("cards"),
    );
  });

  it("doesn't publish when the server's copy is the same", async () => {
    store.set(`caretook:settings:${USER}`, JSON.stringify(serverSettings("rows")));
    api.get.mockResolvedValue(serverSettings("rows"));
    const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
    await loadSettings(request, USER);
    await settled();
    const heard = vi.fn();
    const stop = subscribeSettings(heard);
    await loadSettings(request, USER);
    await settled();
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(heard).not.toHaveBeenCalled();
    stop();
  });

  it("ignores a lost session in the background: the session check handles it", async () => {
    store.set(`caretook:settings:${USER}`, JSON.stringify(serverSettings("rows")));
    api.get.mockRejectedValue(new ORPCError("UNAUTHORIZED"));
    expect((await loadSettings(request, USER)).timelineView).toBe("rows");
  });

  it("with no cache, gives up after 3 s and uses the defaults", async () => {
    vi.useFakeTimers();
    api.get.mockReturnValue(new Promise(() => undefined));
    let result: { timelineView: string } | undefined;
    void loadSettings(request, USER).then((r) => (result = r));
    await vi.advanceTimersByTimeAsync(2999);
    expect(result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(result?.timelineView).toBe("rows");
  });

  it("shares one refresh between loaders on the same navigation", async () => {
    store.set(`caretook:settings:${USER}`, JSON.stringify(serverSettings("rows")));
    api.get.mockReturnValue(new Promise(() => undefined));
    await Promise.all([loadSettings(request, USER), loadSettings(request, USER)]);
    expect(api.get).toHaveBeenCalledTimes(1);
  });
});

describe("startSettings, the early fetch (B-958)", () => {
  it("shares its request with a loader that asks while it's in flight", async () => {
    let answer!: (value: unknown) => void;
    api.get.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    startSettings(request, USER);
    const loaded = loadSettings(request, USER);
    answer(serverSettings("cards"));
    expect((await loaded).timelineView).toBe("cards");
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("answers a loader from what it brought, without asking again", async () => {
    api.get.mockResolvedValue(serverSettings("cards"));
    startSettings(request, USER);
    await vi.waitFor(() => expect(cached()?.timelineView).toBe("cards"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect((await loadSettings(request, USER)).timelineView).toBe("cards");
    expect((await loadSettings(request, USER)).timelineView).toBe("cards");
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("sends a pending change first, as a loader would", async () => {
    store.set(`caretook:settings-pending:${USER}`, JSON.stringify({ timelineView: "cards" }));
    api.updatePreferences.mockResolvedValue({});
    api.get.mockResolvedValue(serverSettings("cards"));
    startSettings(request, USER);
    expect((await loadSettings(request, USER)).timelineView).toBe("cards");
    expect(api.updatePreferences).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(pending()).toBeNull();
  });

  it("does nothing when there's a cache: the loader answers from it", () => {
    store.set(`caretook:settings:${USER}`, JSON.stringify(serverSettings("rows")));
    startSettings(request, USER);
    expect(api.get).not.toHaveBeenCalled();
  });

  it("when it fails offline, the loader asks again", async () => {
    api.get.mockRejectedValueOnce(offline()).mockResolvedValue(serverSettings("cards"));
    startSettings(request, USER);
    await vi.waitFor(() => expect(api.get).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect((await loadSettings(request, USER)).timelineView).toBe("cards");
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it("when it's refused, the loader asks again and fails as before", async () => {
    api.get.mockRejectedValue(new ORPCError("INTERNAL_SERVER_ERROR"));
    startSettings(request, USER);
    await vi.waitFor(() => expect(api.get).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await expect(loadSettings(request, USER)).rejects.toBeInstanceOf(ORPCError);
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it("a loader asks again once it's no longer recent", async () => {
    vi.useFakeTimers();
    api.get.mockResolvedValue(serverSettings("cards"));
    startSettings(request, USER);
    await vi.advanceTimersByTimeAsync(0);
    expect(cached()?.timelineView).toBe("cards");
    await vi.advanceTimersByTimeAsync(3000);
    await loadSettings(request, USER);
    expect(api.get).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("is forgotten at sign-out", async () => {
    api.get.mockResolvedValue(serverSettings("cards"));
    startSettings(request, USER);
    await vi.waitFor(() => expect(cached()?.timelineView).toBe("cards"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    forgetSettings();
    expect((await loadSettings(request, USER)).timelineView).toBe("cards");
    expect(api.get).toHaveBeenCalledTimes(2);
  });
});

describe("forgetSettings", () => {
  it("clears cached settings and pending changes", async () => {
    api.updatePreferences.mockRejectedValue(offline());
    await saveSettings(USER, { timelineView: "cards" });
    store.set("other", "kept");
    forgetSettings();
    expect([...store.keys()]).toEqual(["other"]);
  });
});

describe("the order of sends", () => {
  afterEach(() => vi.useRealTimers());

  it("keeps the newer of two saves, however late the first answers", async () => {
    let server: unknown;
    const answers: (() => void)[] = [];
    // The server keeps a change when it answers.
    api.updatePreferences.mockImplementation(
      (change: unknown) =>
        new Promise((resolve) =>
          answers.push(() => {
            server = change;
            resolve({});
          }),
        ),
    );
    const first = saveSettings(USER, CARDS);
    const second = saveSettings(USER, ROWS);
    expect(cachedSettings(USER).timelineView).toBe("rows");
    expect(pending()).toEqual(ROWS);
    await settled();
    // The newest request in flight answers first.
    while (answers.length) {
      answers.pop()?.();
      await settled();
    }
    expect(await Promise.all([first, second])).toEqual(["saved", "saved"]);
    expect(server).toEqual(ROWS);
    expect(pending()).toBeNull();
  });

  it("sends a save made during a refresh's send after it", async () => {
    store.set(`caretook:settings-pending:${USER}`, JSON.stringify(CARDS));
    store.set(`caretook:settings:${USER}`, JSON.stringify(serverSettings("cards")));
    api.get.mockResolvedValue(serverSettings("cards"));
    const { gates, call } = held();
    await loadSettings(request, USER);
    const refreshed = await call(0);
    const saving = saveSettings(USER, ROWS);
    await settled();
    expect(sent()).toEqual([CARDS]);
    refreshed.resolve();
    (await call(1)).resolve();
    expect(await saving).toBe("saved");
    expect(sent()).toEqual([CARDS, ROWS]);
    expect(gates).toHaveLength(2);
    expect(cachedSettings(USER).timelineView).toBe("rows");
  });

  it("a refresh during a save waits for it, and doesn't send its change again", async () => {
    store.set(`caretook:settings:${USER}`, JSON.stringify(serverSettings("rows")));
    api.get.mockResolvedValue(serverSettings("cards"));
    const { call } = held();
    const saving = saveSettings(USER, CARDS);
    await loadSettings(request, USER);
    await settled();
    expect(sent()).toEqual([CARDS]);
    (await call(0)).resolve();
    expect(await saving).toBe("saved");
    await vi.waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(sent()).toEqual([CARDS]);
  });

  it("a refresh sends what was pending before a save it waits for, and nothing chosen after it", async () => {
    store.set(`caretook:settings-pending:${USER}`, JSON.stringify({ units: { weight: "kg" } }));
    api.get.mockResolvedValue(serverSettings("rows"));
    const { call } = held();
    const first = saveSettings(USER, CARDS);
    startSettings(request, USER);
    await loadSettings(request, USER);
    const last = saveSettings(USER, { language: "es" });
    (await call(0)).resolve();
    (await call(1)).resolve();
    (await call(2)).resolve();
    expect(await Promise.all([first, last])).toEqual(["saved", "saved"]);
    expect(sent()).toEqual([CARDS, { units: { weight: "kg" } }, { language: "es" }]);
    expect(pending()).toBeNull();
  });

  it("doesn't make one user wait for another", async () => {
    const { call } = held();
    const mine = saveSettings(USER, CARDS);
    const theirs = saveSettings("u2", ROWS);
    (await call(1)).resolve();
    expect(await theirs).toBe("saved");
    (await call(0)).resolve();
    expect(await mine).toBe("saved");
  });

  it("gives each save its own outcome, and a failed one blocks nothing", async () => {
    const refused = new ORPCError("BAD_REQUEST");
    api.updatePreferences
      .mockRejectedValueOnce(refused)
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(offline());
    const outcomes = await Promise.allSettled([
      saveSettings(USER, CARDS),
      saveSettings(USER, { language: "es" }),
      saveSettings(USER, { easyMode: "easy" }),
    ]);
    expect(outcomes).toEqual([
      { status: "rejected", reason: refused },
      { status: "fulfilled", value: "saved" },
      { status: "fulfilled", value: "pending" },
    ]);
    expect(pending()).toEqual({ easyMode: "easy" });
  });

  it("keeps a change pending that's waiting again with a value already saved", async () => {
    const { call } = held();
    const saves = [CARDS, ROWS, CARDS].map((change) => saveSettings(USER, change));
    (await call(0)).resolve();
    await call(1);
    expect(pending()).toEqual(CARDS);
    (await call(1)).resolve();
    (await call(2)).reject(offline());
    expect(await Promise.all(saves)).toEqual(["saved", "saved", "pending"]);
    expect(pending()).toEqual(CARDS);
  });

  it("a refused change leaves the unsent one it replaced pending", async () => {
    api.updatePreferences.mockRejectedValueOnce(offline());
    expect(await saveSettings(USER, CARDS)).toBe("pending");
    api.updatePreferences.mockRejectedValueOnce(new ORPCError("BAD_REQUEST"));
    await expect(saveSettings(USER, ROWS)).rejects.toBeInstanceOf(ORPCError);
    expect(pending()).toEqual(CARDS);
    expect(cachedSettings(USER).timelineView).toBe("cards");
  });

  it("a refresh's refused change doesn't take the good ones down", async () => {
    store.set(`caretook:settings-pending:${USER}`, JSON.stringify({ timelineView: "grid", language: "es" }));
    api.updatePreferences.mockImplementation((change: object) =>
      "timelineView" in change ? Promise.reject(new ORPCError("BAD_REQUEST")) : Promise.resolve({}),
    );
    api.get.mockResolvedValue({ ...serverSettings("rows"), language: "es" });
    await loadSettings(request, USER);
    expect(sent()).toContainEqual({ language: "es" });
    expect(pending()).toBeNull();
  });

  it("a lost session keeps the change pending, and says so as offline does", async () => {
    api.updatePreferences.mockRejectedValueOnce(new ORPCError("UNAUTHORIZED"));
    expect(await saveSettings(USER, CARDS)).toBe("pending");
    expect(pending()).toEqual(CARDS);
    expect(cachedSettings(USER).timelineView).toBe("cards");

    // After the next sign-in it's sent.
    api.updatePreferences.mockResolvedValue({});
    api.get.mockResolvedValue(serverSettings("cards"));
    await loadSettings(request, USER);
    await vi.waitFor(() => expect(pending()).toBeNull());
    expect(sent()).toEqual([CARDS, CARDS]);
  });

  it.each(["before", "after"])("shows the newer value when me.get answers %s its save", async (when) => {
    store.set(`caretook:settings:${USER}`, JSON.stringify(serverSettings("rows")));
    let answer!: (value: unknown) => void;
    api.get.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { call } = held();
    await loadSettings(request, USER);
    const saving = saveSettings(USER, CARDS);
    const land = async () => {
      (await call(0)).resolve();
      await saving;
    };
    if (when === "after") await land();
    answer(serverSettings("rows"));
    await settled();
    expect(cachedSettings(USER).timelineView).toBe("cards");
    await land();
    expect(cachedSettings(USER).timelineView).toBe("cards");
    expect(pending()).toBeNull();
  });

  it("gives up on a send with no answer, aborts it, and ignores a late one", async () => {
    vi.useFakeTimers();
    const { gates } = held();
    const first = saveSettings(USER, CARDS);
    const second = saveSettings(USER, ROWS);
    await vi.advanceTimersByTimeAsync(9999);
    expect(gates).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await first).toBe("pending");
    expect(gates[0]?.signal?.aborted).toBe(true);
    expect(sent()).toEqual([CARDS, ROWS]);
    gates[0]?.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(pending()).toEqual(ROWS);
    gates[1]?.resolve();
    expect(await second).toBe("saved");
    expect(pending()).toBeNull();
  });

  it("a refresh whose send never answers leaves it pending and gives up", async () => {
    vi.useFakeTimers();
    store.set(`caretook:settings-pending:${USER}`, JSON.stringify(CARDS));
    store.set(`caretook:settings:${USER}`, JSON.stringify(serverSettings("cards")));
    const { gates } = held();
    await loadSettings(request, USER);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(gates[0]?.signal?.aborted).toBe(true);
    expect(api.get).not.toHaveBeenCalled();
    expect(pending()).toEqual(CARDS);
  });
});

describe("sign-out with sends waiting", () => {
  it("never sends what's queued, under that session or the next user's", async () => {
    const { gates, call } = held();
    const first = saveSettings(USER, CARDS);
    const second = saveSettings(USER, ROWS);
    forgetSettings();
    const theirs = saveSettings("u2", { language: "es" });
    (await call(0)).resolve();
    expect(await Promise.all([first, second])).toEqual(["saved", "pending"]);
    (await call(1)).resolve();
    await theirs;
    expect(sent()).toEqual([CARDS, { language: "es" }]);
    expect(gates).toHaveLength(2);
  });

  it("never sends a refresh's queued change, nor reads the server for it", async () => {
    store.set(`caretook:settings:${USER}`, JSON.stringify(serverSettings("rows")));
    store.set(`caretook:settings-pending:${USER}`, JSON.stringify({ language: "es" }));
    const { call } = held();
    const saving = saveSettings(USER, CARDS);
    await loadSettings(request, USER);
    forgetSettings();
    (await call(0)).resolve();
    await saving;
    await settled();
    expect(sent()).toEqual([CARDS]);
    expect(api.get).not.toHaveBeenCalled();
  });

  it.each([
    ["saved", (gate: Gate) => gate.resolve()],
    ["refused", (gate: Gate) => gate.reject(new ORPCError("BAD_REQUEST"))],
  ])("a late answer (%s) clears nothing restored since", async (_outcome, answer) => {
    const { call } = held();
    const saving = saveSettings(USER, CARDS).catch(() => undefined);
    const gate = await call(0);
    forgetSettings();
    store.set(`caretook:settings-pending:${USER}`, JSON.stringify(CARDS));
    answer(gate);
    await saving;
    expect(pending()).toEqual(CARDS);
  });

  it("a refresh's late answer clears nothing restored since", async () => {
    const key = `caretook:settings-pending:${USER}`;
    store.set(key, JSON.stringify(CARDS));
    store.set(`caretook:settings:${USER}`, JSON.stringify(serverSettings("cards")));
    const { call } = held();
    await loadSettings(request, USER);
    const gate = await call(0);
    forgetSettings();
    store.set(key, JSON.stringify(CARDS));
    gate.resolve();
    await settled();
    expect(pending()).toEqual(CARDS);
    expect(api.get).not.toHaveBeenCalled();
  });

  it("a kept pending copy is sent by the next sign-in, after the send still on its way", async () => {
    const { call } = held();
    const first = saveSettings(USER, CARDS);
    const second = saveSettings(USER, ROWS);
    void forgetUserData({ keepPending: true });
    expect(pending()).toEqual(ROWS);
    api.get.mockResolvedValue(serverSettings("rows"));
    const loaded = loadSettings(request, USER);
    await settled();
    expect(sent()).toEqual([CARDS]);
    (await call(0)).resolve();
    (await call(1)).resolve();
    expect((await loaded).timelineView).toBe("rows");
    expect(await Promise.all([first, second])).toEqual(["saved", "pending"]);
    expect(sent()).toEqual([CARDS, ROWS]);
    expect(pending()).toBeNull();
  });
});
