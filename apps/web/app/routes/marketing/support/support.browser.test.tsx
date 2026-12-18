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
  const button = screen.getByRole("link", { name: words.button });
  await expect.element(button).toHaveAttribute("href", href);
  expect(button.element().getAttribute("rel")?.split(" ")).toContain("noreferrer");
});

test("with no link there is no button; the price promise is followed by what a gift is", async () => {
  const { screen } = await openMarketing("/support");
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  expect(document.querySelectorAll("h1")).toHaveLength(1);
  expect(screen.getByRole("link", { name: content.button }).query()).toBeNull();
  const paragraphs = [...document.querySelectorAll("main p")].map((p) => p.textContent);
  const price = paragraphs.indexOf(content.price);
  expect(price).toBeGreaterThanOrEqual(0);
  expect(paragraphs.indexOf(content.terms)).toBeGreaterThan(price);
});
