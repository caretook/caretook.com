import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The Capacitor plugins, mocked: each records what the app asked of it.
const plugins = vi.hoisted(() => {
  type Listener = (event?: { url?: string }) => void;
  const listeners = new Map<string, Listener>();
  const removed: string[] = [];
  return {
    listeners,
    removed,
    launchUrl: undefined as string | undefined,
    browserOpen: vi.fn((_options: { url: string }) => Promise.resolve()),
    // The app's cache: the paths written and not yet deleted.
    cache: new Set<string>(),
    /** What the plugin rejects with for a path that isn't there, on both platforms. */
    notThere: () =>
      Promise.reject(Object.assign(new Error("does not exist."), { code: "OS-PLUG-FILE-0008" })),
    writeFile: vi.fn((options: { path: string; data: string; directory: string; recursive?: boolean }) => {
      plugins.cache.add(options.path);
      return Promise.resolve({ uri: `file:///cache/${options.path}` });
    }),
    deleteFile: vi.fn(({ path }: { path: string }) =>
      plugins.cache.delete(path) ? Promise.resolve() : plugins.notThere(),
    ),
    rmdir: vi.fn(({ path }: { path: string }) => {
      const inside = [...plugins.cache].filter((p) => p.startsWith(`${path}/`));
      if (inside.length === 0) return plugins.notThere();
      for (const p of inside) plugins.cache.delete(p);
      return Promise.resolve();
    }),
    readdir: vi.fn(({ path }: { path: string }) => {
      const inside = [...plugins.cache].filter((p) => p.startsWith(`${path}/`));
      if (inside.length === 0) return plugins.notThere();
      const parts = inside.map((p) => p.slice(path.length + 1).split("/"));
      const entries = new Map(parts.map(([name, ...more]) => [name!, more.length ? "directory" : "file"]));
      return Promise.resolve({ files: [...entries].map(([name, type]) => ({ name, type })) });
    }),
    save: vi.fn((_options: { file: string; name: string; type: string }) =>
      Promise.resolve({ how: "saved" }),
    ),
    share: vi.fn((_options: { title?: string; files?: string[] }) => Promise.resolve({})),
  };
});

vi.mock("@capacitor/core", () => ({ registerPlugin: () => ({ save: plugins.save }) }));
vi.mock("@capacitor/browser", () => ({ Browser: { open: plugins.browserOpen } }));
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Cache: "CACHE" },
  Filesystem: {
    writeFile: plugins.writeFile,
    deleteFile: plugins.deleteFile,
    rmdir: plugins.rmdir,
    readdir: plugins.readdir,
  },
}));
vi.mock("@capacitor/share", () => ({ Share: { share: plugins.share } }));
vi.mock("@capacitor/app", () => ({
  App: {
    addListener: (event: string, fn: (e?: { url?: string }) => void) => {
      plugins.listeners.set(event, fn);
      return Promise.resolve({ remove: () => Promise.resolve(void plugins.removed.push(event)) });
    },
    getLaunchUrl: () => Promise.resolve(plugins.launchUrl ? { url: plugins.launchUrl } : undefined),
  },
}));

import {
  installNativeLinks,
  isNativeApp,
  keepFile,
  nativePlatform,
  onAppLink,
  onPause,
  onResume,
  openExternal,
  saveFile,
  cacheFileName,
  forgetSharedFiles,
  SHARED_KEPT_MS,
  tidySharedFiles,
  watchAway,
} from "./platform";
// Loaded with the app plugin for a link; here first, so their first load isn't in a test's time.
import "./appLinks";
import "@caretook/auth/pkce";

/** Let the dynamic imports and their listeners settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A minimal document: visibility and its listeners, and an `a` the web download clicks. */
function fakeDocument() {
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  const clicked: { href: string; download: string }[] = [];
  return {
    visibilityState: "visible" as DocumentVisibilityState,
    clicked,
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: (event: unknown) => void) => listeners.get(type)?.delete(fn),
    dispatch: (type: string, event: unknown = {}) => listeners.get(type)?.forEach((fn) => fn(event)),
    createElement: () => {
      const link = {
        href: "",
        download: "",
        click: () => clicked.push({ href: link.href, download: link.download }),
      };
      return link;
    },
  };
}

let doc: ReturnType<typeof fakeDocument>;
const windowOpen = vi.fn();

/** Run as `platform`: the native build in Capacitor on a phone, or the web. */
function runAs(platform: "ios" | "android" | "web") {
  vi.stubEnv("BUILD_TARGET", platform === "web" ? "web" : "native");
  vi.stubGlobal(
    "Capacitor",
    platform === "web" ? undefined : { isNativePlatform: () => true, getPlatform: () => platform },
  );
}

beforeEach(() => {
  doc = fakeDocument();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", {
    open: windowOpen,
    location: { href: "capacitor://localhost/app", origin: "capacitor://localhost" },
  });
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }));
  plugins.listeners.clear();
  plugins.cache.clear();
  plugins.removed.length = 0;
  plugins.launchUrl = undefined;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("which platform", () => {
  it.each(["ios", "android"] as const)("is the app on %s", (platform) => {
    runAs(platform);
    expect(isNativeApp()).toBe(true);
    expect(nativePlatform()).toBe(platform);
  });

  it("is the web on the web build, and for the native build in a browser", () => {
    runAs("web");
    expect([isNativeApp(), nativePlatform()]).toEqual([false, "web"]);
    vi.stubEnv("BUILD_TARGET", "native");
    expect(isNativeApp()).toBe(false);
    // A web build never counts as the app, whatever the page holds.
    vi.stubEnv("BUILD_TARGET", "web");
    vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => "ios" });
    expect(isNativeApp()).toBe(false);
  });
});

describe("openExternal", () => {
  it.each(["ios", "android"] as const)("opens the in-app browser on %s", async (platform) => {
    runAs(platform);
    await openExternal("https://help.caretook.com/");
    expect(plugins.browserOpen).toHaveBeenCalledWith({ url: "https://help.caretook.com/" });
    expect(windowOpen).not.toHaveBeenCalled();
  });

  it("opens a new tab on the web", async () => {
    runAs("web");
    await openExternal("https://help.caretook.com/");
    expect(windowOpen).toHaveBeenCalledWith("https://help.caretook.com/", "_blank", "noopener,noreferrer");
    expect(plugins.browserOpen).not.toHaveBeenCalled();
  });
});

describe("saveFile", () => {
  const blob = () => new Blob(['{"a":1}'], { type: "application/json" });
  const NOW = 1_800_000_000_000;
  beforeEach(() => void vi.spyOn(Date, "now").mockReturnValue(NOW));
  afterEach(() => void vi.restoreAllMocks());

  it.each(["ios", "android"] as const)(
    "writes to the cache and opens the share sheet on %s",
    async (platform) => {
      runAs(platform);
      await saveFile("caretook-export.json", blob());
      expect(plugins.writeFile).toHaveBeenCalledWith({
        path: `shared/${NOW}/caretook-export.json`,
        data: btoa('{"a":1}'),
        directory: "CACHE",
        recursive: true,
      });
      expect(plugins.share).toHaveBeenCalledWith({
        title: "caretook-export.json",
        files: [`file:///cache/shared/${NOW}/caretook-export.json`],
      });
      expect(doc.clicked).toEqual([]);
    },
  );

  it("writes a name with a slash or a reserved mark as one file in the cache", async () => {
    runAs("ios");
    await saveFile("Visit 12/21: notes?.pdf", blob());
    expect(plugins.writeFile).toHaveBeenCalledWith(
      expect.objectContaining({ path: `shared/${NOW}/Visit 12-21- notes-.pdf` }),
    );
    expect(cacheFileName("../..")).toBe("-..");
    expect(cacheFileName("  ")).toBe("file");
  });

  it("keeps each shared file for a day, one of the same name too, and none once the device is wiped", async () => {
    runAs("android");
    await saveFile("export.json", blob());
    vi.mocked(Date.now).mockReturnValue(NOW + 1);
    await saveFile("export.json", blob());
    expect([...plugins.cache]).toEqual([`shared/${NOW}/export.json`, `shared/${NOW + 1}/export.json`]);
    vi.mocked(Date.now).mockReturnValue(NOW + SHARED_KEPT_MS + 1);
    await saveFile("later.pdf", blob());
    expect([...plugins.cache]).toEqual([
      `shared/${NOW + 1}/export.json`,
      `shared/${NOW + SHARED_KEPT_MS + 1}/later.pdf`,
    ]);
    await forgetSharedFiles();
    expect(plugins.cache.size).toBe(0);
  });

  it("wipes nothing without complaint, but reports a folder that won't go", async () => {
    runAs("ios");
    await expect(forgetSharedFiles()).resolves.toBeUndefined();
    plugins.cache.add("shared/1/locked.pdf");
    plugins.rmdir.mockRejectedValueOnce(
      Object.assign(new Error("'rmdir' failed"), { code: "OS-PLUG-FILE-0013" }),
    );
    await expect(forgetSharedFiles()).rejects.toThrow("'rmdir' failed");
  });

  it("tidies what an earlier build left, and shares all the same when tidying fails", async () => {
    runAs("ios");
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await tidySharedFiles();
    expect(logged).not.toHaveBeenCalled();
    plugins.cache.add("shared/Visit notes.pdf").add(`shared/${NOW}/fresh.pdf`);
    await tidySharedFiles();
    expect([...plugins.cache]).toEqual([`shared/${NOW}/fresh.pdf`]);
    plugins.readdir.mockRejectedValueOnce(new Error("Permission denied"));
    await saveFile("export.json", blob());
    expect(logged).toHaveBeenCalledOnce();
    expect(plugins.share).toHaveBeenCalledOnce();
  });

  it("takes a closed share sheet as done, and passes other failures on", async () => {
    runAs("ios");
    plugins.share.mockRejectedValueOnce(new Error("Share canceled"));
    await expect(saveFile("a.json", blob())).resolves.toBeUndefined();
    plugins.share.mockRejectedValueOnce(new Error("No files"));
    await expect(saveFile("a.json", blob())).rejects.toThrow("No files");
  });

  it("downloads through a link on the web", async () => {
    runAs("web");
    await saveFile("caretook-export.json", blob());
    expect(doc.clicked).toEqual([{ href: "blob:x", download: "caretook-export.json" }]);
    expect(plugins.writeFile).not.toHaveBeenCalled();
  });
});

describe("keepFile", () => {
  const blob = () => new Blob(["{}"], { type: "application/json" });

  it("on Android asks where to save, keeps no copy, and takes a closed dialog as no save and no failure", async () => {
    runAs("android");
    plugins.deleteFile.mockImplementation(({ path }) => {
      plugins.cache.delete(path.replace("file:///cache/", ""));
      return Promise.resolve();
    });
    await expect(keepFile("export.json", blob())).resolves.toBe(true);
    expect(plugins.save).toHaveBeenCalledWith({
      file: expect.stringMatching(/^file:\/\/\/cache\/shared\/\d+\/export\.json$/) as string,
      name: "export.json",
      type: "application/json",
    });
    plugins.save.mockResolvedValueOnce({ how: "cancelled" });
    await expect(keepFile("export.json", blob())).resolves.toBe(false);
    plugins.save.mockRejectedValueOnce(new Error("The file wasn't saved"));
    await expect(keepFile("export.json", blob())).rejects.toThrow("wasn't saved");
    expect(plugins.cache.size).toBe(0);
    expect(plugins.share).not.toHaveBeenCalled();
  });

  it("hands it to the share sheet on an Android phone with no such dialog, and on an iPhone", async () => {
    runAs("android");
    plugins.save.mockResolvedValueOnce({ how: "none" });
    await expect(keepFile("export.json", blob())).resolves.toBe(true);
    runAs("ios");
    await expect(keepFile("export.json", blob())).resolves.toBe(true);
    expect(plugins.share).toHaveBeenCalledTimes(2);
    expect(plugins.save).toHaveBeenCalledTimes(1);
  });
});

describe("watchAway", () => {
  type Told = Record<string, (event?: object) => void>;
  const watched = async (platform: "ios" | "android" | "web") => {
    runAs(platform);
    const told: string[] = [];
    const stop = watchAway({ onLeft: () => told.push("left"), onBack: () => told.push("back") });
    await settle();
    return { told, stop, say: Object.fromEntries(plugins.listeners) as Told };
  };

  it("on an iPhone says it was left even when only the coming back is heard, and back once it is active", async () => {
    const { told, stop, say } = await watched("ios");
    say.resume!();
    say.appStateChange!({ isActive: false });
    expect(told).toEqual(["left"]);
    say.appStateChange!({ isActive: true });
    expect(told).toEqual(["left", "back"]);
    stop();
    expect(plugins.removed.sort()).toEqual(["appStateChange", "pause", "resume"]);
  });

  it("on Android never takes a pause for leaving: the camera's own question is one", async () => {
    const { told, say } = await watched("android");
    expect(say.pause).toBeUndefined();
    say.resume!();
    expect(told).toEqual(["back"]);
  });

  it("listens to nothing on the web", async () => {
    expect((await watched("web")).say).toEqual({});
  });
});

describe("onResume and onPause", () => {
  it.each(["ios", "android"] as const)("follow the app's own events on %s", async (platform) => {
    runAs(platform);
    const resumed = vi.fn();
    const paused = vi.fn();
    const stopResume = onResume(resumed);
    const stopPause = onPause(paused);
    await settle();
    plugins.listeners.get("resume")!();
    plugins.listeners.get("pause")!();
    expect([resumed.mock.calls.length, paused.mock.calls.length]).toEqual([1, 1]);
    stopResume();
    stopPause();
    expect(plugins.removed.sort()).toEqual(["pause", "resume"]);
  });

  it("removes a listener stopped before the plugin had loaded", async () => {
    runAs("android");
    onResume(() => {})();
    await settle();
    expect(plugins.removed).toEqual(["resume"]);
  });

  it("follow the page's visibility on the web", () => {
    runAs("web");
    const resumed = vi.fn();
    const paused = vi.fn();
    const stop = [onResume(resumed), onPause(paused)];
    doc.visibilityState = "hidden";
    doc.dispatch("visibilitychange");
    doc.visibilityState = "visible";
    doc.dispatch("visibilitychange");
    expect([resumed.mock.calls.length, paused.mock.calls.length]).toEqual([1, 1]);
    stop.forEach((fn) => fn());
    doc.dispatch("visibilitychange");
    expect(resumed).toHaveBeenCalledTimes(1);
  });
});

describe("onAppLink", () => {
  it.each(["ios", "android"] as const)(
    "hands on the launch link and each later one on %s",
    async (platform) => {
      runAs(platform);
      plugins.launchUrl = "https://caretook.com/invite/abc";
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      const opened: string[] = [];
      const stop = onAppLink((url) => opened.push(url.pathname));
      await vi.waitFor(() => expect(opened).toHaveLength(1));
      plugins.listeners.get("appUrlOpen")!({ url: "https://caretook.com/app/groups/g1" });
      plugins.listeners.get("appUrlOpen")!({ url: "not a url" });
      expect(opened).toEqual(["/invite/abc", "/app/groups/g1"]);
      expect(logged).toHaveBeenCalledTimes(1);
      stop();
      expect(plugins.removed).toEqual(["appUrlOpen"]);
    },
  );

  describe("a link the page was opened by, after the page reloads", () => {
    const kept = new Map<string, string>();
    /** The page starts (again), and everything it is handed. */
    const load = async () => {
      const opened: string[] = [];
      const stop = onAppLink((url) => opened.push(url.pathname + url.search));
      await vi.waitFor(() => expect(plugins.listeners.has("appUrlOpen")).toBe(true));
      // The digest is Web Crypto's: more than one turn of the loop.
      await new Promise((resolve) => setTimeout(resolve, 20));
      return { opened, stop };
    };
    const SIGN_IN = "/sign-in-link?token=fictional-token&next=%2Fapp";
    const RESET = "/reset-password?token=fictional-token";

    beforeEach(() => {
      kept.clear();
      vi.stubGlobal("sessionStorage", {
        getItem: (key: string) => kept.get(key) ?? null,
        setItem: (key: string, value: string) => void kept.set(key, value),
      });
      runAs("ios");
    });

    it.each([SIGN_IN, RESET])(
      "isn't handed on again when emailed (%s), and its token isn't kept",
      async (link) => {
        plugins.launchUrl = `https://caretook.com${link}`;
        const first = await load();
        expect(first.opened).toEqual([link]);
        first.stop();
        expect([...kept.values()].join()).not.toContain("fictional-token");

        plugins.listeners.clear();
        const again = await load();
        expect(again.opened).toEqual([]);
        // Tapped again in the email, it opens. It is kept a moment later: not in the next test's storage.
        kept.clear();
        plugins.listeners.get("appUrlOpen")!({ url: plugins.launchUrl });
        expect(again.opened).toEqual([link]);
        await vi.waitFor(() => expect(kept.size).toBe(1));
        again.stop();
      },
    );

    it("isn't handed on again when it came while the app ran; a different one is", async () => {
      const first = await load();
      plugins.listeners.get("appUrlOpen")!({ url: `https://caretook.com${SIGN_IN}` });
      expect(first.opened).toEqual([SIGN_IN]);
      await vi.waitFor(() => expect(kept.size).toBe(1));
      first.stop();

      plugins.listeners.clear();
      plugins.launchUrl = `https://caretook.com${SIGN_IN}`;
      const again = await load();
      expect(again.opened).toEqual([]);
      again.stop();

      plugins.listeners.clear();
      plugins.launchUrl = `https://caretook.com${SIGN_IN}&other=1`;
      const other = await load();
      expect(other.opened).toEqual([`${SIGN_IN}&other=1`]);
      other.stop();
    });

    it("is still handed on when storage can't be used, which is logged without the link", async () => {
      const refuse = () => {
        throw new Error("storage refused");
      };
      vi.stubGlobal("sessionStorage", { getItem: refuse, setItem: refuse });
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      plugins.launchUrl = `https://caretook.com${SIGN_IN}`;
      const page = await load();
      expect(page.opened).toEqual([SIGN_IN]);
      expect(logged).toHaveBeenCalledTimes(2);
      expect(logged.mock.calls.flat().join()).not.toContain("fictional-token");
      page.stop();
    });

    it.each(["https://caretook.com/invite/abc", "com.caretook.app://native/return?code=x"])(
      "is handed on as ever, and nothing kept, for %s",
      async (link) => {
        plugins.launchUrl = link;
        for (let i = 0; i < 2; i++) {
          plugins.listeners.clear();
          const page = await load();
          expect(page.opened).toHaveLength(1);
          page.stop();
        }
        expect(kept.size).toBe(0);
      },
    );
  });

  it("does nothing on the web", async () => {
    runAs("web");
    const fn = vi.fn();
    onAppLink(fn)();
    await settle();
    expect(plugins.listeners.size).toBe(0);
  });
});

describe("installNativeLinks", () => {
  /** A click on an `a` with these attributes. */
  const click = (link: { href: string; target?: string; download?: boolean }) => {
    const anchor = {
      href: new URL(link.href, "capacitor://localhost/app").href,
      target: link.target ?? "",
      hasAttribute: (name: string) => name === "download" && !!link.download,
    };
    const event = {
      button: 0,
      defaultPrevented: false,
      target: { closest: () => anchor },
      preventDefault: vi.fn(),
    };
    doc.dispatch("click", event);
    return event.preventDefault.mock.calls.length > 0;
  };

  it("opens links to other origins in the in-app browser, and leaves the rest alone", async () => {
    runAs("ios");
    const stop = installNativeLinks(doc as unknown as Document);
    expect(click({ href: "https://help.caretook.com/guide", target: "_blank" })).toBe(true);
    expect(click({ href: "https://calendar.google.com/x" })).toBe(true);
    expect(click({ href: "/app/groups/g1" })).toBe(false);
    expect(click({ href: "tel:+15555550100" })).toBe(false);
    expect(click({ href: "mailto:someone@example.com" })).toBe(false);
    expect(click({ href: "blob:capacitor://localhost/1", target: "_blank" })).toBe(false);
    expect(click({ href: "https://caretook.com/x", download: true })).toBe(false);
    await settle();
    expect(plugins.browserOpen.mock.calls.map(([options]) => options.url)).toEqual([
      "https://help.caretook.com/guide",
      "https://calendar.google.com/x",
    ]);
    stop();
    expect(click({ href: "https://help.caretook.com/" })).toBe(false);
  });

  it("installs nothing on the web", () => {
    runAs("web");
    installNativeLinks(doc as unknown as Document);
    expect(click({ href: "https://help.caretook.com/", target: "_blank" })).toBe(false);
  });
});
