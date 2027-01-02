import { describe, expect, it } from "vitest";

import { documentLanguage } from "~/lib/i18n/documentLanguage";

import { contentEs as aboutEs } from "../about/content.es";
import { content as accessibility } from "../accessibility/content";
import { contentEs as accessibilityEs } from "../accessibility/content.es";
import { content as deleteAccount } from "../delete-account/content";
import { contentEs as deleteAccountEs } from "../delete-account/content.es";
import { contentEs as healthDataEs } from "../health-data-privacy/content.es";
import { contentEs as privacyEs } from "../privacy/content.es";
import { contentEs as termsEs } from "../terms/content.es";
import { content as healthData } from "../health-data-privacy/content";
import { content as privacy } from "../privacy/content";
import { content as terms } from "../terms/content";
import { contentEs as contactEs } from "../contact/content.es";
import { content as faq } from "../faq/content";
import { contentEs as faqEs, faqItemsEs } from "../faq/content.es";
import { content as features } from "../features/content";
import { contentEs as featuresEs } from "../features/content.es";
import { homeContentEs } from "../home/content.es";
import { contentEs as videoEs } from "../video/content.es";
import { marketingRoutes } from "../routes";
import { MARKETING_PAGES, pageAt, pageLanguages, pagePath, waitlistPath } from "./pages";
import { pageMeta } from "./meta";

/** Every link a content module holds: `href`s and the `[text](/path)` links in legal prose. */
const links = (value: unknown): string[] =>
  [...JSON.stringify(value).matchAll(/"href":"([^"]+)"|\]\((\/[^)]*)\)/g)].map((m) => m[1] ?? m[2]!);

describe("the site's pages in Spanish", () => {
  it("are every page", () => {
    const spanish = MARKETING_PAGES.filter((p) => pageLanguages(p.id).includes("es")).map((p) => p.id);
    expect(spanish.sort()).toEqual(MARKETING_PAGES.map((p) => p.id).sort());
    // Each one's /es/ route sets <html lang="es"> on a device whose language is English.
    const routes = (marketingRoutes[0]?.children ?? []).filter((r) => r.id?.startsWith("es/"));
    expect(routes).toHaveLength(spanish.length);
    for (const { id } of routes)
      expect(documentLanguage("en", ["root", "web", "marketing", id!]), id).toBe("es");
  });

  it("keep the English anchors, so the jump links and a shared #hash still land", () => {
    // The Features page's groups and sections match in order, with the ids merged into a section.
    const featureShape = (groups: typeof features.groups) =>
      groups.map((g) => ({
        id: g.id,
        sections: g.sections.map((s) => ({ id: s.id, alsoAt: "alsoAt" in s ? s.alsoAt : undefined })),
      }));
    expect(featureShape(featuresEs.groups)).toEqual(featureShape(features.groups));
    // The FAQ's groups and items match in order, drafts included (so the count of questions too).
    const shape = (groups: typeof faq.groups) =>
      groups.map((g) => ({ id: g.id, drafts: g.items.map((i) => "draft" in i && i.draft === true) }));
    expect(shape(faqEs.groups)).toEqual(shape(faq.groups));
    expect(accessibilityEs.sections.map((s) => s.id)).toEqual(accessibility.sections.map((s) => s.id));
    for (const [en, es] of [
      [privacy, privacyEs],
      [terms, termsEs],
      [healthData, healthDataEs],
      [deleteAccount, deleteAccountEs],
    ] as const) {
      expect(es.sections.map((s) => s.id)).toEqual(en.sections.map((s) => s.id));
      // The same kind of block, one for one.
      const kind = (b: unknown) => (typeof b === "string" ? "text" : Object.keys(b as object).join());
      expect(
        es.sections.map((s) => s.formal.map(kind)),
        es.heading,
      ).toEqual(en.sections.map((s) => s.formal.map(kind)));
      expect(es.lastUpdated).toBe(en.lastUpdated);
      expect(es.intro).toHaveLength(en.intro.length);
    }
    expect(faqItemsEs.map((item) => item.question)).toEqual(
      faqEs.groups.flatMap((g) => g.items.map((i) => i.question)),
    );
  });

  it("link to the Spanish page wherever one exists", () => {
    const pages = [
      homeContentEs,
      featuresEs,
      faqEs,
      aboutEs,
      contactEs,
      accessibilityEs,
      privacyEs,
      termsEs,
      healthDataEs,
      deleteAccountEs,
    ];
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
    for (const { meta } of [
      homeContentEs,
      featuresEs,
      faqEs,
      contactEs,
      accessibilityEs,
      privacyEs,
      termsEs,
      healthDataEs,
      deleteAccountEs,
      videoEs,
    ]) {
      expect(meta.description).toMatch(/caretook/i);
      expect(meta.description.length).toBeLessThanOrEqual(200);
    }
  });

  it("give every page its own canonical, the three alternates, and a switch to the same page in the other language", () => {
    for (const page of MARKETING_PAGES) {
      for (const language of ["en", "es"] as const) {
        const { path, alternates } = pageMeta(page.id, language);
        expect(path).toBe(pagePath(page.id, language));
        expect(alternates.map((a) => a.language)).toEqual(["en", "es"]);
        const here = pageAt(path);
        expect(here, path).toEqual({ id: page.id, language });
        const other = language === "en" ? "es" : "en";
        expect(pageAt(pagePath(page.id, other))).toEqual({ id: page.id, language: other });
      }
    }
  });

  it("put the same placeholders in the legal pages as the English", () => {
    const brackets = (value: unknown) =>
      (JSON.stringify(value).match(/\[(?![^\]]*\]\()[^\]]+\]/g) ?? []).length;
    for (const [en, es] of [
      [privacy, privacyEs],
      [terms, termsEs],
      [healthData, healthDataEs],
    ] as const)
      expect(brackets(es.sections), es.heading).toBe(brackets(en.sections));
  });
});
