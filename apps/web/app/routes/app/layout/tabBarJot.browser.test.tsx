import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { JOT } from "~/components/quick-entry/quickEntryCopy";
import { renderWithDevice } from "../../../../test/device";
import { fx, TEST_GROUP } from "../../../../test/fixtures";
import { PROBE } from "../../../../test/probe";

// The Jot circle in the phone tab bar: between the two halves of the
// sections, raised above the bar, the phone's way to open the Jot sheet (the
// header's Jot button shows only from `sm`). Each half has its own pill.

const G = `/app/groups/${TEST_GROUP.id}`;

const open = (options: Parameters<typeof renderWithDevice>[0] = {}) =>
  renderWithDevice({
    route: PROBE,
    url: `${G}/timeline`,
    frame: true,
    width: 420,
    fixtures: [fx.note({ text: "Slept well" })],
    ...options,
  });

const bar = () => document.querySelector<HTMLElement>("nav[data-tab-bar]");
const circle = () => page.getByRole("button", { name: JOT, exact: true });
const headerJot = () => document.querySelector("body header [data-region='search'] button");
const shown = (el: Element | null) =>
  !!el && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().height > 0;
/** The bar's links and its button, in DOM order, by name. */
const barOrder = () =>
  [...(bar()?.querySelectorAll("a, button") ?? [])].map((el) => el.getAttribute("aria-label"));

describe("the Jot circle", () => {
  test("at 420: between Timeline and Providers and Medications and Planner, raised and whole, a 68px button named Jot that opens the Jot sheet", async () => {
    await open();
    await expect.element(circle()).toBeVisible();
    expect(barOrder()).toEqual(["Timeline", "Providers", JOT, "Medications", "Planner"]);
    const button = circle().element();
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.getAttribute("title")).toBe(JOT);
    const c = button.getBoundingClientRect();
    const b = bar()!.getBoundingClientRect();
    expect(c.width).toBeCloseTo(68, 0);
    expect(c.height).toBeCloseTo(68, 0);
    // Raised above the bar's top edge, and not clipped there: its top is its own.
    expect(c.top).toBeLessThan(b.top - 8);
    expect(button.contains(document.elementFromPoint(c.left + c.width / 2, c.top + 6))).toBe(true);
    // Centred between the halves.
    expect(Math.abs(c.left + c.width / 2 - (b.left + b.width / 2))).toBeLessThan(2);

    await userEvent.click(circle());
    await expect.element(page.getByRole("dialog", { name: JOT })).toBeVisible();
  });

  test("at 420 the header has no Jot button; at 640 it does, and the tab bar is gone", async () => {
    const device = await open();
    await expect.element(circle()).toBeVisible();
    expect(shown(headerJot()), "the header's Jot button at 420").toBe(false);
    await device.screen.unmount();

    await open({ width: 640 });
    await expect.element(circle()).toBeVisible();
    expect(shown(headerJot()), "the header's Jot button at 640").toBe(true);
    expect(headerJot()?.getAttribute("aria-label")).toBe(JOT);
    expect(shown(bar()), "the tab bar at 640").toBe(false);
  });

  test.each([
    ["/timeline", "Timeline"],
    ["/providers", "Providers"],
    ["/medications/schedule", "Medications"],
    ["/planner", "Planner"],
  ])("at %s the shown pill is in %s's half, over it; the other half's is faded", async (path, section) => {
    await open({ url: `${G}${path}` });
    await expect.element(circle()).toBeVisible();
    const link = bar()!.querySelector<HTMLElement>(`a[aria-label="${section}"]`)!;
    expect(link.getAttribute("aria-current")).toBe("page");
    const pills = [...bar()!.querySelectorAll<HTMLElement>("[data-tab-bar-indicator]")];
    expect(pills.length).toBe(2);
    const current = pills.filter((p) => p.hasAttribute("data-current"));
    expect(current.length).toBe(1);
    const pill = current[0]!;
    expect(pill.closest("[data-tab-bar-half]")).toBe(link.closest("[data-tab-bar-half]"));
    await expect
      .poll(() => pill.getBoundingClientRect().left - link.getBoundingClientRect().left)
      .toBeCloseTo(0, 0);
    await expect.poll(() => getComputedStyle(pill).opacity).toBe("1");
    const other = pills.find((p) => p !== pill)!;
    await expect.poll(() => getComputedStyle(other).opacity).toBe("0");
  });

  test("a reader sees the circle", async () => {
    await open({ role: "viewer" });
    await expect.element(page.getByText(/· reader/)).toBeVisible();
    await expect.element(circle()).toBeVisible();
  });

  test("easy mode has no tab bar, so no circle", async () => {
    await open({ role: "easy_viewer" });
    await expect.element(page.getByRole("link", { name: "Search this care group" })).toBeVisible();
    expect(bar()).toBeNull();
    expect(circle().query()).toBeNull();
  });
});
