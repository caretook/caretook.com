import { expect, test } from "vitest";

import { found } from "../../../../test/found";
import { layoutContentEs } from "../layout/content.es";
import { goTo, openMarketing, scrollsSideways } from "../marketingWorld";
import type { ShowcaseGroupContent } from "../sections/types";
import { content, featureSections } from "./content";
import { contentEs } from "./content.es";

// The features page on one device: the group links, what each group holds, and
// the old addresses. How a tour moves between its views is
// sections/productTour.browser.test.tsx's; what the copy says, content.test.ts's.

const groupOf = (section: string) =>
  content.groups.find((g) => g.sections.some((s) => s.id === section))?.id ?? "";
const barName = (group?: ShowcaseGroupContent) => group?.navLabel ?? group?.heading;
const top = (el: Element) => el.getBoundingClientRect().top;

test("at 1280: a link to each group, every id once and inside its group, headings in order, and all the text", async () => {
  const { screen } = await openMarketing("/features", { width: 1280 });
  const nav = screen.getByRole("navigation", { name: "On this page" });
  await expect.element(nav).toBeVisible();

  // Every section's text is there before any view is chosen.
  for (const { id, paragraphs } of featureSections) {
    const text = document.getElementById(groupOf(id))?.textContent;
    for (const p of paragraphs) expect(text, id).toContain(p);
  }

  const links = [...nav.element().querySelectorAll("a")];
  expect(links.map((a) => new URL(a.href).hash.slice(1))).toEqual(content.groups.map((g) => g.id));
  for (const [i, { id }] of content.groups.entries()) {
    const block = document.getElementById(id);
    expect(block?.tagName, `block #${id}`).toBe("SECTION");
    expect(block?.querySelectorAll("h2"), `one h2 in #${id}`).toHaveLength(1);
    expect(block?.querySelector("h2")?.textContent).toBe(content.groups[i]?.heading);
    expect(links[i]?.textContent, "the bar's short name, else the heading").toBe(barName(content.groups[i]));
    expect(block?.querySelectorAll("ul, ol"), `no list in #${id}`).toHaveLength(0);
  }

  // Each section's id, and each id merged into it, is a link target inside its group, with the group's offset.
  const offset = (el: Element | null) => (el ? getComputedStyle(el).scrollMarginTop : "none");
  for (const section of featureSections) {
    const block = document.getElementById(groupOf(section.id));
    expect(document.getElementById(`${section.id}-heading`)?.tagName, section.id).toBe("H3");
    for (const id of [section.id, ...(section.alsoAt ?? [])]) {
      const target = document.getElementById(id);
      expect(target?.closest("section"), `#${id} inside its group`).toBe(block);
      expect(offset(target), `#${id} offset`).toBe(offset(block));
    }
  }
  const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
  expect(new Set(ids).size, "each id once").toBe(ids.length);

  let above = 0;
  for (const heading of document.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
    const level = Number(heading.tagName.slice(1));
    expect(level, `"${heading.textContent}" after an h${above}`).toBeLessThanOrEqual(above + 1);
    above = level;
  }

  // The link of the group being read is marked, down the page and back up.
  const current = () =>
    links.filter((a) => a.getAttribute("aria-current") === "location").map((a) => a.textContent);
  expect(current()).toEqual([barName(content.groups[0])]);
  for (const group of [...content.groups].reverse()) {
    document.getElementById(group.id)?.scrollIntoView();
    await expect.poll(current).toEqual([barName(group)]);
  }
});

// An old link names a view partway along its group's tour.
// Landing below the group links at 1280 is layout/hashMotion.browser.test.tsx's.
test("at 420 an old link opens its view, below what sticks to the top", async () => {
  // Not opened on the hash: `ScrollRestoration` would put the second render where the first one was.
  const { screen } = await openMarketing("/features", { width: 420, scrolls: true });
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  const lands = async (id: string, view: string) => {
    const group = await found(() => document.getElementById(groupOf(view)));
    const panels = [...group.querySelectorAll<HTMLElement>("[data-view]")];
    await expect
      .poll(() => panels.filter((p) => p.ariaHidden === "false").map((p) => p.dataset.view), { message: id })
      .toEqual([view]);
    const sticky = await found(() =>
      [...document.querySelectorAll("header, main nav")].filter((el) => el.checkVisibility()).at(-1),
    );
    await expect
      .poll(() => Math.abs(top(group) - sticky.getBoundingClientRect().bottom), { message: id })
      .toBeLessThan(4);
  };
  await goTo("/features#quick-entry");
  await lands("quick-entry", "quick-entry");
  await goTo("/features#the-day");
  await lands("the-day", "timeline");
  await goTo("/features#calendars");
  await lands("calendars", "planner");
  await goTo("/features#medications");
  await lands("medications", "medications");
  expect(document.querySelector("main nav")?.checkVisibility(), "group links").toBe(false);
  expect(scrollsSideways(), "no horizontal scroll").toBe(false);
});

test("on /es/features: a link to each group, in order, each headed by its h2", async () => {
  const { screen } = await openMarketing("/es/features", { width: 1280 });
  const nav = screen.getByRole("navigation", { name: layoutContentEs.sections.onThisPage });
  await expect.element(nav).toBeVisible();
  const links = [...nav.element().querySelectorAll("a")];
  expect(links.map((a) => new URL(a.href).hash.slice(1))).toEqual(contentEs.groups.map((g) => g.id));
  for (const { id, heading } of contentEs.groups) {
    const heads = [...(document.getElementById(id)?.querySelectorAll("h2") ?? [])];
    expect(
      heads.map((h) => h.textContent),
      `#${id}`,
    ).toEqual([heading]);
  }
});
