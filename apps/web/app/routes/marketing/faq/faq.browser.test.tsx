import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { HELP_SITE } from "~/lib/app-shell/helpSite";
import { inlineParts } from "../sections/legal";
import { openMarketing, scrollsSideways, SITE_URL } from "../marketingWorld";
import { pagePath } from "../site/pages";
import { content, faqItems } from "./content";
import { contentEs, faqItemsEs } from "./content.es";
import * as faq from "./route";

const items = () => [...document.querySelectorAll<HTMLDetailsElement>("[data-faq-item]")];

/** The page's FAQPage JSON-LD, as `meta` builds it from the route's own matches. */
function jsonLd(id: string, supportLink: string | null = null) {
  const tags = faq.meta({
    matches: [{ id, loaderData: { siteUrl: SITE_URL, supportLink } }],
  } as never) as Record<string, unknown>[];
  const ld = tags.flatMap((t) => ("script:ld+json" in t ? [t["script:ld+json"]] : [])) as {
    "@type": string;
    mainEntity?: { name: string; acceptedAnswer: { text: string } }[];
  }[];
  return ld
    .find((d) => d["@type"] === "FAQPage")
    ?.mainEntity?.map((e) => ({
      q: e.name,
      a: e.acceptedAnswer.text,
    }));
}

/** What the page shows for each question and answer, the answer's paragraphs as the structured data joins them. */
const shown = () =>
  items().map((item) => ({
    q: item.querySelector("h3")?.textContent?.trim(),
    a: [...item.querySelectorAll("p")].map((p) => p.textContent?.trim()).join("\n\n"),
  }));

/** The questions shown with the draft mark. */
const marked = () =>
  items()
    .filter((item) => item.querySelector("[data-draft]"))
    .map((item) => item.querySelector("h3")?.textContent?.trim());

test("the English FAQ shows every answer closed, opens one with Enter, and finds words whatever their case", async () => {
  const { screen } = await openMarketing("/faq");
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  expect(items()).toHaveLength(faqItems.length);
  expect(items().every((d) => !d.open)).toBe(true);
  // Every answer is in the first render, and the structured data lists them all, in order.
  expect(items().map((d) => d.querySelectorAll("p").length > 0)).not.toContain(false);
  expect(jsonLd("marketing/faq")).toEqual(shown());

  // Enter on a summary opens that question.
  const first = items()[0]!;
  first.querySelector("summary")!.focus();
  await userEvent.keyboard("{Enter}");
  expect(first.open).toBe(true);

  // A link written in an answer is drawn as that link, with no markup showing.
  const links = faqItems.flatMap((item) =>
    item.answer.flatMap((p) => inlineParts(p).filter((part) => typeof part !== "string")),
  );
  const drawn = [...document.querySelectorAll("[data-faq-item] a")].map((a) => ({
    text: a.textContent?.trim(),
    href: a.getAttribute("href"),
  }));
  for (const link of links) expect(drawn).toContainEqual({ text: link.text, href: link.href });
  for (const item of items()) expect(item.textContent).not.toContain("](");

  // The draft mark is on exactly the questions flagged as drafts.
  expect(marked()).toEqual(faqItems.filter((i) => "draft" in i && i.draft).map((i) => i.question));

  const box = screen.getByRole("searchbox");
  // A word in an answer only ("HIPAA" is in its answer and its question; "insurers" only in the answer), in any case.
  await userEvent.fill(box, "INSURERS");
  expect(items().map((d) => d.querySelector("h3")?.textContent)).toEqual(
    faqItems.filter((i) => i.answer.join(" ").toLowerCase().includes("insurers")).map((i) => i.question),
  );
  await expect
    .element(screen.getByRole("status"))
    .toHaveTextContent(`${content.tools.matches} (${items().length}) ${content.tools.clear}`);
  // A group's heading finds all its questions.
  await userEvent.fill(box, "your data");
  const group = content.groups.find((g) => g.heading === "Your data")!;
  expect(items().map((d) => d.querySelector("h3")?.textContent)).toEqual(
    expect.arrayContaining(group.items.map((i) => i.question)),
  );
  // An apostrophe is ignored.
  await userEvent.fill(box, "whos behind");
  expect(items().map((d) => d.querySelector("h3")?.textContent)).toEqual(["Who's behind Caretook?"]);
  // A link's target isn't searched: that answer links to the About page without saying "about".
  await userEvent.fill(box, "whos behind about");
  expect(items()).toHaveLength(0);

  await userEvent.fill(box, "zzzqqq");
  expect(items()).toHaveLength(0);
  await expect
    .element(screen.getByRole("status"))
    .toHaveTextContent(`${content.tools.empty} ${content.tools.clear}`);

  // The status line's own clear control (the box's is the first of the two).
  await userEvent.click(screen.getByRole("status").getByRole("button", { name: content.tools.clear }));
  expect(items()).toHaveLength(faqItems.length);
  expect(document.activeElement).toBe(box.element());
  expect(items().every((d) => !d.open)).toBe(true);
});

test("the Spanish FAQ finds a word ignoring accents and case, says when nothing matches, and lists every question in its data", async () => {
  const { screen } = await openMarketing("/es/faq");
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  expect(items()).toHaveLength(faqItemsEs.length);
  expect(items().every((d) => !d.open)).toBe(true);
  expect(jsonLd("es/faq")).toEqual(shown());
  // The draft mark is on exactly the questions flagged as drafts.
  expect(marked()).toEqual(faqItemsEs.filter((i) => i.draft).map((i) => i.question));

  const box = screen.getByRole("searchbox");
  await userEvent.fill(box, "FAMILIA");
  const withWord = faqItemsEs.filter((i) =>
    [i.question, ...i.answer]
      .join(" ")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .includes("familia"),
  );
  expect(withWord.length).toBeGreaterThan(0);
  expect(items().length).toBeGreaterThanOrEqual(withWord.length);
  // An accented word typed without its accent.
  await userEvent.fill(box, "que les piden a las familias que se unen");
  expect(items().map((d) => d.querySelector("h3")?.textContent)).toEqual([
    "¿Qué les piden a las familias que se unen?",
  ]);

  await userEvent.fill(box, "zzzqqq");
  await expect
    .element(screen.getByRole("status"))
    .toHaveTextContent(`${contentEs.tools.empty} ${contentEs.tools.clear}`);
  await userEvent.click(screen.getByRole("button", { name: contentEs.tools.clear }).first());
  expect(items()).toHaveLength(faqItemsEs.length);
  expect(document.activeElement).toBe(box.element());
});

test.each([
  ["/faq", content.tools.helpSite],
  ["/es/faq", contentEs.tools.helpSite],
])("%s links the help site in its opening and fits at 320", async (url, name) => {
  const { screen } = await openMarketing(url, { width: 320 });
  const link = screen.getByRole("main").getByRole("link", { name, exact: false });
  await expect.element(link).toBeVisible();
  await expect.element(link).toHaveAttribute("href", HELP_SITE);
  expect(scrollsSideways()).toBe(false);
});

const LINK = "https://buy.stripe.com/test_madeup";

test.each([
  { url: "/faq", id: "marketing/faq", items: faqItems, href: pagePath("support") },
  { url: "/es/faq", id: "es/faq", items: faqItemsEs, href: pagePath("support", "es") },
])(
  "with a support link, $url's cost answer gains a line linking $href, in its data and search too",
  async (page) => {
    const { screen } = await openMarketing(page.url, { supportLink: LINK });
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    const cost = items()[0]!;
    cost.querySelector("summary")!.click();
    const paragraphs = [...cost.querySelectorAll("p")];
    const [first, added] = paragraphs;
    const { question, answer } = page.items[0]!;
    expect(paragraphs).toHaveLength(2);
    expect(first?.textContent).toBe(answer[0]);
    expect(added?.querySelector("a")?.getAttribute("href")).toBe(page.href);
    expect(jsonLd(page.id, LINK)).toEqual(shown());

    // A word only the added line has still finds the question.
    await userEvent.fill(screen.getByRole("searchbox"), page.url === "/faq" ? "support" : "apoyar");
    expect(items().map((d) => d.querySelector("h3")?.textContent)).toContain(question);
  },
);

test("without a support link, the cost answer is the price promise alone and the line isn't searched", async () => {
  const { screen } = await openMarketing("/faq");
  await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
  const { question, answer } = faqItems[0]!;
  const cost = items()[0]!;
  expect([...cost.querySelectorAll("p")].map((p) => p.textContent)).toEqual(answer);
  expect(jsonLd("marketing/faq")?.[0]?.a).toBe(answer[0]);

  await userEvent.fill(screen.getByRole("searchbox"), "support");
  expect(items().map((d) => d.querySelector("h3")?.textContent)).not.toContain(question);
});
