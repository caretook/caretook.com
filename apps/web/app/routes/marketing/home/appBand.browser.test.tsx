import { afterEach, describe, expect, test, vi } from "vitest";
import { resetAppOffer } from "~/lib/app-shell/appOffer";
import { resetAppInstalled } from "~/lib/app-shell/installedApp";
import { appStoreUrl, GET_PATH, PLAY_URL } from "~/lib/app-shell/storeLinks";
import { qrSvg } from "~/lib/core/qrSvg";
import { found } from "../../../../test/found";
import { openMarketing, scrollsSideways } from "../marketingWorld";
import { homeContent } from "./content";
import { homeContentEs } from "./content.es";

// Home's band that offers the app, by device and by what the stores have.

vi.mock("~/lib/core/qrSvg", { spy: true });

/** A made-up App Store id: the real one isn't known to the code yet. */
const APPLE_ID = "1234567890";
const BOTH = { appleId: APPLE_ID, play: true };
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36";
/** A phone: a coarse pointer and its browser's user agent. */
const phone = (userAgent: string) => {
  const media = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((q) =>
    q.includes("pointer: coarse") ? { ...media(q), matches: true } : media(q),
  );
  Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => userAgent });
};

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "userAgent");
  Reflect.deleteProperty(navigator, "getInstalledRelatedApps");
  resetAppInstalled();
  resetAppOffer();
});

const band = () => document.getElementById(homeContent.app.id);
const badges = () =>
  [...(band()?.querySelectorAll<HTMLAnchorElement>("[data-store-badge]") ?? [])].map((a) => a.href);

describe("the app band on Home", () => {
  test.each([
    ["an iPhone", IPHONE, appStoreUrl(APPLE_ID)],
    ["an Android phone", ANDROID, PLAY_URL],
  ])("%s gets its own store's badge alone, and no code", async (_, agent, url) => {
    phone(agent);
    resetAppOffer(BOTH);
    await openMarketing("/", { width: 320 });
    await expect.poll(badges).toEqual([url]);
    expect(band()?.querySelector("[data-get-code]")).toBeNull();
    expect(scrollsSideways()).toBe(false);
  });

  test.each([
    ["an Android phone that has the app: the button that opens it", ANDROID, "com.caretook.app", true],
    ["an Android phone that has another app: the badge", ANDROID, "com.example.other", false],
    ["an iPhone, whatever its browser says: the badge", IPHONE, "com.caretook.app", false],
  ])("%s", async (_, agent, id, opens) => {
    phone(agent);
    const asked = vi.fn(() => Promise.resolve([{ platform: "play", id }]));
    Object.defineProperty(navigator, "getInstalledRelatedApps", { configurable: true, value: asked });
    resetAppOffer(BOTH);
    await openMarketing("/es", { width: 320 });
    const button = () => band()?.querySelector<HTMLAnchorElement>("[data-app-open]");
    await expect.poll(() => asked.mock.calls.length + badges().length).toBeGreaterThan(0);
    if (opens) await found(button);
    else await expect.poll(badges).toHaveLength(1);
    expect(Boolean(button())).toBe(opens);
    expect(band()?.querySelector("h2")?.textContent).toBe(
      opens ? homeContentEs.app.haveHeading : homeContentEs.app.heading,
    );
    if (opens) expect(button()?.getAttribute("href")).toContain(`intent://${window.location.host}/app#`);
    expect(scrollsSideways()).toBe(false);
  });

  test("a computer gets every store's badge and a code for the phone, in the page's language", async () => {
    resetAppOffer(BOTH);
    await openMarketing("/es", { width: 1280 });
    await expect.poll(badges).toEqual([appStoreUrl(APPLE_ID), PLAY_URL]);
    const code = await found(() => band()?.querySelector<HTMLImageElement>("[data-get-code]"));
    expect(code.alt).toBe(homeContentEs.app.codeAlt);
    expect(vi.mocked(qrSvg).mock.calls.at(-1)).toEqual([new URL(GET_PATH, window.location.origin).href]);
    const images = [...(band()?.querySelectorAll<HTMLImageElement>("[data-store-badge] img") ?? [])];
    expect(images.map((img) => new URL(img.src).pathname)).toEqual([
      "/badges/app-store-es.svg",
      "/badges/google-play-es.png",
    ]);
  });

  test("a computer whose code can't be drawn isn't told to point a camera at it", async () => {
    vi.mocked(qrSvg).mockRejectedValueOnce(new Error("didn't load"));
    resetAppOffer(BOTH);
    await openMarketing("/", { width: 1280 });
    await expect.poll(badges).toHaveLength(2);
    await expect.poll(() => vi.mocked(qrSvg).mock.calls.length).toBeGreaterThan(0);
    expect(band()?.textContent).not.toContain(homeContent.app.code);
  });

  test.each([
    ["an iPhone while only Google Play has the app", IPHONE, { appleId: null, play: true }],
    ["a computer while no store has it", null, { appleId: null, play: false }],
  ])("%s sees no band", async (_, agent, listed) => {
    if (agent) phone(agent);
    resetAppOffer(listed);
    const { screen } = await openMarketing("/", { width: 390 });
    await expect.element(screen.getByRole("heading", { name: homeContent.tour.heading })).toBeVisible();
    expect(band()).toBeNull();
  });
});

describe("the same band on Features", () => {
  test("it stands right under Easy entry while a store has the app, and nowhere while none has", async () => {
    phone(IPHONE);
    resetAppOffer(BOTH);
    const { screen } = await openMarketing("/features", { width: 320 });
    await expect.poll(badges).toEqual([appStoreUrl(APPLE_ID)]);
    expect(band()?.previousElementSibling?.id).toBe("easy-entry");
    expect(scrollsSideways()).toBe(false);
    await screen.unmount();
    resetAppOffer({ appleId: null, play: false });
    const none = await openMarketing("/features", { width: 320 });
    await expect.element(none.screen.getByRole("heading", { level: 1 })).toBeVisible();
    expect(band()).toBeNull();
  });
});
