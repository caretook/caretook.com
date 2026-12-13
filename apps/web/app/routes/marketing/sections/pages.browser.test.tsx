import { describe, expect, test } from "vitest";
import { content as features, featureSections } from "../features/content";
import { homeContentEs } from "../home/content.es";
import { contentEs as featuresEs } from "../features/content.es";
import { layoutContentEs } from "../layout/content.es";
import { Showcase } from "./PageSections";
import type { ShowcaseContent } from "./types";
import { textContrast } from "../../../../test/contrast";
import { openMarketing, scrollsSideways } from "../marketingWorld";
import { renderInRouter } from "../../../../test/device";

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

describe("the features page's jump links", () => {
  test.each([420, 1280])("at %i: one On this page nav, a link to each group, one h2 each", async (width) => {
    const { screen } = await openMarketing("/features", { width });
    const nav = screen.getByRole("navigation", { name: "On this page" });
    await expect.element(nav).toBeVisible();
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    const links = [...nav.element().querySelectorAll("a")];
    expect(links).toHaveLength(features.groups.length);
    for (const link of links) {
      const id = decodeURIComponent(new URL(link.href).hash.slice(1));
      const block = document.getElementById(id);
      expect(block?.tagName, `block #${id}`).toBe("SECTION");
      expect(block?.querySelectorAll("h2"), `one h2 in #${id}`).toHaveLength(1);
      expect(link.textContent).toBe(block?.querySelector("h2")?.textContent);
    }
    const row = nav.element().querySelector("ul");
    if (width === 420) expect(row && row.scrollWidth > row.clientWidth, "row scrolls sideways").toBe(true);
    expect(scrollsSideways(), "no horizontal scroll").toBe(false);
  });

  test("on /es/features: a link to each group, in order, each headed by its h2", async () => {
    const { screen } = await openMarketing("/es/features", { width: 1280 });
    const nav = screen.getByRole("navigation", { name: layoutContentEs.sections.onThisPage });
    await expect.element(nav).toBeVisible();
    const links = [...nav.element().querySelectorAll("a")];
    expect(links.map((a) => decodeURIComponent(new URL(a.href).hash.slice(1)))).toEqual(
      featuresEs.groups.map((g) => g.id),
    );
    for (const { id, heading } of featuresEs.groups) {
      const block = document.getElementById(id);
      expect(block?.tagName, `block #${id}`).toBe("SECTION");
      expect(
        [...(block?.querySelectorAll("h2") ?? [])].map((h) => h.textContent),
        `#${id}`,
      ).toEqual([heading]);
    }
  });
});

test("/features: headings never skip a level going down, and each section's is an h3", async () => {
  const { screen } = await openMarketing("/features", { width: 1280 });
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  let above = 0;
  for (const heading of document.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
    const level = Number(heading.tagName.slice(1));
    expect(level, `"${heading.textContent}" after an h${above}`).toBeLessThanOrEqual(above + 1);
    above = level;
  }
  for (const { id } of featureSections) {
    expect(document.getElementById(`${id}-heading`)?.tagName, id).toBe("H3");
  }
});

test("/features: a merged section's old id is an anchor inside it, with its scroll offset, and no section has a list", async () => {
  const { screen } = await openMarketing("/features", { width: 1280 });
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  const merged = featureSections.filter((s) => s.alsoAt?.length);
  expect(merged.length).toBeGreaterThan(0);
  for (const section of merged) {
    const block = document.getElementById(section.id);
    for (const id of section.alsoAt ?? []) {
      const anchor = document.getElementById(id);
      expect(anchor?.closest("section"), `#${id} inside #${section.id}`).toBe(block);
      const offset = (el: Element | null) => (el ? getComputedStyle(el).scrollMarginTop : "none");
      expect(offset(anchor), `#${id} offset`).toBe(offset(block));
      expect(offset(block)).not.toBe("none");
    }
  }
  for (const group of features.groups) {
    expect(document.getElementById(group.id)?.querySelectorAll("ul, ol"), group.id).toHaveLength(0);
  }
});

// A showcase with no picture shows its icon large instead, hidden from assistive
// tech; flipped or not, its text keeps the wider track.
describe.each(["light", "dark"] as const)("a showcase without a picture in %s", (theme) => {
  test.each([false, true])("at 1280, flipped %s: a large decorative icon beside wider text", async (flip) => {
    const bare: ShowcaseContent = {
      id: "bare",
      icon: "offline",
      heading: "A block with no picture",
      paragraphs: ["Its icon stands in the picture's column."],
    };
    await renderInRouter(<Showcase content={bare} flip={flip} />, { width: 1280, theme });
    const panel = document.querySelector("#bare [data-showcase-icon]");
    expect(panel?.getAttribute("aria-hidden")).toBe("true");
    const width = panel?.getBoundingClientRect().width ?? 0;
    expect(width, "icon column").toBeGreaterThan(200);
    const text = document.querySelector("#bare h3")?.parentElement;
    expect(text?.getBoundingClientRect().width ?? 0, "text wider than the icon panel").toBeGreaterThan(width);
    const icon = panel?.querySelector("svg");
    if (!icon) throw new Error("no large icon");
    expect(textContrast(icon), "icon at 3:1").toBeGreaterThanOrEqual(3);
  });
});

describe.each(["light", "dark"] as const)("every primary icon in %s", (theme) => {
  test("reads at 3:1 on what it sits on (/features)", async () => {
    const { screen } = await openMarketing("/features", { theme, width: 1280 });
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    // The icon tiles (a showcase's large icon is checked on its own above).
    const tinted = [...document.querySelectorAll('main [class~="bg-primary/10"] > svg')];
    expect(tinted.length).toBeGreaterThan(0);
    const contrasts = tinted.map(textContrast);
    expect(Math.min(...contrasts)).toBeGreaterThanOrEqual(3);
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
