import { expect, test } from "vitest";
import { page } from "vitest/browser";

import { renderInRouter } from "../test/render";
import { Logo, LogoTile } from "./index";

// An app fills the logo with its own drawing, name and tagline; the kit holds the layout.

const mark = ({ className }: { className: string }) => (
  <LogoTile className={className}>
    <circle data-own-drawing="" cx="32" cy="32" r="14" />
  </LogoTile>
);

test("shows the app's drawing, name and tagline, and no tagline when there is none", async () => {
  await renderInRouter(
    <>
      <h1>
        <Logo mark={mark} name="Lantern" tagline="Made up." size="hero" />
      </h1>
      <h2>
        <Logo mark={mark} name="Lantern" size="hero" />
      </h2>
    </>,
  );
  await expect.element(page.getByRole("heading", { level: 1, name: "Lantern Made up." })).toBeVisible();
  await expect.element(page.getByRole("heading", { level: 2, name: "Lantern", exact: true })).toBeVisible();
  expect(document.querySelectorAll("svg [data-own-drawing]")).toHaveLength(2);
  expect(document.querySelectorAll('[data-logo-part="tagline"]')).toHaveLength(1);
});

test("hidden words still name a link around it on a phone, without the tagline", async () => {
  await renderInRouter(
    <a href="#home">
      <Logo mark={mark} name="Lantern" tagline="Made up." wordHiddenBelow="sm" />
    </a>,
    { width: 375 },
  );
  await expect.element(page.getByRole("link", { name: "Lantern", exact: true })).toBeVisible();
  const words = () => document.querySelector('[data-logo-part="name"]')!.parentElement!;
  expect(words().getBoundingClientRect().width).toBeLessThanOrEqual(1);
  await page.viewport(800, 900);
  await expect.poll(() => words().getBoundingClientRect().width).toBeGreaterThan(20);
});
