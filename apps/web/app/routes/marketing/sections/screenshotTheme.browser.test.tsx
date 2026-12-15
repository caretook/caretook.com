import { afterEach, expect, test } from "vitest";
import { commands } from "vitest/browser";

import { renderInRouter } from "../../../../test/device";
import { SCREENSHOT_MANIFEST } from "../site/screenshotManifest";
import type { ScreenshotName } from "../site/screenshots";
import { Screenshot } from "./PageSections";

// An app picture shows the theme the page shows: a stored theme (`data-theme`,
// set before paint by the theme script) wins over the device's
// `prefers-color-scheme`, which it follows only when none is stored. One
// picture is visible at a time.

const name = Object.keys(SCREENSHOT_MANIFEST)[0] as ScreenshotName;
const urls = SCREENSHOT_MANIFEST[name]!.en!;
const themeOf = (url: string) =>
  [urls.light[420], urls.light[840]].includes(url)
    ? "light"
    : [urls.dark[420], urls.dark[840]].includes(url)
      ? "dark"
      : url;

afterEach(async () => {
  delete document.documentElement.dataset.theme;
  await commands.colorScheme(null);
});

/** The theme of the one visible picture, once it has picked its file. */
const shown = async () => {
  const imgs = [...document.querySelectorAll("figure img")] as HTMLImageElement[];
  expect(imgs).toHaveLength(2);
  const visible = imgs.filter((img) => img.checkVisibility());
  expect(visible, "one picture visible").toHaveLength(1);
  await expect.poll(() => visible[0]!.currentSrc).not.toBe("");
  return themeOf(visible[0]!.currentSrc);
};

test.for<[string, "light" | "dark" | undefined, "light" | "dark", "light" | "dark"]>([
  ["light stored on a dark device shows light", "light", "dark", "light"],
  ["dark stored on a light device shows dark", "dark", "light", "dark"],
  ["light stored on a light device shows light", "light", "light", "light"],
  ["dark stored on a dark device shows dark", "dark", "dark", "dark"],
  ["none stored on a dark device follows it", undefined, "dark", "dark"],
  ["none stored on a light device follows it", undefined, "light", "light"],
])("%s", async ([, stored, device, expected]) => {
  await commands.colorScheme(device);
  await renderInRouter(<Screenshot image={{ name, alt: "A picture" }} />, { theme: stored });
  expect(await shown()).toBe(expected);
});
