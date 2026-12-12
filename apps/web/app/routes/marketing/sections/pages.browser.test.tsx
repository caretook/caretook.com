import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { BRAND } from "~/components/brand";
import { faqItems } from "../faq/content";
import { faqItemsEs } from "../faq/content.es";
import * as faq from "../faq/route";
import { content as features, featureSections } from "../features/content";
import { homeContent } from "../home/content";
import { homeContentEs } from "../home/content.es";
import { contentEs as featuresEs } from "../features/content.es";
import { layoutContentEs } from "../layout/content.es";
import { inlineParts } from "./legal";
import { Showcase } from "./PageSections";
import type { ShowcaseContent } from "./types";
import { textContrast } from "../../../../test/contrast";
import { openMarketing, scrollsSideways, SITE_URL } from "../marketingWorld";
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

// The descriptor's clause after its comma links to About's founders' story.
describe("the hero's founders link", () => {
  const clause = (text: string) => text.slice(text.indexOf(", ") + 2).replace(/\.$/, "");
  const link = (screen: Awaited<ReturnType<typeof openMarketing>>["screen"], text: string) =>
    screen.getByRole("link", { name: clause(text), exact: true });

  test("at /: a link in the primary colour, not underlined, that opens About at its who section", async () => {
    const { screen, location } = await openMarketing("/", { width: 1280, scrolls: true });
    const { descriptor } = homeContent.hero.lockup;
    const a = link(screen, descriptor);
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
    const a = link(screen, homeContentEs.hero.lockup.descriptor);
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

  test("on /es/features: a link to each section, each headed by an h2", async () => {
    const { screen } = await openMarketing("/es/features", { width: 1280 });
    const nav = screen.getByRole("navigation", { name: layoutContentEs.sections.onThisPage });
    await expect.element(nav).toBeVisible();
    const links = [...nav.element().querySelectorAll("a")];
    expect(links.map((a) => decodeURIComponent(new URL(a.href).hash.slice(1)))).toEqual(
      featuresEs.showcases.map((s) => s.id),
    );
    for (const { id, heading } of featuresEs.showcases) {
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
    const text = document.querySelector("#bare h2")?.parentElement;
    expect(text?.getBoundingClientRect().width ?? 0, "text wider than the icon panel").toBeGreaterThan(width);
    const icon = panel?.querySelector("svg");
    if (!icon) throw new Error("no large icon");
    expect(textContrast(icon), "icon at 3:1").toBeGreaterThanOrEqual(3);
  });
});

test("the FAQ's JSON-LD matches its visible questions and answers", async () => {
  const { screen } = await openMarketing("/faq");
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  const visible = [...document.querySelectorAll("[data-faq-item]")].map((item) => ({
    q: item.querySelector("h3")?.textContent?.trim(),
    a: [...item.querySelectorAll("p")].map((p) => p.textContent?.trim()).join("\n\n"),
  }));
  const tags = faq.meta({ matches: [{ loaderData: { siteUrl: SITE_URL } }] } as never) as Record<
    string,
    unknown
  >[];
  const ld = tags.flatMap((t) => ("script:ld+json" in t ? [t["script:ld+json"]] : [])) as {
    "@type": string;
    mainEntity?: { name: string; acceptedAnswer: { text: string } }[];
  }[];
  const faqPage = ld.find((d) => d["@type"] === "FAQPage");
  expect(visible.length).toBeGreaterThan(0);
  expect(faqPage?.mainEntity?.map((e) => ({ q: e.name, a: e.acceptedAnswer.text }))).toEqual(visible);
});

test("on /faq a link written in an answer is drawn as that link, and no answer shows its markup", async () => {
  const { screen } = await openMarketing("/faq");
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  const links = faqItems.flatMap((item) =>
    item.answer.flatMap((p) => inlineParts(p).filter((part) => typeof part !== "string")),
  );
  expect(links.length).toBeGreaterThan(0);
  const drawn = [...document.querySelectorAll("[data-faq-item] a")].map((a) => ({
    text: a.textContent?.trim(),
    href: a.getAttribute("href"),
  }));
  for (const link of links) expect(drawn).toContainEqual({ text: link.text, href: link.href });
  for (const item of document.querySelectorAll("[data-faq-item]"))
    expect(item.textContent).not.toContain("](");
});

test.each([
  ["/faq", faqItems],
  ["/es/faq", faqItemsEs],
])("the FAQ marks exactly the draft items (%s)", async (path, items) => {
  const { screen } = await openMarketing(path);
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  const marked = [...document.querySelectorAll("[data-faq-item]")]
    .filter((item) => item.querySelector("[data-draft]"))
    .map((item) => item.querySelector("h3")?.textContent?.trim());
  expect(marked.length).toBeGreaterThan(0);
  expect(marked).toEqual(items.filter((item) => "draft" in item && item.draft).map((item) => item.question));
});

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
    const text = document.querySelector("#bare h2")?.parentElement;
    expect(text?.getBoundingClientRect().width ?? 0, "text wider than the icon panel").toBeGreaterThan(width);
    const icon = panel?.querySelector("svg");
    if (!icon) throw new Error("no large icon");
    expect(textContrast(icon), "icon at 3:1").toBeGreaterThanOrEqual(3);
  });
});

test("the FAQ's JSON-LD matches its visible questions and answers", async () => {
  const { screen } = await openMarketing("/faq");
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  const visible = [...document.querySelectorAll("[data-faq-item]")].map((item) => ({
    q: item.querySelector("h3")?.textContent?.trim(),
    a: [...item.querySelectorAll("p")].map((p) => p.textContent?.trim()).join("\n\n"),
  }));
  const tags = faq.meta({ matches: [{ loaderData: { siteUrl: SITE_URL } }] } as never) as Record<
    string,
    unknown
  >[];
  const ld = tags.flatMap((t) => ("script:ld+json" in t ? [t["script:ld+json"]] : [])) as {
    "@type": string;
    mainEntity?: { name: string; acceptedAnswer: { text: string } }[];
  }[];
  const faqPage = ld.find((d) => d["@type"] === "FAQPage");
  expect(visible.length).toBeGreaterThan(0);
  expect(faqPage?.mainEntity?.map((e) => ({ q: e.name, a: e.acceptedAnswer.text }))).toEqual(visible);
});

test("on /faq a link written in an answer is drawn as that link, and no answer shows its markup", async () => {
  const { screen } = await openMarketing("/faq");
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  const links = faqItems.flatMap((item) =>
    item.answer.flatMap((p) => inlineParts(p).filter((part) => typeof part !== "string")),
  );
  expect(links.length).toBeGreaterThan(0);
  const drawn = [...document.querySelectorAll("[data-faq-item] a")].map((a) => ({
    text: a.textContent?.trim(),
    href: a.getAttribute("href"),
  }));
  for (const link of links) expect(drawn).toContainEqual({ text: link.text, href: link.href });
  for (const item of document.querySelectorAll("[data-faq-item]"))
    expect(item.textContent).not.toContain("](");
});

test("the FAQ marks exactly the draft items, and the Spanish one marks none", async () => {
  const { screen } = await openMarketing("/faq");
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  const marked = [...document.querySelectorAll("[data-faq-item]")]
    .filter((item) => item.querySelector("[data-draft]"))
    .map((item) => item.querySelector("h3")?.textContent?.trim());
  expect(marked.length).toBeGreaterThan(0);
  expect(marked).toEqual(faqItems.filter((item) => item.draft).map((item) => item.question));
});

test("the Spanish FAQ has no draft mark", async () => {
  const { screen } = await openMarketing("/es/faq");
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  expect(document.querySelectorAll("[data-faq-item]").length).toBeGreaterThan(0);
  expect(document.querySelector("[data-draft]")).toBeNull();
});

describe.each(["light", "dark"] as const)("every primary icon in %s", (theme) => {
  test.each(["/", "/features"])("reads at 3:1 on what it sits on (%s)", async (path) => {
    const { screen } = await openMarketing(path, { theme, width: 1280 });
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
