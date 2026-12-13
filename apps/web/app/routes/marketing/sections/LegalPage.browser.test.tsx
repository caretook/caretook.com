import { userEvent } from "vitest/browser";
import { describe, expect, test } from "vitest";
import { openMarketing, scrollsSideways } from "../marketingWorld";

// The legal pages on one device, moved down from marketing.spec.mjs: at both
// widths one h1, the DRAFT banner, a last-updated date, a contents entry per
// section and no sideways scroll. What each page's content holds is
// legal.test.ts's; a contents link and a heading's anchor landing below the
// sticky header after hydration stay in the browser check.

describe.each(["/privacy", "/terms", "/health-data-privacy"])("%s", (path) => {
  test.each([420, 1280])("at %i: one h1, DRAFT, a date, contents, no sideways scroll", async (width) => {
    const { screen } = await openMarketing(path, { width });
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    await expect.element(screen.getByRole("note")).toBeVisible();
    expect(screen.getByRole("note").element().textContent).toMatch(/DRAFT/);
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
    expect(scrollsSideways(), "no horizontal scroll").toBe(false);
  });
});

test.each(["/privacy", "/terms", "/health-data-privacy"])(
  "/es%s tells the reader the English text governs, and links to it",
  async (path) => {
    const { screen } = await openMarketing(`/es${path}`);
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    expect(document.querySelector("[data-governing] a")?.getAttribute("href")).toBe(path);
  },
);

test("at 420 the contents disclosure is closed, opens with Enter, and a link reaches its section below the header", async () => {
  const { screen } = await openMarketing("/privacy", { width: 420 });
  const details = document.querySelector("details") as HTMLDetailsElement;
  expect(details.open).toBe(false);
  const summary = details.querySelector("summary") as HTMLElement;
  summary.focus();
  await userEvent.keyboard("{Enter}");
  expect(details.open).toBe(true);
  const link = details.querySelector("a") as HTMLAnchorElement;
  await userEvent.click(link);
  const target = document.getElementById(link.getAttribute("href")!.split("#")[1]!)!;
  await expect
    .poll(() => target.getBoundingClientRect().top)
    .toBeGreaterThanOrEqual(screen.getByRole("banner").element().getBoundingClientRect().bottom - 1);
});
