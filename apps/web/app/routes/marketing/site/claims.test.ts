import { describe, expect, it } from "vitest";

import { content as about } from "../about/content";
import { contentEs as aboutEs } from "../about/content.es";
import { content as contact } from "../contact/content";
import { content as faq, faqItems } from "../faq/content";
import { faqItemsEs } from "../faq/content.es";
import { content as features } from "../features/content";
import { contentEs as featuresEs } from "../features/content.es";
import { homeContent } from "../home/content";
import { homeContentEs } from "../home/content.es";
import { layoutContent } from "../layout/content";
import * as meta from "./meta";
import { MARKETING_PAGES } from "./pages";
import * as price from "./price";

// Claims discipline (docs/domain/marketing.md, _Claims rule_): the words the
// non-legal pages never say, and the price promise said once. The legal pages
// (privacy, terms, the health data notice) are out of this test on purpose.

/** Every string in a value, however deep (ids and hrefs too); functions are skipped. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === "object") return Object.values(value).flatMap(strings);
  return [];
}

// Never name a competitor: show the difference instead. A short list of the
// care apps a family might know; any spacing or hyphen between a name's words
// still matches.
const COMPETITORS = [
  "Caring Village",
  "CaringBridge",
  "Lotsa Helping Hands",
  "ianacare",
  "CareZone",
  "Carely",
  "Medisafe",
];

const namePattern = (name: string) => new RegExp(`\\b${name.split(" ").join("[\\s-]*")}\\b`, "i");

const BANNED: [name: string, pattern: RegExp][] = [
  ["early access", /early[\s-]*access/i],
  ["HIPAA", /hipaa/i],
  ["free forever", /free[\s-]*forever/i],
  // "Secure" as a claim says nothing a family can check. "Security" as the
  // name of a topic (the FAQ's group heading) is allowed.
  ["a bare secure", /\b(in)?secure(ly|d)?\b/i],
  ...COMPETITORS.map((name): [string, RegExp] => [`the competitor ${name}`, namePattern(name)]),
];

const SOURCES: [name: string, value: unknown][] = [
  ["home", homeContent],
  ["features", features],
  ["FAQ", faq],
  ["About", about],
  ["Contact", contact],
  ["the header and footer", layoutContent],
  ["the page links", MARKETING_PAGES.map((page) => page.label)],
  ["the meta module", { ...meta }],
  ["the price module", { ...price }],
];

describe("claims discipline", () => {
  it("finds the copy it checks", () => {
    for (const [, value] of SOURCES) expect(strings(value).length).toBeGreaterThan(0);
    expect(strings(homeContent)).toContain(homeContent.hero.lead);
    expect(strings(faq)).toContain(faqItems.at(-1)!.answer.at(-1));
    expect(strings({ ...meta })).toContain(meta.DEFAULT_OG_IMAGES.en.alt);
    expect(strings(contact)).toContain(contact.notes.at(-1)!.body);
    expect(strings(layoutContent)).toContain(layoutContent.header.waitlist);
    expect(strings(layoutContent)).toContain(layoutContent.footer.blurb);
  });

  // The FAQ item whose question names HIPAA: its words are the user's (card a1697, 2026-12-11),
  // so the HIPAA ban skips that item and only that item. Every other ban still reads it.
  const hipaaItem = faqItems.find((item) => /hipaa/i.test(item.question));
  const hipaaWords = new Set(hipaaItem ? strings(hipaaItem) : []);

  it("finds the one FAQ item that may name HIPAA", () => {
    expect(hipaaItem).toBeDefined();
    expect(faqItems.filter((item) => /hipaa/i.test(strings(item).join(" ")))).toEqual([hipaaItem]);
  });

  for (const [source, value] of SOURCES) {
    it(`never says a banned phrase in ${source}`, () => {
      for (const text of strings(value)) {
        for (const [name, pattern] of BANNED) {
          if (source === "FAQ" && name === "HIPAA" && hipaaWords.has(text)) continue;
          expect(pattern.test(text), `${source} says ${name}: "${text}"`).toBe(false);
        }
      }
    });
  }

  it("catches each banned phrase, and lets the topic word through", () => {
    const caught = (text: string) => BANNED.some(([, pattern]) => pattern.test(text));
    for (const text of [
      "Free while in early access",
      "an early-access band",
      "HIPAA compliant",
      "Free forever",
      "Is our information secure?",
      "Stored securely",
      ...COMPETITORS,
      "Unlike caring village, we print",
      "Better than CaringBridge.",
      "lotsa-helping-hands",
    ]) {
      expect(caught(text), text).toBe(true);
    }
    for (const text of [
      "Privacy and security",
      "privacy-and-security",
      "free, always",
      "caring for a village of helpers",
      "Carelyn's notes",
    ]) {
      expect(caught(text), text).toBe(false);
    }
  });
});

describe("deleting your account", () => {
  // People do it themselves in the app, so no passage on deleting sends them to us.
  const toUs =
    /\b(write|writing|email|message|contact|ask|tell)(ing)?( to)? us\b|contact page|we('ll| will) delete/i;
  const sendsToUs = (text: string) =>
    /\bdelet/i.test(text) && toUs.test(text.replace(/without asking us/gi, ""));

  it("never sends people to the contact page in home, the FAQ or About", () => {
    const answers = faqItems.map((item) => [item.question, ...item.answer].join(" "));
    for (const text of [...strings(homeContent), ...strings(faq), ...answers, ...strings(about)]) {
      expect(sendsToUs(text), text).toBe(false);
    }
  });

  it("catches a passage that does", () => {
    expect(sendsToUs("Write to us from the contact page and we'll delete your account.")).toBe(true);
    expect(sendsToUs("Delete your account in Settings.")).toBe(false);
    expect(sendsToUs("Delete it by asking us.")).toBe(true);
    expect(sendsToUs("Delete your account yourself, without asking us.")).toBe(false);
  });
});

describe("the price promise", () => {
  it("has one sentence for home's price band and one for the FAQ's cost answer", () => {
    expect(homeContent.price.body).toBe(price.HOME_PRICE_PROMISE);
    const cost = faqItems.find((item) => item.question === "What does Caretook cost?");
    expect(cost?.answer).toEqual([price.PRICE_PROMISE]);
  });

  it("has the same two sentences on the Spanish pages", () => {
    expect(homeContentEs.price.body).toBe(price.HOME_PRICE_PROMISE_ES);
    expect(faqItemsEs[0]?.answer).toEqual([price.PRICE_PROMISE_ES]);
  });

  it("heads the price band, and the short line is in home's hero and the features page's closing band", () => {
    expect(price.PRICE_HEADLINE).toBe("Free for families");
    expect(homeContent.price.heading).toBe(price.PRICE_HEADLINE);
    expect([homeContent.hero.note, features.cta.note]).toEqual([price.PRICE_LINE, price.PRICE_LINE]);
    expect([homeContentEs.hero.note, featuresEs.cta.note]).toEqual([
      price.PRICE_LINE_ES,
      price.PRICE_LINE_ES,
    ]);
  });

  it("closes About's beliefs, in both languages", () => {
    const last = (page: typeof about | typeof aboutEs) =>
      page.sections.find((s) => s.id === "what-we-believe")?.paragraphs.at(-1);
    expect(last(about)).toContain(price.ABOUT_PRICE_PROMISE);
    expect(last(aboutEs)).toContain(price.ABOUT_PRICE_PROMISE_ES);
  });
});
