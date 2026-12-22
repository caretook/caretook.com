import { expect, test } from "vitest";
import { openMarketing, scrollsSideways } from "../marketingWorld";
import { content } from "./content";
import { contentEs } from "./content.es";

// About in both languages (English wide and on a tablet, Spanish on a phone): each section has its own heading, every paragraph shows once, no placeholder, no sideways scroll; why and what we believe share a row except on the phone.
test.for([
  ["/about", 1280, content],
  ["/about", 820, content],
  ["/es/about", 420, contentEs],
] as const)(
  "%s at %i holds each section and paragraph once, with no placeholder",
  async ([path, width, words]) => {
    const { screen } = await openMarketing(path, { width });
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    for (const section of words.sections) {
      const headings = [...document.querySelectorAll(`#${section.id} h2`)].map((h) => h.textContent);
      expect(headings, section.id).toEqual([section.heading]);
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
      document.querySelector('main :is([role="img"], img, figure, .badge):not(.horizon *)'),
      "no frame or placeholder",
    ).toBeNull();
    const top = (id: string) => document.getElementById(id)?.getBoundingClientRect().top;
    expect(top("why") === top("what-we-believe"), "why beside what we believe").toBe(width > 760);
    expect(scrollsSideways(), "no horizontal scroll").toBe(false);
  },
);
