import { afterEach, describe, expect, test } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { APP_HEADER } from "~/lib/app-shell/appHeader";
import { appUrls } from "~/lib/app-shell/appUrls";
import { TIMELINE_END_TEXT } from "~/lib/core/paging";
import { renderWithDevice } from "../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../test/fixtures";
import { waitUntil } from "../../../../test/found";
import { PROBE } from "../../../../test/probe";
import { openTimeline, rows } from "../groups/timeline/timelineWorld";

// B-1138: the /app header stays at the top of the screen while the page
// scrolls, compact once it has scrolled and full again at the top, with its
// search and menus still there to open; the Timeline's sticky day headers sit
// just under it.

const header = () => document.querySelector<HTMLElement>("body header[data-app-header]")!;
const height = () => header().getBoundingClientRect().height;
const groupButton = () => page.getByRole("button", { name: /switch care group$/ });
const userButton = () => page.getByRole("button", { name: `Account menu for ${TEST_USER.name}` });
const searchLink = () => page.getByRole("link", { name: "Search this care group" });

/** Chrome DevTools, for reduced-motion emulation (Vitest types the session loosely). */
const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };

const openProbe = (width = 420) =>
  renderWithDevice({
    route: PROBE,
    url: `/app/groups/${TEST_GROUP.id}/timeline`,
    frame: true,
    width,
    fixtures: [fx.note({ text: "Slept well" })],
  });

/** Scroll the window to `y` (with page enough to get there), and wait for the header to finish easing. */
const scrollTo = async (y: number, to: number) => {
  window.scrollTo(0, y);
  await expect.poll(() => window.scrollY).toBe(y);
  await expect.poll(height).toBeCloseTo(to, 0);
};

/** The element on top at an element's centre: the element itself (or inside it) when nothing covers it. */
const onTop = (el: Element) => {
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!hit && el.contains(hit);
};

afterEach(() => {
  document.body.style.minHeight = "";
  window.scrollTo(0, 0);
});

describe("the header while scrolling", () => {
  for (const width of [420, 1280])
    test(`at ${width}: still at the top when scrolled, compact; full again at the top`, async () => {
      await openProbe(width);
      await expect.element(userButton()).toBeVisible();
      expect(height()).toBeCloseTo(APP_HEADER.full, 0);
      const main = document.querySelector("main");
      expect(main).not.toBeNull();
      const mainTop = main?.getBoundingClientRect().top;
      expect(mainTop, "the page starts under the full header").toBeGreaterThanOrEqual(APP_HEADER.full);
      const controls = [userButton(), searchLink(), groupButton()].map((c) => c.element());
      const sizes = controls.map((el) => el.getBoundingClientRect().height);
      document.body.style.minHeight = "4000px";

      await scrollTo(600, APP_HEADER.compact);
      expect(header().getBoundingClientRect().top).toBe(0);
      expect(header().dataset.compact).toBe("");
      controls.forEach((el, i) => {
        const box = el.getBoundingClientRect();
        expect(box.top).toBeGreaterThanOrEqual(0);
        expect(box.bottom).toBeLessThanOrEqual(APP_HEADER.compact);
        expect(box.height, "the same size target as at the top").toBe(sizes[i]);
      });
      // A few pixels from the top is still full; past them it's compact.
      await scrollTo(APP_HEADER.compactPast, APP_HEADER.full);
      await scrollTo(APP_HEADER.compactPast + 4, APP_HEADER.compact);

      await scrollTo(0, APP_HEADER.full);
      expect(header().dataset.compact).toBeUndefined();
      expect(main?.getBoundingClientRect().top, "the page didn't move").toBe(mainTop);
    });

  test("its height eases between the two, but not under reduced motion", async () => {
    await openProbe();
    await expect.element(userButton()).toBeVisible();
    const root = getComputedStyle(document.documentElement);
    expect(root.transitionProperty).toContain("--app-header-squeeze");
    expect(parseFloat(root.transitionDuration)).toBeGreaterThan(0);
    await devtools().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    try {
      expect(
        getComputedStyle(document.documentElement)
          .transitionDuration.split(",")
          .every((d) => parseFloat(d) === 0),
      ).toBe(true);
    } finally {
      await devtools().send("Emulation.setEmulatedMedia", { features: [] });
    }
  });

  test("scrolled down: search, the group menu and the account menu open", async () => {
    const device = await openProbe();
    await expect.element(groupButton()).toBeVisible();
    document.body.style.minHeight = "4000px";
    await scrollTo(800, APP_HEADER.compact);

    for (const button of [groupButton(), userButton()]) {
      expect(onTop(button.element()), "nothing covers it").toBe(true);
      await userEvent.click(button);
      const menu = page.getByRole("menu");
      await expect.element(menu).toBeVisible();
      expect(onTop(menu.element()), "the menu shows over the page").toBe(true);
      await userEvent.keyboard("{Escape}");
      await expect.element(menu).not.toBeInTheDocument();
      expect(window.scrollY, "opening it kept the scroll").toBe(800);
    }

    expect(onTop(searchLink().element())).toBe(true);
    await userEvent.click(searchLink());
    await expect.poll(device.location).toBe(appUrls.search(TEST_GROUP.id));
  });
});

describe("the Timeline's day headers", () => {
  test("a day header sticks just under the header, not under it", async () => {
    await openTimeline({ frame: true });
    await waitUntil(() => rows().length > 0, "the first rows");
    const days = [...document.querySelectorAll<HTMLElement>("main section[aria-labelledby^='day-']")];
    expect(days.length, "days enough to scroll").toBeGreaterThan(3);
    // Into the third day, past its top.
    const third = days[2]!;
    await scrollTo(third.getBoundingClientRect().top + window.scrollY + 40, APP_HEADER.compact);
    const bar = header().getBoundingClientRect();
    expect(bar.top).toBe(0);
    const stuck = third.querySelector<HTMLElement>("[data-day-header]")!;
    expect(third.getBoundingClientRect().top, "the day has scrolled past the header").toBeLessThan(
      bar.bottom,
    );
    expect(stuck.getBoundingClientRect().top).toBeCloseTo(bar.bottom, 0);
    const heading = stuck.querySelector("h3");
    expect(heading).not.toBeNull();
    expect(!!heading && onTop(heading), "the day's heading shows").toBe(true);

    // Back at the top, the first day's header is under the full header.
    await scrollTo(0, APP_HEADER.full);
    const first = days[0]!.querySelector<HTMLElement>("[data-day-header]")!;
    expect(first.getBoundingClientRect().top).toBeGreaterThanOrEqual(header().getBoundingClientRect().bottom);
  });

  test("a row's kind link tapped from the top, across the compact switch, filters", async () => {
    const device = await openTimeline({ frame: true });
    await waitUntil(() => rows().length > 3, "rows enough to scroll");
    await scrollTo(0, APP_HEADER.full);
    // The last row: the tap scrolls it into view, well past the compact switch.
    const link = rows().at(-1)?.querySelector<HTMLAnchorElement>('a[href*="kind="]');
    expect(link, "the row's kind filter").toBeTruthy();
    if (!link) return;
    const kind = new URL(link.href).searchParams.get("kind");
    expect(link.getBoundingClientRect().top, "below the screen at first").toBeGreaterThan(window.innerHeight);

    // Scrolled into view as a tap does, the link is on top while the header
    // eases and after it has settled.
    link.scrollIntoView({ block: "center" });
    expect(window.scrollY).toBeGreaterThan(APP_HEADER.compactPast);
    expect(onTop(link), "on top as the header starts to shrink").toBe(true);
    await expect.poll(height).toBeCloseTo(APP_HEADER.compact, 0);
    expect(onTop(link), "on top once the header is compact").toBe(true);

    // The scroll also loads the older page. The tap finds the link by its names
    // ("Show only vitals" in its day), as they were when it was asked for: that
    // page brings the day a second one, so it's all in before the tap.
    const older = () => document.querySelector("[data-older-entries] [role=status]");
    await waitUntil(() => older()?.textContent === TIMELINE_END_TEXT, "every older entry");

    // From the top again, a real tap (which scrolls it in itself) lands on it.
    await scrollTo(0, APP_HEADER.full);
    const targets: boolean[] = [];
    const record = (e: Event) => targets.push(e.target instanceof Node && link.contains(e.target));
    window.addEventListener("pointerdown", record, true);
    window.addEventListener("click", record, true);
    try {
      await userEvent.click(link);
      await expect.poll(device.location).toContain(`kind=${kind}`);
    } finally {
      window.removeEventListener("pointerdown", record, true);
      window.removeEventListener("click", record, true);
    }
    expect(targets.length, "the tap reached the page").toBeGreaterThan(0);
    expect(targets.every(Boolean), "every event of the tap hit the link").toBe(true);
  });
});
