import { cdp, userEvent } from "vitest/browser";
import { describe, expect, onTestFinished, test } from "vitest";
import { stopsMoving } from "../../../../test/found";
import { openMarketing, scrollsSideways } from "../marketingWorld";

// The legal pages on one device, moved down from marketing.spec.mjs: at both
// widths one h1, no DRAFT banner, a last-updated date, a contents entry per
// section and no sideways scroll. What each page's content holds is
// legal.test.ts's; a contents link and a heading's anchor landing below the
// sticky header after hydration stay in the browser check.

// The pages share one template: /privacy at both widths, each other page at one of them.
describe.each([
  ["/privacy", [420, 1280]],
  ["/terms", [1280]],
  ["/health-data-privacy", [420]],
] as const)("%s", (path, widths) => {
  test.each(widths)("at %i: one h1, no DRAFT, a date, contents, no sideways scroll", async (width) => {
    const { screen } = await openMarketing(path, { width });
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    expect(document.querySelector("[data-draft]")).toBeNull();
    expect(document.querySelector("[data-last-updated] time")?.getAttribute("datetime")).toMatch(
      /^\d{4}-\d{2}-\d{2}$/,
    );
    const sections = document.querySelectorAll("[data-anchor]").length;
    expect(sections).toBeGreaterThanOrEqual(4);
    // Only one drawing of the contents list shows at a width.
    const shown = width >= 1100 ? 'nav[aria-labelledby="toc-heading"] a' : "details a";
    const links = [...document.querySelectorAll(shown)].filter(
      (a) => a.getClientRects().length > 0 || width < 1100,
    );
    expect(links, "a contents entry per section").toHaveLength(sections);
    const side = document.querySelector('nav[aria-labelledby="toc-heading"]');
    expect(side && getComputedStyle(side).display !== "none", "side list shows at 1280 only").toBe(
      width >= 1100,
    );
    if (width >= 1100) {
      const heading = screen.getByRole("heading", { level: 1 }).element();
      expect(side?.getBoundingClientRect().left, "the list is right of the text").toBeGreaterThan(
        heading.getBoundingClientRect().right,
      );
    }
    expect(scrollsSideways(), "no horizontal scroll").toBe(false);
  });
});

test.each(["/privacy", "/terms", "/health-data-privacy"])(
  "/es%s tells the reader the English text governs, and links to it",
  async (path) => {
    const { screen } = await openMarketing(`/es${path}`);
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    expect(document.querySelector("[data-governing] a")?.getAttribute("href")).toBe(path);
    expect(document.querySelector("[data-draft]")).toBeNull();
  },
);

test.each([
  ["/delete-account", "/privacy#deletion"],
  ["/es/delete-account", "/es/privacy#deletion"],
])("%s: numbered steps first, no summary box, contents or governing notice", async (path, policy) => {
  const { screen } = await openMarketing(path, { width: 320 });
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  const first = document.querySelector("article section")!;
  expect(first.querySelectorAll("ol > li").length).toBeGreaterThanOrEqual(4);
  for (const absent of [
    "[data-summary]",
    "details",
    "nav[aria-labelledby='toc-heading']",
    "[data-governing]",
  ])
    expect(document.querySelector(`article ${absent}`), absent).toBeNull();
  expect(document.querySelector("article a[href^='mailto:']")?.getAttribute("href")).toBe(
    "mailto:privacy@caretook.com",
  );
  expect(document.querySelector(`article a[href='${policy}']`)).not.toBeNull();
  expect(scrollsSideways(), "no horizontal scroll").toBe(false);
});

test("at 420 the contents disclosure is closed, opens with Enter, and a link reaches its section below the header", async () => {
  // Where the link lands is the same with no slide to it; the slide is `hashMotion.browser.test.tsx`'s.
  const devtools = cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
  const reduced = [{ name: "prefers-reduced-motion", value: "reduce" }];
  await devtools.send("Emulation.setEmulatedMedia", { features: reduced });
  onTestFinished(async () => {
    await devtools.send("Emulation.setEmulatedMedia", { features: [] });
  });
  const { screen } = await openMarketing("/privacy", { width: 420, scrolls: true });
  const details = document.querySelector("details") as HTMLDetailsElement;
  expect(details.open).toBe(false);
  const summary = details.querySelector("summary") as HTMLElement;
  summary.focus();
  await userEvent.keyboard("{Enter}");
  expect(details.open).toBe(true);
  const link = [...details.querySelectorAll("a")].at(-2)!;
  const target = document.getElementById(link.getAttribute("href")!.split("#")[1]!)!;
  const gap = () =>
    target.getBoundingClientRect().top - screen.getByRole("banner").element().getBoundingClientRect().bottom;
  expect(gap(), "the section starts far down the page").toBeGreaterThan(window.innerHeight);
  await userEvent.click(link);
  await expect.poll(gap).toBeLessThan(60);
  await stopsMoving(() => target);
  expect(gap()).toBeGreaterThanOrEqual(-1);
  expect(gap()).toBeLessThan(60);
});
