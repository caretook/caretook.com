import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { BRAND } from "~/components/brand";
import { textContrast } from "@caretook/ui/test";
import { found } from "../../../../test/found";
import { STORY_OPENING } from "../about/story";
import { openMarketing, scrollsSideways } from "../marketingWorld";
import { MARKETING_LINKS } from "../site/pages";
import { homeContent } from "./content";
import { homeContentEs } from "./content.es";

type Screen = Awaited<ReturnType<typeof openMarketing>>["screen"];

const box = (el: Element | null | undefined) => el?.getBoundingClientRect();
const hrefOf = (a: Element | null | undefined) => {
  const url = new URL((a as HTMLAnchorElement).href);
  return url.pathname + url.hash;
};
const heroSection = () => document.querySelector("#hero-heading")?.closest("section");

test.each(["light", "dark"] as const)(
  "the Spanish hero clears the landscape and reads at 4.5:1 in %s",
  async (theme) => {
    const { screen } = await openMarketing("/es", { width: 360, theme });
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    const hero = await found(heroSection);
    expect(getComputedStyle(hero).backgroundImage).toBe("none");
    const horizon = await found(() => hero.querySelector(":scope > [aria-hidden=true]"));
    expect(horizon.getBoundingClientRect().height).toBeGreaterThan(0);
    for (const el of hero.querySelectorAll("p, a, [data-logo-part]")) {
      expect(textContrast(el), el.textContent).toBeGreaterThanOrEqual(4.5);
      expect(el.getBoundingClientRect().bottom).toBeLessThanOrEqual(horizon.getBoundingClientRect().top);
    }
  },
);

// Between 901 and 1023 px the promise and price sections keep the page's side gutters, so they start at the hero's left edge.
test("at 960 the promise and price sections start at the hero's left edge", async () => {
  const { screen } = await openMarketing("/", { width: 960 });
  const hero = box(screen.getByRole("heading", { level: 1 }).element())?.left;
  for (const id of [homeContent.promise.id, homeContent.price.id]) {
    // The promise's first column holds the story; the price's holds its heading.
    const first = document.getElementById(id)?.querySelector("blockquote, h2");
    expect(box(first)?.left, `#${id} at the hero's left edge`).toBe(hero);
  }
});

// Home's hero is the lockup: the full logo (name, tagline tucked under it) is the page's only h1,
// then the descriptor, above the lead. Left aligned: two columns from 980 px, one below.
test.each([360, 1280])(
  "at %i the hero leads with the lockup, in order, left aligned, with no sideways scroll",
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
    const [name, tagline] = [box(part("name")), box(part("tagline"))];
    // The tagline sits tucked under the name, not a line apart.
    expect(name && tagline && tagline.top - name.bottom).toBeLessThan(16);
    const leadBox = box(screen.getByText(lead, { exact: true }).element());
    const tops = [name, tagline, box(descriptor)].map((r) => r?.top ?? NaN);
    expect(tops, "name, tagline, descriptor, top to bottom").toEqual([...tops].sort((a, b) => a - b));
    expect(new Set(tops).size, "each part on its own line").toBe(tops.length);
    expect(scrollsSideways(), "no horizontal scroll").toBe(false);

    // Left aligned, and nothing in the hero but words, buttons and the decorative landscape.
    const section = heroSection();
    expect(getComputedStyle(descriptor as Element).textAlign).toMatch(/^(start|left)$/);
    expect(box(descriptor)?.left).toBe(box(hero)?.left);
    expect(section?.querySelectorAll("form, ul, ol, img, picture, [role=img]")).toHaveLength(0);
    expect(section?.querySelector("svg[aria-hidden=true]")).not.toBeNull();
    const two = width === 1280;
    if (two) {
      expect(leadBox?.left ?? 0, "lead in a second column").toBeGreaterThan(
        box(descriptor)?.right ?? Infinity,
      );
      // The sections below whose words lead start at the hero's left edge.
      for (const id of [homeContent.jot.id, homeContent.price.id]) {
        const heading = document.getElementById(id)?.querySelector("h2");
        expect(box(heading)?.left, `#${id} at the hero's left edge`).toBe(box(hero)?.left);
      }
    } else {
      expect(leadBox?.left, "lead under the lockup").toBe(box(hero)?.left);
      expect(leadBox?.top ?? 0).toBeGreaterThan(box(descriptor)?.bottom ?? Infinity);
      // At the narrowest width the hero's two buttons share one row and neither label wraps.
      const { primary, secondary } = homeContent.hero;
      const buttons = [primary.label, secondary.label].map((label) => {
        const link = [...(section?.querySelectorAll("a") ?? [])].find((a) => a.textContent === label);
        if (!link) throw new Error(`no hero button ${label}`);
        return link;
      });
      // A hovered button lifts 2 px, and the pointer stays where an earlier test left it, maybe on one:
      // rest it on the title and let a lifted button come back down.
      await userEvent.hover(h1);
      await expect
        .poll(() => buttons.some((el) => el.matches(":hover") || el.getAnimations().length > 0))
        .toBe(false);
      const [a, b] = buttons.map(box);
      expect(a?.top, "same top").toBe(b?.top);
      for (const el of buttons) {
        const words = document.createRange();
        words.selectNodeContents(el);
        expect(new Set([...words.getClientRects()].map((r) => r.top)).size, "one line of text").toBe(1);
        expect(el.scrollWidth, "label fits").toBeLessThanOrEqual(el.clientWidth);
      }
      // The price line closes the lead, above them.
      const note = box(section?.querySelector("p[data-note]"));
      expect(note?.top ?? 0, "the price line under the lead").toBeGreaterThanOrEqual(
        leadBox?.bottom ?? Infinity,
      );
      expect(note?.bottom ?? Infinity, "and above the buttons").toBeLessThanOrEqual(a?.top ?? 0);
      // The access code is a text link on its own line under them.
      const code = [...(section?.querySelectorAll("a") ?? [])].find(
        (el) => el.textContent === homeContent.hero.tertiary.label,
      );
      expect(box(code)?.top ?? 0, "under the buttons").toBeGreaterThanOrEqual(a?.bottom ?? Infinity);
      expect(code?.classList.contains("btn"), "not a button").toBe(false);
    }
  },
);

// The descriptor's closing words link to About's founders' story.
describe("the hero's founders link", () => {
  const link = (screen: Screen, lines: readonly string[]) =>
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

  test("at 375 wide the hero's two buttons end within the first screen", async () => {
    const { screen } = await openMarketing("/", { width: 375 });
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    const { primary, secondary } = homeContent.hero;
    for (const label of [primary.label, secondary?.label ?? ""]) {
      const button = [...(heroSection()?.querySelectorAll("a") ?? [])].find((el) => el.textContent === label);
      expect(button?.getBoundingClientRect().bottom ?? Infinity, label).toBeLessThanOrEqual(667);
    }
  });
});

test("on a phone the old section links land at the tour, and the story and the promise sit on different grounds", async () => {
  const { screen } = await openMarketing("/", { width: 420 });
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  // The hero is still one column: the lead starts under the descriptor, at its left edge.
  const descriptor = box(document.querySelector('[data-lockup-part="descriptor"]'));
  const lead = box(screen.getByText(homeContent.hero.lead, { exact: true }).element());
  expect(lead?.left).toBe(descriptor?.left);
  expect(lead?.top ?? 0).toBeGreaterThan(descriptor?.bottom ?? Infinity);

  const tour = document.getElementById(homeContent.tour.id);
  for (const id of ["what-it-helps-with", "how-it-works"]) {
    const target = document.getElementById(id);
    expect(target?.textContent, `#${id} is empty`).toBe("");
    expect(
      Math.abs((box(target)?.top ?? NaN) - (box(tour)?.top ?? 0)),
      `#${id} at the tour's top`,
    ).toBeLessThan(2);
  }
  // The sections that went are gone.
  expect(
    document.querySelectorAll("main ol, #what-it-helps-with-heading, #how-it-works-heading"),
  ).toHaveLength(0);

  const section = document.getElementById(homeContent.promise.id);
  const [story, promise] = [section?.querySelector("aside"), section?.querySelector("h2")?.parentElement];
  const ground = (el: Element | null | undefined) => getComputedStyle(el as Element).backgroundColor;
  expect(ground(promise), "the promise has a ground of its own").not.toBe("rgba(0, 0, 0, 0)");
  expect(ground(promise)).not.toBe(ground(section));
  expect(ground(story)).toBe("rgba(0, 0, 0, 0)");
  expect(section?.textContent).toContain(homeContent.promise.body);
  // The story links to About's who section, the promise to the privacy policy, and the price has the waitlist and demo buttons.
  expect(hrefOf(story?.querySelector("a"))).toBe("/about#who");
  expect(hrefOf(promise?.querySelector("a"))).toBe("/privacy");
  expect(story?.textContent).toContain(STORY_OPENING.en);
  const price = document.getElementById(homeContent.price.id);
  expect(price?.querySelector("h2")?.textContent).toBe(homeContent.price.heading);
  expect([...(price?.querySelectorAll("a") ?? [])].map((a) => a.getAttribute("href"))).toEqual([
    MARKETING_LINKS.waitlist,
    MARKETING_LINKS.demo,
  ]);
  expect(scrollsSideways(), "no horizontal scroll").toBe(false);
});

// Five switches, and Spanish's names are long: none is cut off, scrolled away or run into the next.
test.each([
  ["/", homeContent],
  ["/es", homeContentEs],
] as const)(
  "at %s the tour's switches all fit on one row, on phones and beside the pictures",
  async (url, words) => {
    await openMarketing(url, { width: 320 });
    const row = await found(() => document.querySelector(`#${words.tour.id} [aria-pressed]`)?.parentElement);
    expect([...row.children].map((el) => el.textContent)).toEqual(words.tour.views.map((v) => v.label));
    for (const width of [320, 390, 901, 1280]) {
      await page.viewport(width, 900);
      expect(row.scrollWidth, `no scroll at ${width}`).toBeLessThanOrEqual(row.clientWidth);
      const boxes = [...row.children].map((el) => el.getBoundingClientRect());
      for (const [i, next] of boxes.slice(1).entries()) {
        expect(next.left - (boxes[i]?.right ?? Infinity), `gap ${i} at ${width}`).toBeGreaterThanOrEqual(4);
      }
    }
  },
);

// The price band is short enough that one word left alone on its last line shows.
test.each([
  ["/", homeContent],
  ["/es", homeContentEs],
] as const)("at %s the price band leaves no word alone on a last line on phones", async (url, words) => {
  await openMarketing(url, { width: 320 });
  const band = await found(() => document.getElementById(words.price.id));
  for (const width of [320, 375, 402]) {
    await page.viewport(width, 900);
    for (const el of [band.querySelector("h2"), band.querySelector("p")]) {
      const text = el?.firstChild as Text;
      const tops = [...text.data.matchAll(/\S+/g)].map((word) => {
        const range = document.createRange();
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        return range.getBoundingClientRect().top;
      });
      const last = tops.filter((top) => top === tops.at(-1));
      expect(last.length, `the last line of "${text.data}" at ${width}`).toBeGreaterThan(1);
    }
  }
});

// Spanish at the narrowest width: its long buttons wrap instead of pushing the page sideways.
test("/es at 360: no sideways scroll, and the hero's and the story's links go to the Spanish About page", async () => {
  const { screen } = await openMarketing("/es", { width: 360 });
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  expect(scrollsSideways(), "no horizontal scroll").toBe(false);
  const code = [...(heroSection()?.querySelectorAll("a") ?? [])].find(
    (a) => a.textContent === homeContentEs.hero.tertiary.label,
  );
  expect(code && box(code)?.right, "the link stays on the screen").toBeLessThanOrEqual(360);
  const founders = screen.getByRole("link", { name: homeContentEs.hero.lockup.link.join(" "), exact: true });
  await expect.element(founders).toBeVisible();
  expect(hrefOf(founders.element())).toBe("/es/about#who");
  const section = document.getElementById(homeContentEs.promise.id);
  expect(hrefOf(section?.querySelector("aside a"))).toBe("/es/about#who");
  expect(hrefOf(section?.querySelector("h2 ~ a"))).toBe("/es/privacy");
  expect(section?.textContent).toContain(homeContentEs.promise.body);
});

// From 901 px the page zigzags: the film right of its words, the tour's pictures left of theirs. Below, words come first in both.
test.each([390, 901, 1280])(
  "at %i the film and the tour's pictures stand on their own sides",
  async (width) => {
    await openMarketing("/", { width });
    const { jot, tour } = homeContent;
    const words = await found(() => document.getElementById(`${jot.id}-heading`)?.parentElement);
    const film = await found(() => words.parentElement?.querySelector("video, img"));
    const heading = await found(() => document.getElementById(`${tour.id}-heading`));
    const pictures = await found(() => document.querySelector(`#${tour.id} [data-pictures]`));
    const [text, picture, title, track] = [words, film, heading, pictures].map((el) =>
      el.getBoundingClientRect(),
    );
    if (!text || !picture || !title || !track) throw new Error("no boxes");
    // The film comes after its words to a keyboard and a screen reader too.
    expect(words.compareDocumentPosition(film) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    if (width < 901) {
      expect(picture.top).toBeGreaterThanOrEqual(text.bottom);
      expect(track.top).toBeGreaterThanOrEqual(title.bottom);
    } else {
      expect(picture.left).toBeGreaterThanOrEqual(text.right);
      expect(track.right).toBeLessThanOrEqual(title.left);
    }
    expect(scrollsSideways()).toBe(false);
  },
);

// At computer width: on a phone the hero's two buttons are drawn smaller, to share a row.
test.each(["light", "dark"] as const)("Watch the video looks the same as Try a demo in %s", async (theme) => {
  const { screen } = await openMarketing("/", { width: 1280, theme });
  const { hero, jot } = homeContent;
  const film = screen.getByRole("button", { name: jot.film.play });
  await expect.element(film).toBeVisible();
  const look = (el: Element) => {
    const {
      backgroundColor,
      borderColor,
      borderWidth,
      borderRadius,
      boxShadow,
      color,
      fontSize,
      fontWeight,
    } = getComputedStyle(el);
    const { height } = el.getBoundingClientRect();
    return {
      backgroundColor,
      borderColor,
      borderWidth,
      borderRadius,
      boxShadow,
      color,
      fontSize,
      fontWeight,
      height,
    };
  };
  const demo = await found(() =>
    [...(heroSection()?.querySelectorAll("a") ?? [])].find((a) => a.textContent === hero.secondary?.label),
  );
  // The pointer stays where an earlier test left it, maybe on one of the two: a hovered button is filled.
  await userEvent.hover(screen.getByRole("heading", { level: 1 }));
  await expect.poll(() => look(film.element())).toEqual(look(demo));
});
