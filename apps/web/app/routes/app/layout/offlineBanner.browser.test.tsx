import { afterEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { toast } from "~/components/ui";
import { renderWithDevice } from "../../../../test/device";
import { found } from "../../../../test/found";
import { fx, TEST_GROUP } from "../../../../test/fixtures";
import { PROBE } from "../../../../test/probe";
import {
  DEV_UNREACHABLE_GRACE_MS,
  OFFLINE_GRACE_MS,
  OFFLINE_TEXT,
  offlineGraceMs,
  UNREACHABLE_GRACE_MS,
} from "./OfflineBanner";

// The offline banner (B-804) in the real /app frame around the probe: shown
// once PowerSync has been not connected for the grace period, gone at once
// when it connects, a kit Notice fixed at the bottom of the screen: it never
// moves the page (B-905), never covers the header or the page's title and
// header row (B-1566), and stays clear of the phone tab bar and its Jot circle
// and, from `sm`, of the corner Jot button. The grace is timed with fake
// timers, from a drop and from a cold load. A drop as long as PowerSync's
// retry cycle (it drops `connected` for its 5 s retry delay while the network
// is up, B-840) never shows it. With the browser still online (B-904: the
// sync service restarting, a closed stream, a token refresh, a reconnect
// slowed by a busy machine), only a drop past the longer unreachable grace
// shows it. While it shows, a page scrolled to its end shows its last control
// above it, and a toast sits above it, never over it (B-1575).

const url = `/app/groups/${TEST_GROUP.id}/timeline`;
const open = (options: Parameters<typeof renderWithDevice>[0] = {}) =>
  renderWithDevice({
    route: PROBE,
    url,
    frame: true,
    fixtures: [fx.note({ text: "Slept well" })],
    ...options,
  });

const live = () => document.querySelector<HTMLElement>("[data-offline-banner]");
const strip = () => live()?.querySelector<HTMLElement>("[data-offline-strip]") ?? null;

type Device = Awaited<ReturnType<typeof open>>;

/** The browser's `navigator.onLine`, and its `online`/`offline` event, as a real network change sets them. */
const browserOnline = (online: boolean) => {
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
};

/** The clock the grace runs on: its timers and `Date` (the drop's start). */
const fakeTimers = (options: { shouldAdvanceTime?: boolean } = {}) =>
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"], ...options });

/**
 * Online, then the connection drops with the grace on fake timers: a real
 * drop (the browser offline too) unless `browser: "online"`.
 */
const openThenDrop = async (
  options: Parameters<typeof renderWithDevice>[0] & { browser?: "online" | "offline" } = {},
) => {
  const { browser = "offline", ...rest } = options;
  const device = await open({ connected: true, ...rest });
  fakeTimers();
  if (browser === "offline") browserOnline(false);
  device.connect(false);
  await device.settle();
  return device;
};

/** Past the grace: the banner shows. */
const passGrace = async (device: Device) => {
  vi.advanceTimersByTime(OFFLINE_GRACE_MS);
  await device.settle();
  await expect.poll(strip).not.toBeNull();
  return strip();
};

afterEach(() => {
  vi.useRealTimers();
  // Back to the browser's own `navigator.onLine`.
  delete (navigator as { onLine?: boolean }).onLine;
});

describe("the offline banner", () => {
  test("offline: nothing within the grace, then the banner in a status region; back online it goes at once", async () => {
    const device = await openThenDrop();
    vi.advanceTimersByTime(OFFLINE_GRACE_MS - 100);
    await device.settle();
    expect(strip()).toBeNull();
    expect(live()?.getAttribute("role")).toBe("status");

    vi.advanceTimersByTime(100);
    await expect.poll(() => strip()?.textContent).toBe(OFFLINE_TEXT);
    await expect.element(page.getByRole("status").filter({ hasText: OFFLINE_TEXT })).toBeVisible();
    // Not dismissable: no button in it.
    expect(live()?.querySelector("button")).toBeNull();

    device.connect(true);
    await expect.poll(strip).toBeNull();
    // The live region stays, empty, so the next change is announced once.
    expect(live()?.textContent).toBe("");

    // A second drop waits out the grace again.
    device.connect(false);
    await device.settle();
    expect(strip()).toBeNull();
    await passGrace(device);
  });

  test("a reconnect within the grace never shows it, nor a drop as long as PowerSync's retry cycle (5.5 s, then a reconnect)", async () => {
    const device = await openThenDrop();
    vi.advanceTimersByTime(OFFLINE_GRACE_MS - 500);
    device.connect(true);
    vi.advanceTimersByTime(OFFLINE_GRACE_MS * 2);
    await device.settle();
    expect(strip()).toBeNull();

    device.connect(false);
    await device.settle();
    vi.advanceTimersByTime(7000);
    await device.settle();
    expect(strip()).toBeNull();
    device.connect(true);
    vi.advanceTimersByTime(OFFLINE_GRACE_MS * 2);
    await device.settle();
    expect(strip()).toBeNull();
  });

  test("the grace: 10 s with the browser offline, 30 s while it says online, 90 s on the dev server", () => {
    expect(offlineGraceMs(false, false)).toBe(OFFLINE_GRACE_MS);
    expect(offlineGraceMs(false, true)).toBe(OFFLINE_GRACE_MS);
    expect(offlineGraceMs(true, false)).toBe(UNREACHABLE_GRACE_MS);
    expect(offlineGraceMs(true, true)).toBe(DEV_UNREACHABLE_GRACE_MS);
    expect(UNREACHABLE_GRACE_MS).toBeGreaterThan(OFFLINE_GRACE_MS);
  });

  test("online, a sync-service drop (a restart, a closed stream, a token refresh) past the offline grace never shows it, but a drop that holds past the unreachable grace does", async () => {
    const device = await openThenDrop({ browser: "online" });
    // A token refresh: dropped for a moment, then back.
    device.connect(true);
    await device.settle();
    device.connect(false);
    await device.settle();
    // The service restarting, its retries slowed by a busy machine: past the offline grace and more.
    vi.advanceTimersByTime(offlineGraceMs(true) - 100);
    await device.settle();
    expect(strip()).toBeNull();
    device.connect(true);
    vi.advanceTimersByTime(offlineGraceMs(true) * 2);
    await device.settle();
    expect(strip()).toBeNull();

    // A drop that holds past the unreachable grace (the network gone unseen) still shows it.
    device.connect(false);
    await device.settle();
    vi.advanceTimersByTime(offlineGraceMs(true) - 100);
    await device.settle();
    expect(strip()).toBeNull();
    vi.advanceTimersByTime(100);
    await expect.poll(() => strip()?.textContent).toBe(OFFLINE_TEXT);
  });

  test("the browser going offline mid-drop: the banner at the offline grace from the drop, not from then", async () => {
    const device = await openThenDrop({ browser: "online" });
    vi.advanceTimersByTime(4000);
    browserOnline(false);
    await device.settle();
    vi.advanceTimersByTime(OFFLINE_GRACE_MS - 4000 - 100);
    await device.settle();
    expect(strip()).toBeNull();
    vi.advanceTimersByTime(100);
    await expect.poll(() => strip()?.textContent).toBe(OFFLINE_TEXT);
    // The browser back online: the strip stays until PowerSync connects.
    browserOnline(true);
    await device.settle();
    expect(strip()).not.toBeNull();
    device.connect(true);
    await expect.poll(strip).toBeNull();
  });

  test("a cold load offline: nothing at first, the banner once the grace has passed", async () => {
    // Real time still moves (the render needs it); the grace moves by hand.
    fakeTimers({ shouldAdvanceTime: true });
    browserOnline(false);
    const device = await open();
    expect(strip()).toBeNull();
    expect(live()).not.toBeNull();
    vi.advanceTimersByTime(OFFLINE_GRACE_MS);
    await device.settle();
    await found(strip);
  });

  test("online from the start: no banner", async () => {
    const device = await open({ connected: true });
    fakeTimers();
    vi.advanceTimersByTime(OFFLINE_GRACE_MS * 2);
    await device.settle();
    expect(strip()).toBeNull();
  });

  /** Whether two boxes share any area. */
  const overlap = (a: DOMRect, b: DOMRect) =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

  /**
   * Past the grace at `width`: the strip shown, on its layer, with the page
   * where it was, clear of the header and the page's title and header row.
   */
  const showClear = async (width: number) => {
    const device = await openThenDrop({ width });
    const heading = document.querySelector("main h1");
    const pageHeader = heading?.closest("header");
    expect(heading).not.toBeNull();
    expect(pageHeader).not.toBeNull();
    if (!heading || !pageHeader) return null;
    const before = [document.querySelector("main"), heading].map((el) => el?.getBoundingClientRect().top);
    const banner = await passGrace(device);
    const region = live();
    expect(banner).not.toBeNull();
    if (!banner || !region) return null;
    expect(document.documentElement.clientWidth).toBe(width);
    // Showing it doesn't shift the page.
    expect([document.querySelector("main"), heading].map((el) => el?.getBoundingClientRect().top)).toEqual(
      before,
    );
    const box = banner.getBoundingClientRect();
    expect(box.height).toBeGreaterThan(0);
    expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
    const header = document.querySelector("body header")?.getBoundingClientRect();
    expect(header).toBeDefined();
    if (!header) return null;
    expect(overlap(box, header), "over the app header").toBe(false);
    expect(overlap(box, heading.getBoundingClientRect()), "over the page title").toBe(false);
    expect(overlap(box, pageHeader.getBoundingClientRect()), "over the page's header row").toBe(false);
    // Fixed, on a layer under the header, tab bar and corner Jot (z-40) and sheets (z-50).
    expect(getComputedStyle(region).position).toBe("fixed");
    expect(Number(getComputedStyle(region).zIndex)).toBeLessThan(40);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
    return box;
  };

  test("at 420: a kit Notice at the bottom, clear of the header, the page's title row and the tab bar with its Jot circle, and the page doesn't move", async () => {
    const box = await showClear(420);
    const banner = strip();
    if (!box || !banner) return;
    // The kit's notice: a soft warning alert, with no live region of its own inside the banner's.
    expect(banner.classList.contains("alert")).toBe(true);
    expect(banner.classList.contains("alert-warning")).toBe(true);
    expect(banner.hasAttribute("role")).toBe(false);
    expect(live()?.getAttribute("role")).toBe("status");
    const bar = document.querySelector<HTMLElement>("nav[data-tab-bar]")?.getBoundingClientRect();
    const circle = document.querySelector<HTMLElement>("[data-tab-bar-jot]")?.getBoundingClientRect();
    expect(bar).toBeDefined();
    expect(circle).toBeDefined();
    if (!bar || !circle) return;
    expect(box.bottom, "above the tab bar's Jot circle").toBeLessThanOrEqual(circle.top);
    expect(overlap(box, bar), "over the tab bar").toBe(false);
  });

  test("at 800: clear of the header, the page's title row and the corner Jot button", async () => {
    const box = await showClear(800);
    if (!box) return;
    const jot = document.querySelector<HTMLElement>("[data-jot-corner]")?.getBoundingClientRect();
    expect(jot).toBeDefined();
    if (!jot) return;
    expect(jot.height, "the corner Jot button shows").toBeGreaterThan(0);
    expect(overlap(box, jot), "over the corner Jot button").toBe(false);
  });

  /** A screen in the frame whose last control comes after a long page. */
  const TALL: Parameters<typeof renderWithDevice>[0]["route"] = {
    path: "/app/groups/:groupId/*",
    id: "tall",
    module: {
      default: () => (
        <main>
          <h1>Tall</h1>
          <div style={{ height: 1500 }} />
          <button type="button" className="block h-12">
            Delete care group
          </button>
        </main>
      ),
    },
  };
  const last = () =>
    page.getByRole("button", { name: "Delete care group" }).element().getBoundingClientRect();
  const scrollToEnd = () => window.scrollTo(0, document.documentElement.scrollHeight);

  test.each([420, 800])(
    "at %i: scrolled to the end, the page's last control sits wholly above the strip, and showing it moves nothing",
    async (width) => {
      const device = await openThenDrop({ route: TALL, width });
      scrollToEnd();
      const before = [window.scrollY, last().top];
      const banner = await passGrace(device);
      if (!banner) return;
      expect([window.scrollY, last().top], "showing it moves the page").toEqual(before);
      await expect
        .poll(() => {
          scrollToEnd();
          return banner.getBoundingClientRect().top - last().bottom;
        })
        .toBeGreaterThanOrEqual(0);
    },
  );

  test.each([420, 800])(
    "at %i: a toast sits clear of the strip, and the page's end clears both",
    async (width) => {
      const device = await openThenDrop({ route: TALL, width });
      const banner = await passGrace(device);
      if (!banner) return;
      toast({ message: "Note deleted", timeout: null });
      const box = () => document.querySelector("[data-toast]")?.getBoundingClientRect();
      await expect.poll(() => box()?.height ?? 0).toBeGreaterThan(0);
      await expect.poll(() => box() && overlap(box() as DOMRect, banner.getBoundingClientRect())).toBe(false);
      await expect
        .poll(() => {
          scrollToEnd();
          const top = Math.min(banner.getBoundingClientRect().top, box()?.top ?? 0);
          return top - last().bottom;
        })
        .toBeGreaterThanOrEqual(0);
    },
  );

  test("easy mode keeps it", async () => {
    const device = await openThenDrop({ role: "easy_helper" });
    const banner = await passGrace(device);
    expect(banner?.textContent).toBe(OFFLINE_TEXT);
  });
});
