import { setup } from "@caretook/data/i18n";
import { installSteps } from "~/components/install/installCopy";
import { textOf } from "~/lib/i18n/text";
import { textForRequest, withText } from "~/.server/text";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  STANDALONE_QUERY,
  currentInstallWay,
  installWay,
  onIosOutsideSafari,
  promptAsked,
  promptInstall,
  resetInstall,
  subscribeInstall,
  watchInstall,
  type InstallDevice,
} from "./install";

const touch = (userAgent: string) => ({ userAgent, maxTouchPoints: 5 });
const WEBKIT = "AppleWebKit/605.1.15 (KHTML, like Gecko)";
const IPHONE_OS = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) ${WEBKIT}`;
const IPAD_OS = `Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) ${WEBKIT}`;
const MAC = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT}`;
const SAFARI = "Version/18.0 Mobile/15E148 Safari/604.1";
const IPHONE = touch(`${IPHONE_OS} ${SAFARI}`);
const IPAD = touch(`${IPAD_OS} ${SAFARI}`);
const TOUCH_MAC = touch(`${MAC} Version/18.0 Safari/605.1.15`);
const BLINK = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)";
const CHROME = touch(`${BLINK} Chrome/140.0.0.0 Mobile Safari/537.36`);
const brands = (...names: string[]) => ({ userAgentData: { brands: names.map((brand) => ({ brand })) } });
const ANDROID = { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8)", maxTouchPoints: 5 };
const WINDOWS = { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", maxTouchPoints: 10 };

const way = (device: Partial<InstallDevice>) =>
  installWay({
    nav: ANDROID,
    coarsePointer: true,
    standalone: false,
    target: "web",
    hasPrompt: false,
    ...device,
  });

describe("installWay", () => {
  it.each<[string, Partial<InstallDevice>]>([
    ["a desktop", { nav: { userAgent: MAC, maxTouchPoints: 0 }, coarsePointer: false }],
    ["a touch Windows laptop", { nav: WINDOWS }],
    ["the installed app", { standalone: true }],
    ["the installed app on iOS", { nav: { ...IPHONE, standalone: true } }],
    ["the native app", { target: "native" }],
  ])("is null on %s, even with a prompt", (_, device) => {
    expect(way(device)).toBeNull();
    expect(way({ ...device, hasPrompt: true })).toBeNull();
  });

  it("is the prompt once the browser has offered one", () => {
    expect(way({ hasPrompt: true })).toBe("prompt");
  });

  it.each([
    ["an iPhone", IPHONE],
    ["an iPad", IPAD],
    ["an iPad in desktop mode", TOUCH_MAC],
  ])("is ios in Safari on %s", (_, nav) => {
    expect(way({ nav })).toBe("ios");
  });

  it.each([
    ["Chrome", touch(`${IPHONE_OS} CriOS/140.0.0.0 Mobile/15E148 Safari/604.1`)],
    ["Chrome on an iPad in desktop mode", touch(`${MAC} CriOS/140 Version/11.1.1 Safari/605.1.15`)],
    ["Firefox", touch(`${IPHONE_OS} FxiOS/140.0 Mobile/15E148 Safari/605.1.15`)],
    ["Firefox on an iPad", touch(`${IPAD_OS} FxiOS/140.0 Mobile/15E148 Safari/605.1.15`)],
    ["Edge", touch(`${IPHONE_OS} Version/18.0 EdgiOS/140.0.0.0 Mobile/15E148 Safari/604.1`)],
    ["Opera", touch(`${IPHONE_OS} ${SAFARI} OPT/5.0`)],
    ["DuckDuckGo", touch(`${IPHONE_OS} ${SAFARI} Ddg/18.0`)],
    ["Brave", { ...IPHONE, brave: {} }],
    ["an in-app browser", touch(`${IPHONE_OS} Mobile/15E148 [FBAN/FBIOS;FBAV/500.0]`)],
    ["a bare web view", touch(`${IPHONE_OS} Mobile/15E148`)],
  ])("is null on iOS in %s", (_, nav) => {
    expect(way({ nav })).toBeNull();
    expect(way({ nav, hasPrompt: true })).toBeNull();
  });

  it.each([
    ["on a phone", CHROME],
    ["on a tablet", touch(`${BLINK} Chrome/140.0.0.0 Safari/537.36`)],
    ["by its brand", { ...CHROME, ...brands("Chromium", "Google Chrome") }],
  ])("is chrome in Android Chrome %s, the prompt once offered", (_, nav) => {
    expect(way({ nav })).toBe("chrome");
    expect(way({ nav, hasPrompt: true })).toBe("prompt");
  });

  it.each([
    ["Opera", touch(`${BLINK} Chrome/140.0.0.0 Mobile Safari/537.36 OPR/80.0.0.0`)],
    ["Brave", { ...CHROME, brave: {} }],
    ["a browser with Chrome's user agent and another brand", { ...CHROME, ...brands("Chromium", "Other") }],
    ["an unknown one", ANDROID],
  ])("is the browser's menu on Android in %s, the prompt once offered", (_, nav) => {
    expect(way({ nav })).toBe("menu");
    expect(way({ nav, hasPrompt: true })).toBe("prompt");
  });

  it.each([
    [
      "samsung",
      "Samsung Internet",
      touch(`${BLINK} SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36`),
    ],
    ["firefox", "Firefox", touch("Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0")],
    ["edge", "Edge", touch(`${BLINK} Chrome/140.0.0.0 Mobile Safari/537.36 EdgA/140.0.0.0`)],
  ] as const)("is %s in Android %s, the prompt once offered", (expected, _, nav) => {
    expect(way({ nav })).toBe(expected);
    expect(way({ nav, hasPrompt: true })).toBe("prompt");
  });

  it.each([
    [
      "a web view",
      touch(BLINK.replace("K)", "K; wv)") + " Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36"),
    ],
    ["an in-app browser", touch(`${CHROME.userAgent} Instagram 300.0.0.0 Android`)],
  ])("is null on Android in %s", (_, nav) => {
    expect(way({ nav })).toBeNull();
    expect(way({ nav, hasPrompt: true })).toBeNull();
  });
});

describe("onIosOutsideSafari", () => {
  const outside = (device: Partial<InstallDevice>) =>
    onIosOutsideSafari({ nav: ANDROID, coarsePointer: true, standalone: false, target: "web", ...device });
  const IPHONE_CHROME = touch(`${IPHONE_OS} CriOS/140.0.0.0 Mobile/15E148 Safari/604.1`);

  it.each([
    ["Chrome on an iPhone", IPHONE_CHROME],
    ["Edge", touch(`${IPHONE_OS} Version/18.0 EdgiOS/140.0.0.0 Mobile/15E148 Safari/604.1`)],
    ["Firefox", touch(`${IPHONE_OS} FxiOS/140.0 Mobile/15E148 Safari/605.1.15`)],
    ["Chrome on an iPad in desktop mode", touch(`${MAC} CriOS/140 Version/11.1.1 Safari/605.1.15`)],
  ])("is true in %s", (_, nav) => {
    expect(outside({ nav })).toBe(true);
  });

  it.each<[string, Partial<InstallDevice>]>([
    ["Safari on an iPhone", { nav: IPHONE }],
    ["Safari on an iPad in desktop mode", { nav: TOUCH_MAC }],
    [
      "Chrome on a Mac",
      { nav: { userAgent: `${MAC} Chrome/140.0.0.0`, maxTouchPoints: 0 }, coarsePointer: false },
    ],
    ["Chrome on Android", { nav: CHROME }],
    ["the home-screen app", { nav: touch(`${IPHONE_OS} Mobile/15E148`), standalone: true }],
    ["the home-screen app by Safari's own word", { nav: { ...IPHONE_CHROME, standalone: true } }],
    ["the native app", { nav: touch(`${IPHONE_OS} Mobile/15E148`), target: "native" }],
  ])("is false in %s", (_, device) => {
    expect(outside(device)).toBe(false);
  });
});

describe("installSteps", () => {
  it.each(["samsung", "edge", "firefox"] as const)("gives three steps for %s, in both languages", (name) => {
    const english = installSteps(name, textOf(setup));
    expect(english).toHaveLength(3);
    const spanish = withText(
      textForRequest(new Request("https://caretook.test/", { headers: { Cookie: "caretook:lang=es" } })),
      () => installSteps(name, textOf(setup)),
    );
    expect(spanish).toHaveLength(3);
    expect(spanish).not.toEqual(english);
    for (const step of [...english, ...spanish]) expect(step).not.toMatch(/^install\./);
  });
});

type Outcome = { outcome: "accepted" | "dismissed" };

/** A `beforeinstallprompt` whose answer the test gives. */
function promptEvent() {
  let resolve: (answer: Outcome) => void = () => {};
  const promise = new Promise<Outcome>((r) => (resolve = r));
  const choice = { promise, resolve };
  const prompt = vi.fn(() => Promise.resolve());
  const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
    prompt,
    userChoice: choice.promise,
  });
  return { event, prompt, choice };
}

describe("the kept prompt", () => {
  let page: EventTarget;
  let standalone: EventTarget & { matches: boolean };
  let told: ReturnType<typeof vi.fn<() => void>>;
  let stops: (() => void)[];

  beforeEach(() => {
    page = new EventTarget();
    standalone = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal("navigator", ANDROID);
    vi.stubGlobal("window", {
      matchMedia: (query: string) => (query === STANDALONE_QUERY ? standalone : { matches: true }),
    });
    told = vi.fn<() => void>();
    stops = [watchInstall(page), subscribeInstall(told)];
  });

  afterEach(() => {
    for (const stop of stops) stop();
    resetInstall();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("is never offered on the demo, nor any other way; elsewhere it is", () => {
    vi.stubEnv("APP_ENV", "demo");
    expect(currentInstallWay()).toBeNull();
    page.dispatchEvent(promptEvent().event);
    expect(currentInstallWay()).toBeNull();
    vi.stubEnv("APP_ENV", "production");
    expect(currentInstallWay()).toBe("prompt");
  });

  it("is taken from the browser, and subscribers are told", () => {
    expect(currentInstallWay()).toBe("menu");
    const { event } = promptEvent();
    page.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(currentInstallWay()).toBe("prompt");
    expect(told).toHaveBeenCalledOnce();
  });

  it("shows once, in the press, and stays the way until a refusal settles", async () => {
    const { event, prompt, choice } = promptEvent();
    page.dispatchEvent(event);
    promptInstall();
    expect(prompt).toHaveBeenCalledOnce();
    promptInstall();
    await Promise.resolve();
    expect(prompt).toHaveBeenCalledOnce();
    expect(currentInstallWay()).toBe("prompt");

    told.mockClear();
    choice.resolve({ outcome: "dismissed" });
    await vi.waitFor(() => expect(told).toHaveBeenCalledOnce());
    expect(currentInstallWay()).toBe("menu");
    promptInstall();
    expect(prompt).toHaveBeenCalledOnce();
  });

  it("tells subscribers it was asked, and that it was answered, the way unchanged while asked", async () => {
    const { event, choice } = promptEvent();
    page.dispatchEvent(event);
    expect(promptAsked()).toBe(false);
    told.mockClear();
    promptInstall();
    expect(told).toHaveBeenCalledOnce();
    expect(promptAsked()).toBe(true);
    expect(currentInstallWay()).toBe("prompt");

    choice.resolve({ outcome: "dismissed" });
    await vi.waitFor(() => expect(told).toHaveBeenCalledTimes(2));
    expect(promptAsked()).toBe(false);
  });

  it("goes straight from an acceptance to no way, never the menu", async () => {
    const { event, choice } = promptEvent();
    page.dispatchEvent(event);
    promptInstall();
    const ways: unknown[] = [];
    stops.push(subscribeInstall(() => ways.push(currentInstallWay())));
    choice.resolve({ outcome: "accepted" });
    await vi.waitFor(() => expect(ways).toEqual([null]));
  });

  it("is dropped when the browser refuses to show it", async () => {
    const { event, prompt } = promptEvent();
    prompt.mockRejectedValue(new Error("not allowed"));
    page.dispatchEvent(event);
    promptInstall();
    await vi.waitFor(() => expect(currentInstallWay()).toBe("menu"));
  });

  it("outlives the answer to an older one", async () => {
    const older = promptEvent();
    page.dispatchEvent(older.event);
    promptInstall();
    const newer = promptEvent();
    page.dispatchEvent(newer.event);
    older.choice.resolve({ outcome: "dismissed" });
    await older.choice.promise;
    expect(currentInstallWay()).toBe("prompt");
    promptInstall();
    expect(newer.prompt).toHaveBeenCalledOnce();
  });

  it("is dropped by an install, after which there is no way, until reset", () => {
    page.dispatchEvent(promptEvent().event);
    told.mockClear();
    page.dispatchEvent(new Event("appinstalled"));
    expect(told).toHaveBeenCalledOnce();
    expect(currentInstallWay()).toBeNull();
    resetInstall();
    expect(currentInstallWay()).toBe("menu");
  });

  it("follows the standalone query, and stops telling once unsubscribed", () => {
    standalone.matches = true;
    standalone.dispatchEvent(new Event("change"));
    expect(told).toHaveBeenCalledOnce();
    expect(currentInstallWay()).toBeNull();
    for (const stop of stops) stop();
    standalone.dispatchEvent(new Event("change"));
    page.dispatchEvent(promptEvent().event);
    expect(told).toHaveBeenCalledOnce();
  });
});
