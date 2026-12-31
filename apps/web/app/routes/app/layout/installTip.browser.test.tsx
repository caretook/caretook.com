import type { DeviceRoute } from "../../../../test/device";

import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { Link, useNavigate } from "react-router";
import { frame, setup } from "@caretook/data/i18n";
import { queue } from "~/components/ui/toastQueue";
import { appUrls } from "~/lib/app-shell/appUrls";
import { currentInstallWay, promptInstall, resetInstall, watchInstall } from "~/lib/app-shell/install";
import { installListeners } from "~/lib/app-shell/installWatch";
import { cacheSettings, forgetSettings } from "~/lib/app-shell/me";
import { PROFILE_SHEET_STATE } from "~/lib/profiles/profileSheetLink";
import { textOf } from "~/lib/i18n/text";
import { installTestDatabase } from "~/lib/sync";
import { renderWithDevice } from "../../../../test/device";
import { TEST_GROUP, TEST_USER } from "../../../../test/fixtures";
import { fixClock, found } from "../../../../test/found";
import { getByCss } from "../../../../test/locators";

// The install tip, in the real frame on a phone: when the device's way and the
// settings show it, and what each of its buttons does. The pages are stand-ins.

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IOS_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8)";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const COMPUTER = "Mozilla/5.0 (X11; Linux x86_64)";
const TIMELINE = appUrls.timeline(TEST_GROUP.id);
const SETUP = appUrls.setup(TEST_GROUP.id, "medications");
const CACHE = `caretook:settings:${TEST_USER.id}`;
const KNOWN = `${CACHE}:known`;
const DISMISSED = `${CACHE}:install-tip`;

const PROFILE = appUrls.profile(TEST_GROUP.id);
const SHEET = appUrls.newAllergy(TEST_GROUP.id);
const MEDICATIONS = appUrls.medicationSchedule(TEST_GROUP.id);
const TIMELINE_SHEET = appUrls.newSheet(TEST_GROUP.id, "symptom");

/** Links to the pages the tests go to, the sheet's with the state a real link carries, and the browser's Back. */
function Links() {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" hidden data-back onClick={() => void navigate(-1)} />
      <Link to={TIMELINE} data-go="timeline">
        To the timeline
      </Link>
      <Link to={SETUP} data-go="setup">
        To setup
      </Link>
      <Link to={PROFILE} data-go="profile">
        To the profile
      </Link>
      <Link to={SHEET} state={PROFILE_SHEET_STATE} data-go="sheet">
        To the allergies
      </Link>
      <Link to={MEDICATIONS} data-go="medications">
        To Medications
      </Link>
      <Link to={TIMELINE_SHEET} data-go="timelineSheet">
        To the symptom sheet
      </Link>
    </>
  );
}

/** A stand-in at every group path, with a link to each page the tests go to. */
const PAGES: DeviceRoute = {
  path: "/app/groups/:groupId/*",
  id: "pages",
  module: {
    default: Links,
  },
};

/** This device's browser; the pointer is a finger, as on a phone. */
const device = (userAgent: string) =>
  Object.defineProperties(navigator, {
    userAgent: { configurable: true, get: () => userAgent },
    // Not the test browser's own brand.
    userAgentData: { configurable: true, get: () => undefined },
  });

/** The browser's install prompt, offered: what it was asked, and how to answer it. */
const offerPrompt = () => {
  const prompt = vi.fn(() => Promise.resolve());
  let answer: (outcome: "accepted" | "dismissed") => void = () => undefined;
  const userChoice = new Promise<{ outcome: "accepted" | "dismissed" }>((resolve) => {
    answer = (outcome) => resolve({ outcome });
  });
  window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt, userChoice }));
  return { prompt, answer };
};

const open = async (url: string = TIMELINE) => {
  const opened = await renderWithDevice({ route: PAGES, url, frame: true });
  // The tip's code is a chunk of its own: it listens for the device's way once it runs.
  await expect.poll(() => installListeners.size).toBeGreaterThan(0);
  return opened;
};

const tip = (way?: "prompt" | "ios" | "chrome" | "menu") =>
  getByCss(`[role=alertdialog]${way ? `[data-install-tip="${way}"]` : "[data-install-tip]"}`);
/** Tips queued, shown or not yet drawn: none once the hook has run means none will show. */
const tips = () => queue.visibleToasts.filter(({ content }) => content.data?.["data-install-tip"]);
const button = (key: "install" | "never" | "how") =>
  tip().getByRole("button", { name: textOf(frame)(`install.${key}`), exact: true });
const pressX = () => userEvent.click(tip().getByRole("button", { name: "Dismiss", exact: true }));
const go = (to: "timeline" | "setup" | "profile" | "sheet" | "medications" | "timelineSheet") =>
  userEvent.click(getByCss(`[data-go="${to}"]`));
const pending = () =>
  JSON.parse(localStorage.getItem(`caretook:settings-pending:${TEST_USER.id}`) ?? "null") as unknown;

let stopWatching = () => {};

beforeEach(() => {
  localStorage.clear();
  forgetSettings();
  localStorage.setItem(CACHE, "{}");
  localStorage.setItem(KNOWN, "true");
  const media = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((q) =>
    q.includes("pointer: coarse") ? { ...media(q), matches: true } : media(q),
  );
  stopWatching = watchInstall(window);
});
afterEach(() => {
  stopWatching();
  resetInstall();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  Reflect.deleteProperty(navigator, "userAgent");
  Reflect.deleteProperty(navigator, "userAgentData");
});

describe("shows", () => {
  test("for the browser's prompt, with Install and Never; Install calls the prompt, isn't a dismissal, and keeps it away while the prompt is unanswered; a new prompt shows it; it goes once the app is installed, without counting as dismissed", async () => {
    device(ANDROID);
    const { prompt } = offerPrompt();
    const opened = await open();
    await expect.element(tip("prompt")).toBeVisible();
    await expect.element(button("install")).toBeVisible();
    await expect.element(button("never")).toBeVisible();
    await userEvent.click(button("install"));
    expect(prompt).toHaveBeenCalledOnce();
    await expect.element(tip()).not.toBeInTheDocument();
    expect(localStorage.getItem(DISMISSED)).toBeNull();
    await go("setup");
    await expect.poll(opened.location).toBe(SETUP);
    await go("timeline");
    await expect.poll(opened.location).toBe(TIMELINE);
    await opened.settle();
    expect(tips()).toEqual([]);
    // A new prompt, not asked yet, shows it: only the unanswered one kept it away.
    offerPrompt();
    await expect.element(tip("prompt")).toBeVisible();
    // Once the app is installed it goes, without counting as dismissed.
    window.dispatchEvent(new Event("appinstalled"));
    await expect.element(tip()).not.toBeInTheDocument();
    expect(localStorage.getItem(DISMISSED)).toBeNull();
  });

  test("for iOS, one line with Show me how and Never, and no Install; Show me how opens the steps in a sheet and counts as seen: closed, it stays away, on a remount too", async () => {
    device(IPHONE);
    const first = await open();
    await expect.element(tip("ios")).toBeVisible();
    await expect
      .element(tip("ios").getByText(textOf(frame)("install.prompt"), { exact: true }))
      .toBeVisible();
    await expect.element(button("how")).toBeVisible();
    await expect.element(button("never")).toBeVisible();
    expect(button("install").elements()).toEqual([]);

    await userEvent.click(button("how"));
    const sheet = page.getByRole("dialog", { name: textOf(setup)("install.title") });
    await expect.element(sheet).toBeVisible();
    await expect.element(sheet.getByRole("listitem").first()).toBeVisible();
    await expect.element(tip()).not.toBeInTheDocument();
    expect(localStorage.getItem(DISMISSED)).not.toBeNull();
    expect(pending()).toBeNull();
    await userEvent.keyboard("{Escape}");
    await expect.element(sheet).not.toBeInTheDocument();
    await first.settle();
    expect(tips()).toEqual([]);
    await first.screen.unmount();
    await open();
    expect(tips()).toEqual([]);
  });

  test("on Android with no prompt, Chrome's steps, then the prompt once offered", async () => {
    device(ANDROID_CHROME);
    await open();
    await expect.element(tip("chrome")).toBeVisible();
    await expect
      .element(tip("chrome").getByText(textOf(frame)("install.prompt"), { exact: true }))
      .toBeVisible();
    await expect.element(button("how")).toBeVisible();
    expect(button("install").elements()).toEqual([]);
    offerPrompt();
    await expect.element(tip("prompt")).toBeVisible();
    await expect.element(button("install")).toBeVisible();
  });
});

// Each shows once what kept it away has changed, so it was that.
describe("doesn't show", () => {
  test("on the demo", async () => {
    vi.stubEnv("APP_ENV", "demo");
    device(IPHONE);
    const opened = await open();
    await opened.settle();
    expect(tips()).toEqual([]);
    vi.unstubAllEnvs();
    resetInstall();
    await expect.element(tip("ios")).toBeVisible();
  });

  test("on a device that can't install, or in iOS Chrome", async () => {
    device(COMPUTER);
    const opened = await open();
    expect(tips()).toEqual([]);
    device(IOS_CHROME);
    resetInstall();
    await opened.settle();
    expect(tips()).toEqual([]);
    device(IPHONE);
    resetInstall();
    await expect.element(tip("ios")).toBeVisible();
  });

  test("before the settings are known; then it goes over a setup page, and comes back after it", async () => {
    device(IPHONE);
    localStorage.removeItem(KNOWN);
    await open();
    expect(tips()).toEqual([]);
    localStorage.setItem(KNOWN, "true");
    cacheSettings(TEST_USER.id, { easyMode: "easy" });
    await expect.element(tip()).toBeVisible();
    await go("setup");
    await expect.element(tip()).not.toBeInTheDocument();
    expect(localStorage.getItem(DISMISSED)).toBeNull();
    await go("timeline");
    await expect.element(tip()).toBeVisible();
  });

  // It came over "Syncing your care groups…" (B-5181).
  test("on a new device, before the first sync is done; it comes once it is", async () => {
    device(IPHONE);
    const opened = await renderWithDevice({ route: PAGES, url: TIMELINE, frame: true, firstSyncDone: false });
    await expect.poll(() => installListeners.size).toBeGreaterThan(0);
    await opened.settle();
    expect(tips()).toEqual([]);
    await installTestDatabase(opened.db, { firstSyncDone: true });
    // PowerSync's word that its status changed, as at the first sync's end.
    opened.connect(true);
    await expect.element(tip("ios")).toBeVisible();
  });

  test("once the account has said never; and it goes when never is said on another device", async () => {
    device(IPHONE);
    localStorage.setItem(CACHE, JSON.stringify({ installTip: "never" }));
    await open();
    expect(tips()).toEqual([]);
    cacheSettings(TEST_USER.id, { installTip: undefined });
    await expect.element(tip()).toBeVisible();
    cacheSettings(TEST_USER.id, { installTip: "never" });
    await expect.element(tip()).not.toBeInTheDocument();
    expect(localStorage.getItem(DISMISSED)).toBeNull();
  });

  test("over a setup page, a profile sheet, the profile and Medications, and over a sheet on the timeline; it comes back on the timeline", async () => {
    device(IPHONE);
    const opened = await open();
    await expect.element(tip()).toBeVisible();
    await go("setup");
    await expect.element(tip()).not.toBeInTheDocument();
    await go("sheet");
    await expect.poll(opened.location).toBe(SHEET);
    await opened.settle();
    expect(tips()).toEqual([]);
    await go("profile");
    await expect.poll(opened.location).toBe(PROFILE);
    await opened.settle();
    expect(tips()).toEqual([]);
    await go("medications");
    await expect.poll(opened.location).toBe(MEDICATIONS);
    await opened.settle();
    expect(tips()).toEqual([]);
    // Leaving it isn't a dismissal.
    await go("timeline");
    await expect.element(tip()).toBeVisible();
    expect(localStorage.getItem(DISMISSED)).toBeNull();
    // A sheet over the timeline puts it away, so it doesn't cover the form's Cancel and Add (B-3092);
    // that isn't a dismissal, and Back to the timeline brings it back.
    await go("timelineSheet");
    await expect.poll(opened.location).toBe(TIMELINE_SHEET);
    await expect.element(tip()).not.toBeInTheDocument();
    expect(localStorage.getItem(DISMISSED)).toBeNull();
    document.querySelector<HTMLElement>("[data-back]")?.click();
    await expect.poll(opened.location).toBe(TIMELINE);
    await expect.element(tip()).toBeVisible();
  });

  test("on the setup page", async () => {
    device(IPHONE);
    await open(SETUP);
    expect(tips()).toEqual([]);
    await go("timeline");
    await expect.element(tip()).toBeVisible();
  });
});

describe("its buttons", () => {
  test("refusing the prompt Install opened counts as the x: no steps come after it", async () => {
    device(ANDROID_CHROME);
    const { answer } = offerPrompt();
    const opened = await open();
    await userEvent.click(button("install"));
    await expect.element(tip()).not.toBeInTheDocument();
    answer("dismissed");
    // The prompt is dropped, so the way is the browser's steps now.
    await expect.poll(currentInstallWay).toBe("chrome");
    await opened.settle();
    expect(tips()).toEqual([]);
    expect(localStorage.getItem(DISMISSED)).not.toBeNull();
    await opened.screen.unmount();
    localStorage.removeItem(DISMISSED);
    await open();
    await expect.element(tip("chrome")).toBeVisible();
  });

  test("accepting it isn't a dismissal", async () => {
    device(ANDROID_CHROME);
    const { answer } = offerPrompt();
    await open();
    await userEvent.click(button("install"));
    answer("accepted");
    await expect.poll(currentInstallWay).toBeNull();
    expect(localStorage.getItem(DISMISSED)).toBeNull();
  });

  test.each(["no-preference", "reduce"])(
    "Back with the steps open leaves the page and closes them for good (prefers-reduced-motion: %s)",
    async (value) => {
      const media = (features: object[]) =>
        (cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> }).send(
          "Emulation.setEmulatedMedia",
          { features },
        );
      onTestFinished(async () => void (await media([])));
      await media([{ name: "prefers-reduced-motion", value }]);
      fixClock();
      device(IPHONE);
      const opened = await open(PROFILE);
      await go("timeline");
      await userEvent.click(button("how"));
      const sheet = page.getByRole("dialog", { name: textOf(setup)("install.title") });
      await expect.element(sheet).toBeVisible();

      document.querySelector<HTMLElement>("[data-back]")?.click();
      await expect
        .poll(() => {
          vi.advanceTimersByTime(50);
          return opened.location();
        })
        .toBe(PROFILE);
      await opened.settle();
      // The fake clock lets the exit's hold go before the fade it times (real time) ends.
      await expect.poll(() => sheet.elements()).toEqual([]);
      // Long past the moment a sheet its caller kept open would come back.
      vi.advanceTimersByTime(2_000);
      await opened.settle();
      expect(sheet.elements()).toEqual([]);

      // Seen once, by Show me how: back on the timeline, neither the tip nor the steps return.
      await go("timeline");
      await expect.poll(opened.location).toBe(TIMELINE);
      await opened.settle();
      expect(tips()).toEqual([]);
      expect(sheet.elements()).toEqual([]);
      expect(localStorage.getItem(DISMISSED)).not.toBeNull();
      expect(pending()).toBeNull();
    },
  );

  test("the x keeps it away on a remount, until the key is cleared; Never is pending in the settings", async () => {
    device(IPHONE);
    const first = await open();
    await pressX();
    await expect.poll(() => localStorage.getItem(DISMISSED)).not.toBeNull();
    expect(pending()).toBeNull();
    await first.screen.unmount();
    const second = await open();
    expect(tips()).toEqual([]);
    await second.screen.unmount();
    localStorage.removeItem(DISMISSED);
    await open();
    await expect.element(tip()).toBeVisible();
    // Never is pending in the settings.
    await userEvent.click(button("never"));
    await expect.poll(pending).toEqual({ installTip: "never" });
    await expect.element(tip()).not.toBeInTheDocument();
    expect(localStorage.getItem(DISMISSED)).toBeNull();
  });

  test("an x pressed just before leaving for a setup page still counts", async () => {
    device(IPHONE);
    await open();
    const x = await found(() => tip().getByRole("button", { name: "Dismiss", exact: true }).element());
    const link = await found(() => document.querySelector<HTMLElement>('[data-go="setup"]'));
    (x as HTMLElement).click();
    link.click();
    await expect.element(tip()).not.toBeInTheDocument();
    await expect.poll(() => localStorage.getItem(DISMISSED)).not.toBeNull();
  });

  test("a page going without an x isn't a dismissal, but an x pressed just before the page goes still counts", async () => {
    device(IPHONE);
    await open();
    await expect.element(tip()).toBeVisible();
    window.dispatchEvent(new PageTransitionEvent("pagehide"));
    expect(localStorage.getItem(DISMISSED)).toBeNull();
    const x = await found(() => tip().getByRole("button", { name: "Dismiss", exact: true }).element());
    (x as HTMLElement).click();
    expect(localStorage.getItem(DISMISSED)).toBeNull();
    window.dispatchEvent(new PageTransitionEvent("pagehide"));
    expect(localStorage.getItem(DISMISSED)).not.toBeNull();
  });

  test("the x holds on this page when storage refuses it, until sign-out", async () => {
    device(IPHONE);
    const set = localStorage.setItem.bind(localStorage);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation((key, value) => {
      if (key === DISMISSED) throw new DOMException("full", "QuotaExceededError");
      set(key, value);
    });
    const first = await open();
    await pressX();
    await expect.element(tip()).not.toBeInTheDocument();
    await first.screen.unmount();
    const second = await open();
    expect(tips()).toEqual([]);
    await second.screen.unmount();
    forgetSettings();
    localStorage.setItem(CACHE, "{}");
    localStorage.setItem(KNOWN, "true");
    await open();
    await expect.element(tip()).toBeVisible();
  });
});

test.each([appUrls.setupApp(TEST_GROUP.id), appUrls.setupAppReady(TEST_GROUP.id)])(
  "opening %s, which offers the app in a store, counts as seen",
  async (url) => {
    device(IPHONE);
    const opened = await open(url);
    expect(tips()).toEqual([]);
    expect(localStorage.getItem(DISMISSED)).not.toBeNull();
    await go("timeline");
    await expect.poll(opened.location).toBe(TIMELINE);
    await opened.settle();
    expect(tips()).toEqual([]);
    await expect.element(page.getByRole("link", { name: "To setup" })).toBeVisible();
  },
);

test("a prompt refused on a page that offers the app brings no tip after it", async () => {
  device(ANDROID_CHROME);
  const { answer } = offerPrompt();
  const opened = await open(appUrls.setupApp(TEST_GROUP.id));
  // What an Install button calls (the page here is a stand-in).
  promptInstall();
  answer("dismissed");
  await expect.poll(currentInstallWay).toBe("chrome");
  await go("timeline");
  await expect.poll(opened.location).toBe(TIMELINE);
  await opened.settle();
  expect(tips()).toEqual([]);
});
