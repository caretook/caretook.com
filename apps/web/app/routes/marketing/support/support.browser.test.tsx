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

test("the page has one heading, a signed note and what a gift does", async () => {
  const { screen } = await openMarketing("/support", { supportLink: LINK });
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  expect(document.querySelectorAll("h1")).toHaveLength(1);
  expect(document.querySelector("[data-signature]")).not.toBeNull();
  expect(document.querySelectorAll("[data-does] h3")).toHaveLength(content.does.items.length);
});

test.for([
  ["/support", content],
  ["/es/support", contentEs],
] as const)("with no link %s is the site's missing page", async ([path, words]) => {
  const { screen } = await openMarketing(path);
  await expect.element(screen.getByRole("heading", { name: "404" })).toBeVisible();
  expect(screen.getByRole("heading", { name: words.hero.heading }).query()).toBeNull();
});
