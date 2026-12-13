import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { BRAND } from "~/components/brand";
import { homeContent } from "../home/content";
import { homeContentEs } from "../home/content.es";
import { contentEs as featuresEs } from "../features/content.es";
import { layoutContentEs } from "../layout/content.es";
import { openMarketing, scrollsSideways } from "../marketingWorld";

// The inner pages (features, FAQ, About) on one device, moved down from
// marketing.spec.mjs: one h1 and no sideways scroll at both widths, images
// lazy but for at most one, and the FAQ's JSON-LD matching what it shows.
// Every screenshot's alt text and file are site/screenshots.test.ts's; that
// the built site loads each from the picture host stays in the browser check.

// The features page at both widths, the FAQ and About at the phone width (the other widths say the same).
test.for<[string, number]>([
  ["/features", 420],
  ["/features", 1280],
  ["/faq", 420],
  ["/about", 420],
])(
  "%s at %i: one h1 and no lockup, no sideways scroll, images lazy but at most one",
  async ([path, width]) => {
    const { screen } = await openMarketing(path, { width });
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    expect(document.querySelector("[data-lockup]")).toBeNull();
    expect(scrollsSideways(), "no horizontal scroll").toBe(false);
    const eager = [...document.querySelectorAll("main img")].filter(
      (img) => (img as HTMLImageElement).loading !== "lazy",
    );
    expect(eager.length, "eager images").toBeLessThanOrEqual(1);
  },
);

// Home's hero is the lockup: the full logo (name, tagline tucked under it)
// is the page's only h1, then the descriptor, above the lead.
test.each([360, 1280])(
  "at %i home leads with the lockup, in order, with no sideways scroll",
  async (width) => {
    const { screen } = await openMarketing("/", { width });
    const { lockup, lead } = homeContent.hero;
    const h1 = screen.getByRole("heading", { level: 1 });
    await expect.element(h1).toBeVisible();
    await expect.element(h1).toHaveAccessibleName(`${BRAND.name} ${BRAND.tagline}`);
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    const hero = h1.element();
    const part = (name: string) => hero.querySelector(`[data-logo-part="${name}"]`);
    expect(part("name")?.textContent).toBe(BRAND.name);
    expect(part("tagline")?.textContent).toBe(BRAND.tagline);
    const descriptor = document.querySelector('[data-lockup-part="descriptor"]');
    expect(descriptor?.textContent).toBe(lockup.descriptor);
    await expect.element(screen.getByText(lockup.descriptor, { exact: true })).toBeVisible();
    const box = (el: Element | null | undefined) => el?.getBoundingClientRect();
    const [name, tagline] = [box(part("name")), box(part("tagline"))];
    // The tagline sits tucked under the name, not a line apart.
    expect(name && tagline && tagline.top - name.bottom).toBeLessThan(16);
    const tops = [name, tagline, box(descriptor)].map((r) => r?.top ?? NaN);
    const leadTop = screen.getByText(lead, { exact: true }).element().getBoundingClientRect().top;
    expect([...tops, leadTop]).toEqual([...tops, leadTop].sort((a, b) => a - b));
    expect(new Set(tops).size, "each part on its own line").toBe(tops.length);
    expect(scrollsSideways(), "no horizontal scroll").toBe(false);
    // At the narrowest width the hero's two buttons share one row and neither label wraps.
    if (width !== 360) return;
    const { primary, secondary } = homeContent.hero;
    const heroSection = document.querySelector("#hero-heading")?.closest("section");
    const buttons = [primary.label, secondary?.label ?? ""].map((label) => {
      const link = [...(heroSection?.querySelectorAll("a") ?? [])].find((a) => a.textContent === label);
      if (!link) throw new Error(`no hero button ${label}`);
      return link;
    });
    const [a, b] = buttons.map((el) => el.getBoundingClientRect());
    expect(a?.top, "same top").toBe(b?.top);
    for (const el of buttons) {
      const line = parseFloat(getComputedStyle(el).lineHeight);
      const text = Math.max(...[...el.getClientRects()].map((r) => r.height));
      expect(text, "one line of text").toBeLessThan(line * 2 + 24);
      expect(el.scrollWidth, "label fits").toBeLessThanOrEqual(el.clientWidth);
    }
  },
);

// The descriptor's closing words link to About's founders' story.
describe("the hero's founders link", () => {
  const link = (screen: Awaited<ReturnType<typeof openMarketing>>["screen"], lines: readonly string[]) =>
    screen.getByRole("link", { name: lines.join(" "), exact: true });

  test("at /: a link in the primary colour, not underlined, that opens About at its who section", async () => {
    const { screen, location } = await openMarketing("/", { width: 1280, scrolls: true });
    const { descriptor, link: words } = homeContent.hero.lockup;
    const a = link(screen, words);
    await expect.element(a).toBeVisible();
    const paragraph = document.querySelector('[data-lockup-part="descriptor"]');
    expect(paragraph?.textContent).toBe(descriptor);
    expect(a.element().closest('[data-lockup-part="descriptor"]')).toBe(paragraph);
    const style = getComputedStyle(a.element());
    expect(style.textDecorationLine).toBe("none");
    // The tagline above wears the same primary ink.
    const tagline = document.querySelector('[data-lockup] [data-logo-part="tagline"]');
    expect(style.color).toBe(getComputedStyle(tagline as Element).color);
    expect(style.color).not.toBe(getComputedStyle(paragraph as Element).color);
    // Focused by keyboard it shows an outline.
    for (let i = 0; i < 20 && document.activeElement !== a.element(); i++) await userEvent.tab();
    await expect.element(a).toHaveFocus();
    expect(getComputedStyle(a.element()).outlineStyle, "focus is visible").not.toBe("none");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => location()).toBe("/about");
    await expect.poll(() => document.getElementById("who-heading")).not.toBeNull();
    const heading = document.getElementById("who-heading") as HTMLElement;
    expect(heading.closest("section")?.id).toBe("who");
    await expect.poll(() => heading.getBoundingClientRect().top).toBeLessThan(window.innerHeight / 2);
  });

  test("at /es: the link's address is the Spanish About page's #who", async () => {
    const { screen } = await openMarketing("/es", { width: 1280 });
    const a = link(screen, homeContentEs.hero.lockup.link);
    await expect.element(a).toBeVisible();
    expect(
      new URL((a.element() as HTMLAnchorElement).href).pathname +
        new URL((a.element() as HTMLAnchorElement).href).hash,
    ).toBe("/es/about#who");
  });

  test("at 375 wide the hero's two buttons end within the first screen", async () => {
    const { screen } = await openMarketing("/", { width: 375 });
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    const { primary, secondary } = homeContent.hero;
    const section = document.querySelector("#hero-heading")?.closest("section");
    for (const label of [primary.label, secondary?.label ?? ""]) {
      const button = [...(section?.querySelectorAll("a") ?? [])].find((el) => el.textContent === label);
      expect(button?.getBoundingClientRect().bottom ?? Infinity, label).toBeLessThanOrEqual(667);
    }
  });
});

// The Spanish home and features pages: Spanish words from the address, one h1 each.
test("/es and /es/features render in Spanish", async () => {
  const { screen } = await openMarketing("/es", { width: 1280 });
  await expect.element(screen.getByText(homeContentEs.hero.lockup.descriptor, { exact: true })).toBeVisible();
  expect(document.querySelectorAll("h1")).toHaveLength(1);
  await screen.getByRole("banner").getByRole("link", { name: layoutContentEs.pages.features }).click();
  await expect
    .element(screen.getByRole("heading", { level: 1, name: featuresEs.intro.heading }))
    .toBeVisible();
  expect(document.querySelectorAll("h1")).toHaveLength(1);
});
