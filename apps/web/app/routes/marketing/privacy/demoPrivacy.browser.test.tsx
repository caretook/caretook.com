import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { openMarketing, scrollsSideways } from "../marketingWorld";
import { inlineParts } from "../sections/legal";
import { demoContent } from "./demoContent";
import { demoContentEs } from "./demoContent.es";

// The demo build's own privacy page, in place of the full policy (B-2601). The wording isn't tested.

const links = () => [...document.querySelectorAll("main a")].map((a) => a.getAttribute("href"));

describe("the demo build's privacy page", () => {
  beforeEach(() => void vi.stubEnv("DEMO_BUILD", "true"));
  afterEach(() => void vi.unstubAllEnvs());

  test.each([
    ["/privacy", 360, demoContent, "/health-data-privacy"],
    ["/es/privacy", 1280, demoContentEs, "/es/health-data-privacy"],
  ])(
    "%s is the short page, and links only the health data notice, at %i",
    async (path, width, content, notice) => {
      const { screen } = await openMarketing(path, { width });
      await expect.element(screen.getByRole("heading", { level: 1, name: content.heading })).toBeVisible();
      expect([...document.querySelectorAll("main h2")].map((h) => h.id)).toEqual(
        content.sections.map((s) => s.id),
      );
      expect(links()).toEqual([notice]);
      expect(scrollsSideways()).toBe(false);
    },
  );

  test("/health-data-privacy is still the full notice", async () => {
    const { screen } = await openMarketing("/health-data-privacy");
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    expect(document.querySelector("[data-last-updated]")).not.toBeNull();
  });

  test("both languages have the same sections, with the #deletion the terms link to", () => {
    const shape = (content: typeof demoContent) =>
      content.sections.map((s) => ({ id: s.id, paragraphs: s.body.length }));
    expect(shape(demoContentEs)).toEqual(shape(demoContent));
    expect(demoContent.sections.map((s) => s.id)).toContain("deletion");
    expect(inlineParts(demoContentEs.closing)).toHaveLength(inlineParts(demoContent.closing).length);
  });
});

test("every other build has the full policy, whose demo section links the demo's page", async () => {
  const { screen } = await openMarketing("/privacy");
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  expect(document.querySelector("[data-last-updated]")).not.toBeNull();
  const demo = document.getElementById("demo")!.closest("section")!;
  expect([...demo.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toContain(
    "https://demo.caretook.com/privacy",
  );
});
