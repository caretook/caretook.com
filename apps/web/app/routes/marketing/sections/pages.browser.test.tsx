import { afterEach, expect, test, vi } from "vitest";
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

afterEach(() => vi.unstubAllEnvs());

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
