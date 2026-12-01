import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  STANDALONE_QUERY,
  currentInstallWay,
  installWay,
  promptAsked,
  promptInstall,
  resetInstall,
  subscribeInstall,
  watchInstall,
  type InstallDevice,
} from "./install";

const IPHONE = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", maxTouchPoints: 5 };
const IPAD = { userAgent: "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)", maxTouchPoints: 5 };
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
const TOUCH_MAC = { userAgent: MAC, maxTouchPoints: 5 };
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
    ["a touch Mac", TOUCH_MAC],
  ])("is ios on %s", (_, nav) => {
    expect(way({ nav })).toBe("ios");
  });

  it("is the browser's menu on any other phone", () => {
    expect(way({})).toBe("menu");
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
