import { afterEach, describe, expect, it, vi } from "vitest";

import { optionalChunk } from "./optionalChunk";
import { loadingText } from "../i18n/textLoading";
import { addUnsaved, heldReload } from "./unsaved";
import {
  GUARD_MS,
  HAND_OFF_KEY,
  RELOAD_KEY,
  claimReload,
  handOff,
  reloadAllowedIn,
  reloadToTarget,
  takeHandOff,
  watchStaleChunks,
  type ReloadEnv,
  type StaleChunkWindow,
} from "./staleChunk";

/** A session store backed by a Map. */
function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

const web = (storage: ReturnType<typeof memoryStorage>, now: number): ReloadEnv => ({
  build: "web",
  storage,
  now,
});

describe("reloadToTarget", () => {
  it("reloads to the target once, and not again within the guard", () => {
    const storage = memoryStorage();
    const go = vi.fn();
    expect(reloadToTarget("/app/groups/g1/contacts", web(storage, 1_000), go)).toBe(true);
    expect(go).toHaveBeenCalledExactlyOnceWith("/app/groups/g1/contacts");
    // The reloaded page fails again: no second reload, no loop.
    expect(reloadToTarget("/app/groups/g1/contacts", web(storage, 1_000 + GUARD_MS - 1), go)).toBe(false);
    expect(go).toHaveBeenCalledOnce();
    // Long after, a new deploy's failure gets its own reload.
    expect(reloadToTarget("/app/groups/g1/planner", web(storage, 1_000 + GUARD_MS), go)).toBe(true);
    expect(go).toHaveBeenLastCalledWith("/app/groups/g1/planner");
  });

  it("never reloads on native, whose chunks ship inside the app", () => {
    const storage = memoryStorage();
    const go = vi.fn();
    expect(reloadToTarget("/app/groups/g1/contacts", { build: "native", storage, now: 1_000 }, go)).toBe(
      false,
    );
    expect(go).not.toHaveBeenCalled();
    expect(storage.map.size).toBe(0);
  });

  it("doesn't reload when session storage can't hold the guard", () => {
    const go = vi.fn();
    const throwing = {
      getItem: () => null,
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => undefined,
    };
    expect(reloadToTarget("/app", { build: "web", storage: throwing, now: 1 }, go)).toBe(false);
    expect(reloadToTarget("/app", { build: "web", storage: null, now: 1 }, go)).toBe(false);
    expect(go).not.toHaveBeenCalled();
  });
});

describe("handOff and takeHandOff", () => {
  it("hands the pending target to the reload of the same page, once", () => {
    const storage = memoryStorage();
    expect(handOff("/app/groups/g1/contacts", "/app/groups/g1", web(storage, 5_000))).toBe(true);
    expect(takeHandOff("/app/groups/g1", "reload", web(storage, 5_200))).toBe("/app/groups/g1/contacts");
    expect(storage.map.has(HAND_OFF_KEY)).toBe(false);
    // Within the guard a second failing navigation hands nothing off.
    expect(handOff("/app/groups/g1/contacts", "/app/groups/g1/contacts", web(storage, 6_000))).toBe(false);
    expect(handOff("/app/groups/g1/planner", "/app/groups/g1/contacts", web(storage, 6_000))).toBe(false);
    expect(storage.map.has(HAND_OFF_KEY)).toBe(false);
  });

  it("ignores a hand-off that isn't this page's reload, or is stale", () => {
    for (const [here, type, at] of [
      ["/app/groups/g1", "navigate", 5_100],
      ["/app/elsewhere", "reload", 5_100],
      ["/app/groups/g1", "reload", 5_000 + GUARD_MS],
    ] as const) {
      const storage = memoryStorage();
      handOff("/app/groups/g1/contacts", "/app/groups/g1", web(storage, 5_000));
      expect(takeHandOff(here, type, web(storage, at))).toBeNull();
      expect(storage.map.has(HAND_OFF_KEY)).toBe(false);
    }
  });

  it("does nothing on native", () => {
    const storage = memoryStorage();
    expect(handOff("/app/b", "/app/a", { build: "native", storage, now: 1 })).toBe(false);
    storage.setItem(HAND_OFF_KEY, JSON.stringify({ to: "/app/b", from: "/app/a", at: 1 }));
    expect(takeHandOff("/app/a", "reload", { build: "native", storage, now: 2 })).toBeNull();
  });
});

/** A window with a location, a session store and events, enough for `watchStaleChunks`. */
function fakeWindow(path: string, navigationType = "navigate") {
  const target = new EventTarget();
  const url = new URL(path, "https://caretook.test");
  const storage = memoryStorage();
  const win = Object.assign(target, {
    location: {
      get pathname() {
        return url.pathname;
      },
      get search() {
        return url.search;
      },
      get hash() {
        return url.hash;
      },
      get href() {
        return url.href;
      },
      assign: vi.fn(),
      replace: vi.fn(),
    },
    history: { replaceState: vi.fn() },
    sessionStorage: storage,
    performance: { getEntriesByType: () => [{ type: navigationType }] },
  });
  return {
    win: win as unknown as StaleChunkWindow & EventTarget,
    storage,
    location: win.location,
    history: win.history,
  };
}

type NavigateInstrument = (
  impl: () => Promise<unknown>,
  info: { to: string | number; currentUrl: string },
) => Promise<void>;

/** The `navigate` wrapper the instrumentation installs. */
function navigateOf(instrumentations: ReturnType<typeof watchStaleChunks>): NavigateInstrument {
  let navigate: NavigateInstrument | undefined;
  instrumentations[0]?.router?.({
    instrument: (i: { navigate?: NavigateInstrument }) => {
      navigate = i.navigate;
    },
  });
  if (!navigate) throw new Error("no navigate instrumentation");
  return navigate;
}

const preloadError = () => new Event("vite:preloadError", { cancelable: true });

describe("watchStaleChunks", () => {
  it("a failed chunk on navigation reloads to the target once; a second failure doesn't loop", () => {
    const { win, location } = fakeWindow("/app/groups/g1");
    const navigate = navigateOf(watchStaleChunks("web", win, () => 10_000));
    // The click's navigation stays pending: its chunk failed.
    void navigate(() => new Promise(() => undefined), {
      to: "/app/groups/g1/contacts",
      currentUrl: "/app/groups/g1",
    });
    const first = preloadError();
    win.dispatchEvent(first);
    expect(location.assign).toHaveBeenCalledExactlyOnceWith("/app/groups/g1/contacts");
    expect(first.defaultPrevented).toBe(true);
    const second = preloadError();
    win.dispatchEvent(second);
    expect(location.assign).toHaveBeenCalledOnce();
    expect(second.defaultPrevented).toBe(false);
  });

  it("resolves a relative target against the page it's on", () => {
    const { win, location } = fakeWindow("/app/groups/g1/timeline");
    const navigate = navigateOf(watchStaleChunks("web", win, () => 10_000));
    void navigate(() => new Promise(() => undefined), {
      to: "planner?view=week",
      currentUrl: "/app/groups/g1/timeline",
    });
    win.dispatchEvent(preloadError());
    expect(location.assign).toHaveBeenCalledWith("/app/groups/g1/planner?view=week");
  });

  it("hands React Router's reload of a failed route module to the target", () => {
    const failing = fakeWindow("/app/groups/g1");
    const navigate = navigateOf(watchStaleChunks("web", failing.win, () => 10_000));
    void navigate(() => new Promise(() => undefined), {
      to: "/app/groups/g1/contacts",
      currentUrl: "/app/groups/g1",
    });
    // React Router calls location.reload(): the page goes away mid-navigation.
    failing.win.dispatchEvent(new Event("pagehide"));
    expect(failing.storage.map.has(RELOAD_KEY)).toBe(true);

    // The reload boots on the old URL and moves to the target before the router starts.
    const reloaded = fakeWindow("/app/groups/g1", "reload");
    for (const [key, value] of failing.storage.map) reloaded.storage.setItem(key, value);
    watchStaleChunks("web", reloaded.win, () => 10_300);
    expect(reloaded.history.replaceState).toHaveBeenCalledExactlyOnceWith(
      null,
      "",
      "/app/groups/g1/contacts",
    );
    expect(reloaded.location.replace).not.toHaveBeenCalled();
    // Failing again within the guard hands nothing off.
    const again = navigateOf(watchStaleChunks("web", reloaded.win, () => 10_400));
    void again(() => new Promise(() => undefined), {
      to: "/app/groups/g1/planner",
      currentUrl: "/app/groups/g1/contacts",
    });
    reloaded.win.dispatchEvent(new Event("pagehide"));
    expect(reloaded.storage.map.has(HAND_OFF_KEY)).toBe(false);
  });

  it("loads a handed-off target outside /app rather than moving in place", () => {
    const { win, storage, location, history } = fakeWindow("/", "reload");
    storage.setItem(HAND_OFF_KEY, JSON.stringify({ to: "/sign-in", from: "/", at: 10_000 }));
    watchStaleChunks("web", win, () => 10_100);
    expect(location.replace).toHaveBeenCalledWith("/sign-in");
    expect(history.replaceState).not.toHaveBeenCalled();
  });

  it("hands nothing off once the navigation has finished", async () => {
    const { win, storage } = fakeWindow("/app/groups/g1");
    const navigate = navigateOf(watchStaleChunks("web", win, () => 10_000));
    await navigate(() => Promise.resolve(), { to: "/app/groups/g1/contacts", currentUrl: "/app/groups/g1" });
    win.dispatchEvent(new Event("pagehide"));
    expect(storage.map.size).toBe(0);
  });

  it("a language's text that fails to load never reloads the page; a chunk after it still does", async () => {
    const { win, location, storage } = fakeWindow("/sign-in");
    watchStaleChunks("web", win, () => 10_000);
    const event = preloadError();
    const failed = loadingText(() => {
      win.dispatchEvent(event);
      return Promise.reject(new Error("offline"));
    });
    await expect(failed).rejects.toThrow("offline");
    expect(location.assign).not.toHaveBeenCalled();
    // Vite still rejects the import, and the reload the guard allows isn't spent.
    expect(event.defaultPrevented).toBe(false);
    expect(storage.map.size).toBe(0);
    win.dispatchEvent(preloadError());
    expect(location.assign).toHaveBeenCalledExactlyOnceWith("/sign-in");
  });

  it("a text load that ended leaves another one marked", async () => {
    const { win, location } = fakeWindow("/sign-in");
    watchStaleChunks("web", win, () => 10_000);
    let end = () => {};
    const slow = loadingText(() => new Promise<void>((resolve) => (end = resolve)));
    await loadingText(() => Promise.resolve());
    win.dispatchEvent(preloadError());
    expect(location.assign).not.toHaveBeenCalled();
    end();
    await slow;
    win.dispatchEvent(preloadError());
    expect(location.assign).toHaveBeenCalledOnce();
  });

  it("a chunk the page does without never reloads it, until every one has ended", async () => {
    const { win, location, storage } = fakeWindow("/app/settings/account");
    watchStaleChunks("web", win, () => 10_000);
    let end = () => {};
    const slow = optionalChunk(() => new Promise<void>((resolve) => (end = resolve)), win);
    const event = preloadError();
    const failed = optionalChunk(() => {
      win.dispatchEvent(event);
      return Promise.reject(new Error("offline"));
    }, win);
    await expect(failed).rejects.toThrow("offline");
    win.dispatchEvent(preloadError());
    expect(location.assign).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
    expect(storage.map.size).toBe(0);
    end();
    await slow;
    win.dispatchEvent(preloadError());
    expect(location.assign).toHaveBeenCalledExactlyOnceWith("/app/settings/account");
  });

  describe("over something unsaved held in memory (B-4132)", () => {
    const at = { to: "/app/groups/g1/contacts", currentUrl: "/app/groups/g1" };
    const settle = () => new Promise((r) => setTimeout(r, 0));
    let drop = () => {};
    afterEach(() => {
      drop();
      heldReload.set(null);
    });

    it("a page whose code is missing never reaches the router, which would reload; once it's saved, it does", async () => {
      drop = addUnsaved(() => true);
      const { win, storage } = fakeWindow("/app/groups/g1");
      const loads = vi.fn(() => Promise.resolve(false));
      const navigate = navigateOf(watchStaleChunks("web", win, () => 10_000, loads));
      const router = vi.fn(() => Promise.resolve());
      void navigate(router, at);
      await settle();
      expect(loads).toHaveBeenCalledExactlyOnceWith("/app/groups/g1/contacts");
      expect(router).not.toHaveBeenCalled();
      expect(heldReload.get()).toBe(10_000);
      // Leaving the page later hands nothing off: that navigation is over.
      win.dispatchEvent(new Event("pagehide"));
      expect(storage.map.size).toBe(0);

      drop();
      await navigate(router, at);
      expect(router).toHaveBeenCalledOnce();
      expect(loads).toHaveBeenCalledOnce();
      expect(heldReload.get()).toBeNull();
    });

    it("a page whose code loads opens, and a step on the same path isn't checked", async () => {
      drop = addUnsaved(() => true);
      const { win } = fakeWindow("/app/groups/g1");
      const loads = vi.fn(() => Promise.resolve(true));
      const navigate = navigateOf(watchStaleChunks("web", win, () => 10_000, loads));
      const router = vi.fn(() => Promise.resolve());
      await navigate(router, at);
      expect(router).toHaveBeenCalledOnce();
      await navigate(router, { ...at, to: "/app/groups/g1?tag=x" });
      expect(router).toHaveBeenCalledTimes(2);
      expect(loads).toHaveBeenCalledOnce();
      expect(heldReload.get()).toBeNull();
    });

    it("a newer navigation wins over one still waiting for its code", async () => {
      drop = addUnsaved(() => true);
      const { win } = fakeWindow("/app/groups/g1");
      let end = (_: boolean) => {};
      const slow = new Promise<boolean>((resolve) => (end = resolve));
      const loads = (path: string) => (path.endsWith("contacts") ? slow : Promise.resolve(true));
      const navigate = navigateOf(watchStaleChunks("web", win, () => 10_000, loads));
      const [first, second] = [vi.fn(() => Promise.resolve()), vi.fn(() => Promise.resolve())];
      void navigate(first, at);
      await navigate(second, { ...at, to: "/app/groups/g1/planner" });
      end(false);
      await settle();
      expect(second).toHaveBeenCalledOnce();
      expect(first).not.toHaveBeenCalled();
      expect(heldReload.get()).toBeNull();
    });

    it("a sheet's missing chunk doesn't reload the page, and doesn't spend the guard", () => {
      drop = addUnsaved(() => true);
      const { win, location, storage } = fakeWindow("/app/groups/g1");
      watchStaleChunks("web", win, () => 10_000);
      const event = preloadError();
      win.dispatchEvent(event);
      expect(location.assign).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
      expect(storage.map.size).toBe(0);
      expect(heldReload.get()).toBe(10_000);
    });
  });

  it("the native target doesn't reload", () => {
    const { win, storage, location, history } = fakeWindow("/app/groups/g1", "reload");
    storage.setItem(
      HAND_OFF_KEY,
      JSON.stringify({ to: "/app/groups/g1/contacts", from: "/app/groups/g1", at: 1 }),
    );
    expect(watchStaleChunks("native", win, () => 2)).toEqual([]);
    win.dispatchEvent(new Event("pagehide"));
    const event = preloadError();
    win.dispatchEvent(event);
    expect(location.assign).not.toHaveBeenCalled();
    expect(location.replace).not.toHaveBeenCalled();
    expect(history.replaceState).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
    expect(claimReload({ build: "native", storage, now: 3 })).toBe(false);
  });

  it("lets a stuck first sync take its one guarded reload on native too (B-3186)", () => {
    const storage = memoryStorage();
    expect(claimReload({ build: "native", storage, now: 1_000 }, "first-sync", 60_000, true)).toBe(true);
    expect(claimReload({ build: "native", storage, now: 2_000 }, "first-sync", 60_000, true)).toBe(false);
  });

  it("says how long the guard still refuses one, and null where it can't be read, which allows none", () => {
    const storage = memoryStorage();
    const left = (now: number, store: ReloadEnv["storage"] = storage) =>
      reloadAllowedIn({ storage: store, now }, "first-sync", 60_000);
    expect(left(1_000)).toBe(0);
    claimReload({ build: "web", storage, now: 1_000 }, "first-sync", 60_000);
    expect(left(21_000)).toBe(40_000);
    expect(left(61_000)).toBe(0);
    expect(left(21_000, null)).toBeNull();
    const unreadable = {
      ...memoryStorage(),
      getItem: () => {
        throw new Error("blocked");
      },
    };
    expect(left(21_000, unreadable)).toBeNull();
    expect(claimReload({ build: "web", storage: unreadable, now: 21_000 }, "first-sync", 60_000)).toBe(false);
  });
});
