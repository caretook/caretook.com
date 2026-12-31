// The one place that knows the app runs in Capacitor. Screens
// call these; none imports `@capacitor/*` itself. Each has a web fallback,
// today's behaviour: a new tab, a download link, the page's visibility.
//
// Detection reads the `Capacitor` global the native shell injects before the
// page loads, so nothing is imported to answer it. Plugins load by dynamic
// import behind the build target: the web build folds `BUILD_TARGET` and
// drops them, so its bundle doesn't grow.

/** What the native shell injects as `window.Capacitor`. */
type CapacitorGlobal = { isNativePlatform?: () => boolean; getPlatform?: () => string };

/** Read on each call (tests stub it); the build folds it to a literal. */
const nativeBuild = () => import.meta.env.BUILD_TARGET === "native";

/** Is this the website, at any width and in a phone's browser too (never the native build)? */
export const isWebsite = (): boolean => !nativeBuild();

const capacitor = (): CapacitorGlobal | undefined =>
  (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor;

/** Is this the native app on a phone (not the native build in a browser, not the web)? */
export const isNativeApp = (): boolean => nativeBuild() && capacitor()?.isNativePlatform?.() === true;

/** `ios`, `android`, or `web` (the web, or the native build in a browser). */
export const nativePlatform = (): "ios" | "android" | "web" => {
  if (!isNativeApp()) return "web";
  const platform = capacitor()?.getPlatform?.();
  return platform === "ios" || platform === "android" ? platform : "web";
};

/** Remove a listener added by one of the `on…` functions. */
export type Unlisten = () => void;

/** Open a page outside the app: the in-app system browser in the app, a new tab on the web. */
export async function openExternal(url: string): Promise<void> {
  if (!isNativeApp()) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  const { Browser } = await import("@capacitor/browser");
  await Browser.open({ url });
}

/** A file's bytes as base64, for Filesystem's `writeFile`. */
async function base64Of(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  // In pieces: a spread of a large array overflows the call stack.
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** How long a download link's URL stays: a browser may still be reading a large file after the click. */
const URL_KEPT_MS = 60_000;

/**
 * A display name as one file in the app's cache: no folder separators, control
 * characters or reserved marks (a document named "Visit 12/21" would
 * otherwise be a path into a folder that doesn't exist), no leading dot.
 */
export const cacheFileName = (name: string) =>
  [...name]
    .map((c) => (c < " " || c === "\x7f" || '/\\:*?"<>|'.includes(c) ? "-" : c))
    .join("")
    .trim()
    .replace(/^\.+/, "") || "file";

/** The app cache's folder for files handed to the share sheet (an export, a document): each in a folder named by its time. */
const SHARED_FOLDER = "shared";

/** How long a shared file stays: the app it went to may read it late (a mail's draft, a queued upload). */
export const SHARED_KEPT_MS = 24 * 60 * 60 * 1000;

/** The plugin's code for a file or folder that isn't there, on both platforms (@capacitor/filesystem 9). */
const NOT_THERE = "OS-PLUG-FILE-0008";

const isNotThere = (error: unknown) => (error as { code?: unknown } | undefined)?.code === NOT_THERE;

/**
 * Delete the files handed to the share sheet, on every device wipe
 * (`forgetUserData`: sign-out, account deletion), so no copy of an export or a
 * document outlives them. Nothing on the web, where a download is the
 * person's own file. Throws when any may be left behind.
 */
export async function forgetSharedFiles(): Promise<void> {
  if (!isNativeApp()) return;
  const { Directory, Filesystem } = await import("@capacitor/filesystem");
  try {
    await Filesystem.rmdir({ path: SHARED_FOLDER, directory: Directory.Cache, recursive: true });
  } catch (error) {
    // No folder yet is nothing to delete.
    if (!isNotThere(error)) throw error;
  }
}

/**
 * Delete the shared files kept long enough (`SHARED_KEPT_MS`), and any not in a
 * folder named by its time (an earlier build's). Before each share, as the app
 * starts and as it comes back to the front. Never throws: what couldn't go is
 * logged and tried again the next time. Nothing on the web.
 */
export async function tidySharedFiles(now = Date.now()): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const { Directory, Filesystem } = await import("@capacitor/filesystem");
    const directory = Directory.Cache;
    const { files } = await Filesystem.readdir({ path: SHARED_FOLDER, directory });
    const done = await Promise.allSettled(
      files
        .filter(({ name }) => !/^\d+$/.test(name) || now - Number(name) > SHARED_KEPT_MS)
        .map(({ name, type }) => {
          const path = `${SHARED_FOLDER}/${name}`;
          return type === "directory"
            ? Filesystem.rmdir({ path, directory, recursive: true })
            : Filesystem.deleteFile({ path, directory });
        }),
    );
    for (const one of done)
      if (one.status === "rejected" && !isNotThere(one.reason))
        console.error("Couldn't delete an old shared file", one.reason);
  } catch (error) {
    // Nothing shared yet.
    if (!isNotThere(error)) console.error("Couldn't tidy the shared files", error);
  }
}

/** Write a file to the shared folder, the old ones tidied first. Answers its address. */
async function writeShared(name: string, blob: Blob): Promise<string> {
  const { Directory, Filesystem } = await import("@capacitor/filesystem");
  await tidySharedFiles();
  const { uri } = await Filesystem.writeFile({
    // A folder of its own, so a second file of the same name leaves the first alone.
    path: `${SHARED_FOLDER}/${Date.now()}/${cacheFileName(name)}`,
    data: await base64Of(blob),
    directory: Directory.Cache,
    recursive: true,
  });
  return uri;
}

/**
 * Hand a file to the person: the share sheet in the app (save to Files, send,
 * open in another app), written first to the app's cache (`tidySharedFiles` says how long it stays); a download on the web.
 */
export async function saveFile(name: string, blob: Blob): Promise<void> {
  if (!isNativeApp()) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), URL_KEPT_MS);
    return;
  }
  const { Share } = await import("@capacitor/share");
  const uri = await writeShared(name, blob);
  try {
    await Share.share({ title: name, files: [uri] });
  } catch (error) {
    // Closing the sheet without picking anything isn't a failure.
    if (!/cancel/i.test(String((error as Error | undefined)?.message))) throw error;
  }
}

type SaveFilePlugin = {
  save(options: {
    file: string;
    name: string;
    type: string;
  }): Promise<{ how: "saved" | "cancelled" | "none" }>;
};
/** Once, and in an object, never bare: the plugin is a proxy whose `then` never answers. */
let saver: Promise<{ SaveFile: SaveFilePlugin }> | undefined;
const loadSaver = () =>
  (saver ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    SaveFile: registerPlugin<SaveFilePlugin>("SaveFile"),
  })));

/**
 * Save a file for the person to keep (an export): Android's own "save as" dialog, whose share sheet only offers apps
 * to send to; elsewhere, and on an Android phone with no such dialog, as `saveFile`. False when they closed the
 * dialog, which is no failure. The cache's copy goes at once.
 */
export async function keepFile(name: string, blob: Blob): Promise<boolean> {
  if (nativePlatform() === "android") {
    const how = await placeFile(name, blob);
    if (how !== "none") return how === "saved";
  }
  await saveFile(name, blob);
  return true;
}

async function placeFile(name: string, blob: Blob) {
  const [{ Filesystem }, { SaveFile }] = await Promise.all([import("@capacitor/filesystem"), loadSaver()]);
  const uri = await writeShared(name, blob);
  try {
    return (await SaveFile.save({ file: uri, name: cacheFileName(name), type: blob.type })).how;
  } finally {
    await Filesystem.deleteFile({ path: uri }).catch((error: unknown) =>
      console.error("Couldn't delete the saved file's copy", error),
    );
  }
}

/** Listen to the app's own plugin: `resume`, `pause`, or `active` (in front and in use again). */
function appListener(event: "resume" | "pause" | "active", fn: () => void): Unlisten {
  let removed = false;
  let remove: (() => Promise<void>) | undefined;
  void import("@capacitor/app").then(async ({ App }) => {
    const handle =
      event === "active"
        ? await App.addListener("appStateChange", ({ isActive }) => isActive && fn())
        : event === "resume"
          ? await App.addListener("resume", fn)
          : await App.addListener("pause", fn);
    if (removed) void handle.remove();
    else remove = () => handle.remove();
  });
  return () => {
    removed = true;
    void remove?.();
  };
}

/** On the web: `fn` when the page's visibility becomes `state`. */
function visibilityListener(state: DocumentVisibilityState, fn: () => void): Unlisten {
  const listener = () => {
    if (document.visibilityState === state) fn();
  };
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
}

/** `fn` each time the app comes back to the front (the page shown again, on the web). */
export const onResume = (fn: () => void): Unlisten =>
  isNativeApp() ? appListener("resume", fn) : visibilityListener("visible", fn);

/** `fn` each time the app goes to the background (the page hidden, on the web). */
export const onPause = (fn: () => void): Unlisten =>
  isNativeApp() ? appListener("pause", fn) : visibilityListener("hidden", fn);

/**
 * The app left for the background, and in use again after it: for what the phone takes away meanwhile (the
 * camera). An iPhone tells a page of its leaving as it is put to sleep, so that word can be lost: coming to the
 * front says it too, before `onBack`, and `onLeft` may be told twice. There `onBack` waits until the app is
 * active, and also comes after a mere pause (the app switcher opened and shut). Android's own questions pause the
 * app as leaving does, so there `onLeft` is never called: whoever holds the thing hears it from the phone.
 * Nothing on the web.
 */
export function watchAway({ onLeft, onBack }: { onLeft: () => void; onBack: () => void }): Unlisten {
  const platform = nativePlatform();
  if (platform === "web") return () => {};
  const stops =
    platform === "ios"
      ? [appListener("pause", onLeft), appListener("resume", onLeft), appListener("active", onBack)]
      : [appListener("resume", onBack)];
  return () => stops.forEach((stop) => stop());
}

/** The digest of the last emailed link the app opened, for its run (the web view's session storage ends with it). */
const LAST_LINK_KEY = "caretook:last-app-link";

/** Storage that can't be used counts as empty, and is logged (never the link). */
const lastLink = {
  read: () => {
    try {
      return sessionStorage.getItem(LAST_LINK_KEY);
    } catch (error) {
      console.error("App link: couldn't read the last one opened", error);
      return null;
    }
  },
  write: (digest: string) => {
    try {
      sessionStorage.setItem(LAST_LINK_KEY, digest);
    } catch (error) {
      // A reload may then open the link again, which says it's used.
      console.error("App link: couldn't keep it as the last one opened", error);
    }
  },
};

/**
 * `fn` with each link the app is opened by (a universal link or App Link,
 * including the one it launched with). Nothing on the web: a link there is a page load.
 * The phone goes on answering its last link as the launch's after every reload
 * of the page, so an emailed one-time link handed on already isn't again;
 * tapped again, it is. It is known by its digest: the link holds a token.
 */
export function onAppLink(fn: (url: URL) => void): Unlisten {
  if (!isNativeApp()) return () => {};
  let removed = false;
  let remove: (() => Promise<void>) | undefined;
  const parse = (url: string): URL | null => {
    try {
      return new URL(url);
    } catch (error) {
      console.error("App link: not a URL, nothing to open", url, error);
      return null;
    }
  };
  void Promise.all([import("@capacitor/app"), import("./appLinks"), import("@caretook/auth/pkce")]).then(
    async ([{ App }, { isEmailedLinkPath }, { sha256 }]) => {
      /** An emailed link's digest; null for any other link, which is neither kept nor held back. */
      const digestOf = async (url: URL) => (isEmailedLinkPath(url.pathname) ? sha256(url.href) : null);
      const handle = await App.addListener("appUrlOpen", (event) => {
        const url = removed ? null : parse(event.url);
        if (!url) return;
        fn(url);
        void digestOf(url).then((digest) => digest && lastLink.write(digest));
      });
      if (removed) return void handle.remove();
      remove = () => handle.remove();
      const launch = (await App.getLaunchUrl())?.url;
      const url = launch ? parse(launch) : null;
      if (!url) return;
      const digest = await digestOf(url);
      if (removed || (digest && digest === lastLink.read())) return;
      if (digest) lastLink.write(digest);
      fn(url);
    },
  );
  return () => {
    removed = true;
    void remove?.();
  };
}

/**
 * Is `href` a page off this app's origin (http or https)? By scheme and host:
 * the URL API gives `capacitor://` (iOS) the origin "null".
 */
const isOffsite = (href: string) => {
  const url = new URL(href, window.location.href);
  const here = new URL(window.location.href);
  return (
    (url.protocol === "https:" || url.protocol === "http:") &&
    (url.protocol !== here.protocol || url.host !== here.host)
  );
};

/**
 * In the app, every link to another origin (the help site, a calendar
 * subscription, the legal pages, the API's own pages) opens in the in-app
 * system browser, so the WebView never navigates away from the app; this is
 * the one way, so a new outside link needs nothing of its own. Other schemes
 * (`tel:`, `mailto:`) the shell hands to the phone; blob and download links
 * are their callers' (`saveFile`). Installed once at start; nothing on the web.
 */
export function installNativeLinks(root: Document = document): Unlisten {
  if (!isNativeApp()) return () => {};
  const listener = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0) return;
    const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!link) return;
    const href = link.href;
    if (!href || href.startsWith("blob:") || link.hasAttribute("download")) return;
    if (!isOffsite(href)) return;
    event.preventDefault();
    void openExternal(href);
  };
  root.addEventListener("click", listener);
  return () => root.removeEventListener("click", listener);
}
