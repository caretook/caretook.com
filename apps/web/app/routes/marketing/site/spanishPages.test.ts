import { describe, expect, it } from "vitest";

import { documentLanguage } from "~/lib/i18n/documentLanguage";

import { contentEs as aboutEs } from "../about/content.es";
import { content as accessibility } from "../accessibility/content";
import { contentEs as accessibilityEs } from "../accessibility/content.es";
import { contentEs as contactEs } from "../contact/content.es";
import { content as faq } from "../faq/content";
import { contentEs as faqEs, faqItemsEs } from "../faq/content.es";
import { content as features } from "../features/content";
import { contentEs as featuresEs } from "../features/content.es";
import { homeContentEs } from "../home/content.es";
import { marketingRoutes } from "../routes";
import { MARKETING_PAGES, pageLanguages, waitlistPath } from "./pages";

/** Every link a content module holds: `href`s and the `[text](/path)` links in legal prose. */
const links = (value: unknown): string[] =>
  [...JSON.stringify(value).matchAll(/"href":"([^"]+)"|\]\((\/[^)]*)\)/g)].map((m) => m[1] ?? m[2]!);

describe("the site's pages in Spanish", () => {
  it("are every page but the legal ones", () => {
    const spanish = MARKETING_PAGES.filter((p) => pageLanguages(p.id).includes("es")).map((p) => p.id);
    expect(spanish.sort()).toEqual(["about", "accessibility", "contact", "faq", "features", "home"]);
    // Each one's /es/ route sets <html lang="es"> on a device whose language is English.
    const routes = (marketingRoutes[0]?.children ?? []).filter((r) => r.id?.startsWith("es/"));
    expect(routes).toHaveLength(spanish.length);
    for (const { id } of routes)
      expect(documentLanguage("en", ["root", "web", "marketing", id!]), id).toBe("es");
  });

  it("keep the English anchors, so the jump links and a shared #hash still land", () => {
    expect(featuresEs.showcases.map((s) => s.id)).toEqual(features.showcases.map((s) => s.id));
    expect(faqEs.groups.map((g) => [g.id, g.items.length])).toEqual(
      faq.groups.map((g) => [g.id, g.items.length]),
    );
    expect(accessibilityEs.sections.map((s) => s.id)).toEqual(accessibility.sections.map((s) => s.id));
    expect(faqItemsEs.map((item) => item.question)).toEqual(
      faqEs.groups.flatMap((g) => g.items.map((i) => i.question)),
    );
  });

  it("link to the Spanish page wherever one exists", () => {
    const pages = [homeContentEs, featuresEs, faqEs, aboutEs, contactEs, accessibilityEs];
    const hrefs = pages.flatMap((page) => links(page));
    expect(hrefs).toContain(waitlistPath("es"));
    expect(hrefs).toContain("/es/contact");
    for (const href of hrefs) {
      const path = href.split("#")[0]!.replace(/\/$/, "") || "/";
      const english = MARKETING_PAGES.find((p) => p.path === path);
      if (english) expect(pageLanguages(english.id), href).not.toContain("es");
    }
  });

  it("describe each page at the English pages' search length, naming Caretook", () => {
    for (const { meta } of [homeContentEs, featuresEs, faqEs, contactEs, accessibilityEs]) {
      expect(meta.description).toMatch(/caretook/i);
      expect(meta.description.length).toBeLessThanOrEqual(200);
    }
  });
});
