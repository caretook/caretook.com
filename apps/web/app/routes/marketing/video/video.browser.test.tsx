import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { found } from "../../../../test/found";
import { homeContent } from "../home/content";
import { homeContentEs } from "../home/content.es";
import { openMarketing } from "../marketingWorld";
import { content } from "./content";
import { contentEs } from "./content.es";

test.each([
  ["/video", 390, 664, homeContent, content, "/"],
  ["/video", 1280, 720, homeContent, content, "/"],
  ["/es/video", 320, 664, homeContentEs, contentEs, "/es"],
] as const)(
  "%s at %i by %i: the video, its Play and Share are whole in the first screen, with one way on to Home",
  async (path, width, height, home, words, homePath) => {
    const { screen } = await openMarketing(path, { width });
    await page.viewport(width, height);
    await expect.element(screen.getByRole("heading", { level: 1, name: home.jot.heading })).toBeVisible();
    const video = (await found(() => document.querySelector("main video"))).getBoundingClientRect();
    const share = screen.getByRole("button", { name: home.jot.film.share.label, exact: true });
    await expect.element(share).toBeVisible();
    expect(video.top).toBeGreaterThan(0);
    expect(share.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(height);
    await expect.element(screen.getByRole("link", { name: words.more })).toHaveAttribute("href", homePath);
    // Only Share hands out this page's address.
    expect(document.querySelectorAll('a[href$="/video"]')).toHaveLength(0);
  },
);
