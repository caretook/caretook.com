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

/** Can this build print? Not in the app: a WebView has no print (people print from the web). */
export const canPrint = (): boolean => !isNativeApp();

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

/** The app cache's folder for files handed to the share sheet (an export, a document). */
const SHARED_FOLDER = "shared";

/**
 * Delete the files handed to the share sheet: before each new one, and on every
 * device wipe (`forgetUserData`: sign-out, account deletion), so no copy of an
 * export or a document outlives them. Nothing on the web, where a download is
 * the person's own file.
 */
export async function forgetSharedFiles(): Promise<void> {
  if (!isNativeApp()) return;
  const { Directory, Filesystem } = await import("@capacitor/filesystem");
  try {
    await Filesystem.rmdir({ path: SHARED_FOLDER, directory: Directory.Cache, recursive: true });
  } catch (error) {
    // No folder yet is nothing to delete; anything else leaves files behind.
    const exists = await Filesystem.stat({ path: SHARED_FOLDER, directory: Directory.Cache }).then(
      () => true,
      () => false,
    );
    if (exists) throw error;
  }
}

/**
 * Hand a file to the person: the share sheet in the app (save to Files, send,
 * open in another app), written first to the app's cache (`forgetSharedFiles`); a download on the web.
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
  const [{ Directory, Filesystem }, { Share }] = await Promise.all([
    import("@capacitor/filesystem"),
    import("@capacitor/share"),
  ]);
  // One shared file at a time: the last one goes before the next is written.
  await forgetSharedFiles();
  const { uri } = await Filesystem.writeFile({
    path: `${SHARED_FOLDER}/${cacheFileName(name)}`,
    data: await base64Of(blob),
    directory: Directory.Cache,
    recursive: true,
  });
  try {
    await Share.share({ title: name, files: [uri] });
  } catch (error) {
    // Closing the sheet without picking anything isn't a failure.
    if (!/cancel/i.test(String((error as Error | undefined)?.message))) throw error;
  }
}

/** Listen to the app's own plugin, `resume` or `pause`. */
function appListener(event: "resume" | "pause", fn: () => void): Unlisten {
  let removed = false;
  let remove: (() => Promise<void>) | undefined;
  void import("@capacitor/app").then(async ({ App }) => {
    const handle =
      event === "resume" ? await App.addListener("resume", fn) : await App.addListener("pause", fn);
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
 * `fn` with each link the app is opened by (a universal link or App Link,
 * including the one it launched with). Nothing on the web: a link there is a page load.
 */
export function onAppLink(fn: (url: URL) => void): Unlisten {
  if (!isNativeApp()) return () => {};
  let removed = false;
  let remove: (() => Promise<void>) | undefined;
  const deliver = (url: string | undefined) => {
    if (removed || !url) return;
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch (error) {
      console.error("App link: not a URL, nothing to open", url, error);
      return;
    }
    fn(parsed);
  };
  void import("@capacitor/app").then(async ({ App }) => {
    const handle = await App.addListener("appUrlOpen", (event) => deliver(event.url));
    if (removed) return void handle.remove();
    remove = () => handle.remove();
    deliver((await App.getLaunchUrl())?.url);
  });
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
