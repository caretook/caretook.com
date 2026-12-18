import { expect, test } from "vitest";
import { openMarketing } from "../marketingWorld";
import { content } from "./content";
import { contentEs } from "./content.es";

const LINK = "https://buy.stripe.com/test_example";

test.for([
  ["/support", content, LINK],
  ["/es/support", contentEs, `${LINK}?locale=es`],
] as const)("%s's button opens Stripe's page, sending no referrer", async ([path, words, href]) => {
  const { screen } = await openMarketing(path, { supportLink: LINK });
  // The same button closes the header and the closing band.
  const buttons = screen.getByRole("link", { name: words.give.button });
  await expect.poll(() => buttons.elements().length).toBe(2);
  for (const button of buttons.elements()) {
    expect(button.getAttribute("href")).toBe(href);
    expect(button.getAttribute("rel")?.split(" ")).toContain("noreferrer");
  }
  // Stripe's note belongs to the button: it stands in the same band.
  expect(document.getElementById(words.give.id)?.textContent).toContain(words.give.note);
});

test("with no link the page has no button and no word of Stripe, only the story and what a gift does", async () => {
  const { screen } = await openMarketing("/support");
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  expect(document.querySelectorAll("h1")).toHaveLength(1);
  expect(document.getElementById(content.give.id)).toBeNull();
  expect(document.querySelector("main")?.textContent).not.toContain("Stripe");
  expect(document.querySelectorAll("[data-does] h3")).toHaveLength(content.does.items.length);
});
