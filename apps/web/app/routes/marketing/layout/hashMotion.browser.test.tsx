import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cdp, userEvent } from "vitest/browser";

import { textContrast } from "@caretook/ui/test";
import { found, stopsMoving } from "../../../../test/found";
import { content as features } from "../features/content";
import { address, goBack, goTo, openMarketing } from "../marketingWorld";
import { foundersPath } from "../site/pages";

// In-page links: how the page gets to what they name. The scroll is
// `ScrollRestoration`'s, so what's read is the document's `scroll-behavior` at
// each call to it, where the page ends up, and where focus is. `#waitlist`
// opens a dialog instead, and the page stays where it was. The header's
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
  document.documentElement.style.removeProperty("scrollbar-gutter");
  await devtools().send("Emulation.setEmulatedMedia", { features: [] });
});

/** Home's link to the founders' story, on About. */
const STORY = foundersPath();
const story = () => document.getElementById(STORY.slice(STORY.indexOf("#") + 1));
/** How far the story's section is from where a link to it scrolls: the top, less its own offset. */
const offStory = () => {
  const el = story();
  return el
    ? Math.abs(el.getBoundingClientRect().top - parseFloat(getComputedStyle(el).scrollMarginTop))
    : NaN;
};
const storyLink = () => document.querySelector<HTMLElement>(`main a[href="${STORY}"]`);
/** The last of the Features page's group links, whose group is far down the page. */
const groupLink = () => [...document.querySelectorAll<HTMLElement>("main nav a")].at(-1);
const lastGroup = () => document.getElementById(features.groups.at(-1)?.id ?? "");

const choose = async (link: () => HTMLElement | null | undefined) => {
  const el = await found(link);
  calls = [];
  await userEvent.click(el);
};
/** The element is at rest near the lower edge of the links under the header, and nothing is left on the document. */
const at = async (target: () => Element | null) => {
  const links = await found(() => document.querySelector("main nav"));
  const el = await found(target);
  const gap = () => el.getBoundingClientRect().top - links.getBoundingClientRect().bottom;
  await expect.poll(gap).toBeGreaterThanOrEqual(-1);
  await expect.poll(gap).toBeLessThan(60);
  await stopsMoving(() => el);
  expect(gap()).toBeGreaterThanOrEqual(-1);
  expect(gap()).toBeLessThan(60);
  expect(behavior()).toBe("auto");
};
const dialog = () => document.getElementById("waitlist")?.closest("dialog");

// One width, the phone, stands for both: the scroll code is the same at every width.
const width = 420;
/** The Features page's group links are shown from 901 px. */
const wide = 1280;

describe("a link into the page", () => {
  test("under reduced motion a group link is instant; with motion again it scrolls smoothly to its group; a target that takes focus gets it", async () => {
    await motion("reduce");
    await openMarketing("/features", { width: wide, scrolls: true });
    await choose(groupLink);
    await expect.poll(() => calls).toEqual(["auto"]);
    await at(lastGroup);
    window.scrollTo(0, 0);
    await expect.poll(() => window.scrollY).toBe(0);
    await motion("no-preference");
    // Where the page is at each scroll event, to see it on the way.
    const seen: number[] = [];
    const note = () => seen.push(window.scrollY);
    window.addEventListener("scroll", note);
    await choose(groupLink);
    await expect.poll(() => calls).toEqual(["smooth"]);
    await at(lastGroup);
    window.removeEventListener("scroll", note);
    expect(
      seen.filter((y) => y > 0 && y < window.scrollY - 1),
      "seen on the way",
    ).not.toEqual([]);
    await goTo("/features#main");
    await expect.poll(() => document.activeElement?.id).toBe("main");
  });

  test("from another page it arrives with nothing animated, and Back returns to where the page was", async () => {
    await openMarketing("/", { width, scrolls: true });
    await found(storyLink);
    window.scrollTo(0, 120);
    await choose(storyLink);
    await found(story);
    await expect.poll(offStory).toBeLessThan(2);
    await stopsMoving(story);
    expect(offStory()).toBeLessThan(2);
    expect(behavior()).toBe("auto");
    expect(calls).not.toContain("smooth");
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
});

describe("the waitlist's address", () => {
  test("from another page opens over the top of home; at home it leaves the page where it was, opened and closed", async () => {
    // An open modal reserves the scrollbar's room. This browser hides its scrollbar, so the page would
    // narrow and its text wrap again, which no real one does: classic bars already take it, overlay ones never do.
    document.documentElement.style.scrollbarGutter = "auto";
    // From another page it opens over the top of home, not at the last page's scroll.
    await openMarketing("/features", { width, scrolls: true });
    window.scrollTo(0, 900);
    await goTo("/#waitlist");
    await expect.poll(() => dialog()?.open).toBe(true);
    expect(window.scrollY).toBe(0);
    await userEvent.keyboard("{Escape}");
    await expect.poll(address).toBe("/");
    window.scrollTo(0, 500);
    const moves: number[] = [];
    const note = () => moves.push(window.scrollY);
    await expect.poll(() => window.scrollY).toBe(500);
    await goTo("/#waitlist");
    await expect.poll(() => dialog()?.open).toBe(true);
    await stopsMoving(() => document.querySelector("main"));
    expect(window.scrollY).toBe(500);
    window.addEventListener("scroll", note);
    await userEvent.keyboard("{Escape}");
    await expect.poll(address).toBe("/");
    await stopsMoving(() => document.querySelector("main"));
    window.removeEventListener("scroll", note);
    expect(window.scrollY).toBe(500);
    expect(moves.filter((y) => y !== 500)).toEqual([]);
  });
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
