import { expect, test } from "vitest";
import { openMarketing, scrollsSideways } from "../marketingWorld";
import { content } from "./content";
import { contentEs } from "./content.es";

// About in both languages (English wide, Spanish on a phone): each section has its own heading, every paragraph shows once, no placeholder, no sideways scroll.
test.for([
  ["/about", 1280, content],
  ["/es/about", 420, contentEs],
] as const)(
  "%s at %i holds each section and paragraph once, with no placeholder",
  async ([path, width, words]) => {
    const { screen } = await openMarketing(path, { width });
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    for (const section of words.sections) {
      const heading = document.querySelector(`#${section.id} > h2, #${section.id} h2`);
      expect(heading?.textContent, section.id).toBe(section.heading);
      expect(document.querySelectorAll(`#${section.id}`)).toHaveLength(1);
    }
    const texts = [...document.querySelectorAll("main p")].map((p) => p.textContent);
    const paragraphs = words.sections.flatMap((s) => [
      ...s.paragraphs,
      ...("subsections" in s ? (s.subsections ?? []).flatMap((sub) => sub.paragraphs) : []),
    ]);
    for (const p of paragraphs)
      expect(
        texts.filter((t) => t === p),
        p,
      ).toHaveLength(1);
    expect(
      document.querySelector('[role="img"], .badge-warning, figure'),
      "no frame or placeholder",
    ).toBeNull();
    expect(scrollsSideways(), "no horizontal scroll").toBe(false);
  },
);
