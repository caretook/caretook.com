import type { Rgba } from "@caretook/ui/test";

import { afterEach, expect, test, vi } from "vitest";
import { commands, userEvent } from "vitest/browser";
import { over, ratio, rgba, surfaceOf, textContrast } from "@caretook/ui/test";
import { homeContentEs } from "../home/content.es";
import { contentEs as featuresEs } from "../features/content.es";
import { layoutContentEs } from "../layout/content.es";
import { openMarketing, scrollsSideways } from "../marketingWorld";
import { MARKETING_LINKS } from "../site/pages";

// The inner pages (features, FAQ, About) on one device, moved down from
// marketing.spec.mjs: one h1 and no sideways scroll at both widths, images
// lazy but for at most one, and the FAQ's JSON-LD matching what it shows.
// Every screenshot's alt text and file are site/screenshots.test.ts's; that
// the built site loads each from the picture host stays in the browser check.

afterEach(async () => {
  vi.unstubAllEnvs();
  await commands.colorScheme(null);
});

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
    // Pictures, that is: the horizon's figures are a few hundred bytes at the top of the page.
    const eager = [...document.querySelectorAll<HTMLImageElement>("main img")].filter(
      (img) => img.loading !== "lazy" && !img.closest(".horizon"),
    );
    expect(eager.length, "eager images").toBeLessThanOrEqual(1);
  },
);

// The story in the main pages' horizon (B-3271): each its own scene, in Spanish too; the others the house alone.
test.for<[string, string | null]>([
  ["/", null],
  ["/features", "features"],
  ["/es/about", "about"],
  ["/faq", "faq"],
  ["/support", "support"],
  ["/contact", null],
  ["/privacy", null],
])("%s's horizon has the scene %s", async ([path, scene]) => {
  const { screen } = await openMarketing(path, { supportLink: "https://buy.stripe.com/test_example" });
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  const figures = [...document.querySelectorAll<HTMLImageElement>(".horizon img")].map((img) => img.src);
  expect(figures).toEqual(scene ? [expect.stringContaining(`/story/${scene}.svg`)] : []);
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

// The closing call to action's buttons, the long Spanish ones too, wrap inside the narrowest phone; the demo's own pages don't offer the demo.
test.for([
  ["/es", "free-for-families", false],
  ["/features", "get-started", false],
  ["/es/features", "get-started", false],
  ["/es/about", "talk-to-us", false],
  ["/features", "get-started", true],
  ["/about", "talk-to-us", true],
] as const)("%s at 320: #%s with the demo build %s", async ([path, id, demo]) => {
  if (demo) vi.stubEnv("DEMO_BUILD", "true");
  const { screen } = await openMarketing(path, { width: 320 });
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  const links = [...(document.getElementById(id)?.querySelectorAll("a") ?? [])];
  expect(links.length).toBeGreaterThan(0);
  expect(links.some((a) => a.getAttribute("href") === MARKETING_LINKS.demo)).toBe(!demo);
  for (const a of links) {
    const { left, right } = a.getBoundingClientRect();
    expect(left, a.textContent).toBeGreaterThanOrEqual(0);
    expect(right, a.textContent).toBeLessThanOrEqual(320);
    expect(a.scrollWidth, `${a.textContent} fits`).toBeLessThanOrEqual(a.clientWidth);
  }
});

/** The two ends of an accent band's gradient, as painted. */
const bandEnds = (band: Element): Rgba[] => {
  const { backgroundImage } = getComputedStyle(band);
  const ends = [...backgroundImage.matchAll(/(?:oklch|oklab|color|rgba?)\([^()]*\)/g)].map(([c]) => rgba(c));
  expect(ends, backgroundImage).toHaveLength(2);
  return ends;
};

// In dark, by the chosen theme or the device's, the accent band's buttons, their focus ring and its small print stand out from it.
test.for([
  ["/about", "talk-to-us", "chosen"],
  ["/features", "get-started", "device"],
  ["/support", "give", "chosen"],
  ["/support", "give", "device"],
] as const)("%s in dark: #%s shows on its band (%s theme)", async ([path, id, by]) => {
  if (by === "device") await commands.colorScheme("dark");
  const { screen } = await openMarketing(path, {
    theme: by === "chosen" ? "dark" : undefined,
    supportLink: "https://buy.stripe.com/test_example",
  });
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  const band = document.getElementById(id)!;
  const ends = bandEnds(band);
  const worst = (color: Rgba) => Math.min(...ends.map((end) => ratio(over(color, end), end)));
  const buttons = [...band.querySelectorAll("a")];
  expect(buttons.length).toBeGreaterThan(0);
  await userEvent.tab();
  for (const button of buttons) {
    expect(worst(surfaceOf(button)), "fill on the band").toBeGreaterThanOrEqual(3);
    expect(textContrast(button), "text on the fill").toBeGreaterThanOrEqual(4.5);
    button.focus();
    expect(button.matches(":focus-visible")).toBe(true);
    expect(worst(rgba(getComputedStyle(button).outlineColor)), "focus ring").toBeGreaterThanOrEqual(3);
  }
  const print = band.querySelector("[data-small-print]");
  expect(print !== null).toBe(path === "/support");
  if (print) {
    const { color, opacity } = getComputedStyle(print);
    const [r, g, b, a] = rgba(color);
    expect(worst([r, g, b, a * Number(opacity)]), "small print").toBeGreaterThanOrEqual(4.5);
  }
});
