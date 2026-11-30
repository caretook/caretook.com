import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cdp, userEvent } from "vitest/browser";

import { textContrast } from "../../../../test/contrast";
import { found, stopsMoving } from "../../../../test/found";
import { goBack, openMarketing } from "../marketingWorld";

// Join the waitlist: how the page gets to the form. The scroll is
// `ScrollRestoration`'s, so what's read is the document's `scroll-behavior` at
// each call to it, where the page ends up, and where focus is. The header's
// current page link is here too, for its contrast in both themes.

const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
const motion = (value: "reduce" | "no-preference") =>
  devtools().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value }],
  });

/** `scroll-behavior` at each scroll to an element, oldest first. */
let calls: string[] = [];
const behavior = () => getComputedStyle(document.documentElement).scrollBehavior;

beforeEach(async () => {
  calls = [];
  const real = Reflect.get(Element.prototype, "scrollIntoView") as (how?: unknown) => void;
  vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element, how) {
    calls.push(behavior());
    real.call(this, how);
  });
  await motion("no-preference");
});
afterEach(async () => {
  vi.restoreAllMocks();
  window.scrollTo(0, 0);
  await devtools().send("Emulation.setEmulatedMedia", { features: [] });
});

const band = () => document.getElementById("waitlist");
const link = (within: string) => found(() => document.querySelector(`${within} a[href="/#waitlist"]`));
const choose = async (within: string) => {
  const el = await link(within);
  calls = [];
  await userEvent.click(el);
};
/** The band is at rest just under the header, and nothing is left on the document. */
const atBand = async () => {
  const header = await found(() => document.querySelector("header"));
  const gap = () => (band()?.getBoundingClientRect().top ?? NaN) - header.getBoundingClientRect().bottom;
  await expect.poll(gap).toBeGreaterThanOrEqual(0);
  await expect.poll(gap).toBeLessThan(60);
  await stopsMoving(band);
  expect(gap()).toBeGreaterThanOrEqual(0);
  expect(gap()).toBeLessThan(60);
  expect(behavior()).toBe("auto");
};

describe.each([420, 1280])("Join the waitlist at %i", (width) => {
  test.each(["header", "main"])("on home, the %s's link scrolls smoothly to the form", async (place) => {
    await openMarketing("/", { width, scrolls: true });
    // Where the page is at each scroll event, to see it on the way.
    const seen: number[] = [];
    const note = () => seen.push(window.scrollY);
    window.addEventListener("scroll", note);
    await choose(place);
    await expect.poll(() => calls).toEqual(["smooth"]);
    await atBand();
    window.removeEventListener("scroll", note);
    expect(
      seen.filter((y) => y > 0 && y < window.scrollY - 1),
      "seen on the way",
    ).not.toEqual([]);
  });

  test("under reduced motion it is instant", async () => {
    await motion("reduce");
    await openMarketing("/", { width, scrolls: true });
    await choose("header");
    await expect.poll(() => calls).toEqual(["auto"]);
    await atBand();
  });

  test("from another page it arrives at the form with nothing animated, and Tab goes on into it", async () => {
    await openMarketing("/features", { width, scrolls: true });
    await choose("header");
    await found(band);
    await atBand();
    expect(calls).not.toContain("smooth");
    await expect.poll(() => document.activeElement).toBe(band());
  });
});

test("the next Tab lands in the form's band, without moving the page first", async () => {
  await openMarketing("/", { scrolls: true });
  await choose("header");
  await expect.poll(() => document.activeElement).toBe(band());
  await atBand();
  await userEvent.tab();
  expect(band()?.contains(document.activeElement)).toBe(true);
  expect(document.activeElement).not.toBe(band());
});

test("chosen twice in a row, it scrolls again", async () => {
  await openMarketing("/", { scrolls: true });
  await choose("header");
  await atBand();
  window.scrollTo(0, 0);
  await choose("header");
  await expect.poll(() => calls).toEqual(["smooth"]);
  await atBand();
});

test("Back returns to where the page was, with nothing animated", async () => {
  await openMarketing("/", { scrolls: true });
  window.scrollTo(0, 120);
  await choose("header");
  await atBand();
  const restores: string[] = [];
  const real = window.scrollTo.bind(window);
  vi.spyOn(window, "scrollTo").mockImplementation((...args: unknown[]) => {
    restores.push(behavior());
    Reflect.apply(real, window, args);
  });
  calls = [];
  await goBack();
  await expect.poll(() => window.scrollY).toBe(120);
  expect(new Set(restores)).toEqual(new Set(["auto"]));
  expect(calls).toEqual([]);
});

test("a jump link scrolls the same way", async () => {
  await openMarketing("/features", { scrolls: true });
  const jump = await found(() =>
    document.querySelector<HTMLElement>('nav[aria-labelledby="jump-heading"] a'),
  );
  calls = [];
  await userEvent.click(jump);
  await expect.poll(() => calls).toEqual(["smooth"]);
  await expect.poll(behavior).toBe("auto");
});

describe.each(["light", "dark"] as const)("the header's current page link in %s", (theme) => {
  test("is 4.5:1 or more in the bar", async () => {
    await openMarketing("/faq", { width: 1280, theme });
    const current = await found(() =>
      document.querySelector<HTMLElement>('header nav a[aria-current="page"]'),
    );
    await expect.element(current).toBeVisible();
    await expect.poll(() => textContrast(current)).toBeGreaterThanOrEqual(4.5);
  });

  test("is 4.5:1 or more in the menu panel", async () => {
    await motion("reduce");
    const { screen } = await openMarketing("/faq", { theme });
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    const current = await found(() =>
      document.querySelector<HTMLElement>('[data-marketing-menu] a[aria-current="page"]'),
    );
    await expect.element(current).toBeVisible();
    await expect.poll(() => textContrast(current)).toBeGreaterThanOrEqual(4.5);
  });
});
