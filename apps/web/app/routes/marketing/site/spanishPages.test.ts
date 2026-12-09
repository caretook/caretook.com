import { describe, expect, it } from "vitest";

import { routeLanguage } from "~/lib/i18n/documentLanguage";
import { contentEs as accessibilityEs } from "../accessibility/content.es";
import { content as accessibility } from "../accessibility/content";
import { contentEs as contactEs } from "../contact/content.es";
import { content as contact } from "../contact/content";
import { contentEs as faqEs, faqItemsEs } from "../faq/content.es";
import { content as faq, faqItems } from "../faq/content";
import { contentEs as featuresEs } from "../features/content.es";
import { content as features } from "../features/content";
import { homeContentEs } from "../home/content.es";
import { homeContent } from "../home/content";
import { MARKETING_PAGES, pageLanguages, pagePath, translatedRouteId, waitlistPath } from "./pages";
import type { MarketingPageId } from "./pages";

const FIVE: MarketingPageId[] = ["home", "features", "faq", "contact", "accessibility"];

describe("the Spanish product pages", () => {
  it("are listed with Spanish at their /es/ address, and set <html lang> to es by their route id", () => {
    for (const id of FIVE) {
      expect(pageLanguages(id), id).toEqual(["en", "es"]);
      expect(routeLanguage([translatedRouteId(id, "es")]), id).toBe("es");
    }
    expect(pagePath("home", "es")).toBe("/es");
    expect(pagePath("features", "es")).toBe("/es/features");
    // The legal pages wait for their own slice: still English only.
    for (const id of ["privacy", "terms", "health-data-privacy"] as const) {
      expect(MARKETING_PAGES.find((p) => p.id === id)).not.toHaveProperty("translations");
    }
  });

  it("keep the English sections, items and pictures in order, so a block can't drift off", () => {
    expect(featuresEs.showcases.map((s) => [s.id, s.icon, s.image?.name, s.points?.length])).toEqual(
      features.showcases.map((s) => [s.id, s.icon, s.image?.name, s.points?.length]),
    );
    expect(faqEs.groups.map((g) => [g.id, g.items.map((i) => i.answer.length)])).toEqual(
      faq.groups.map((g) => [g.id, g.items.map((i) => i.answer.length)]),
    );
    expect(faqItemsEs).toHaveLength(faqItems.length);
    expect(homeContentEs.helps.items.map((i) => i.icon)).toEqual(homeContent.helps.items.map((i) => i.icon));
    expect(homeContentEs.promise.items.map((i) => i.icon)).toEqual(
      homeContent.promise.items.map((i) => i.icon),
    );
    expect(homeContentEs.gallery.shots.map((s) => s.name)).toEqual(
      homeContent.gallery.shots.map((s) => s.name),
    );
    expect(accessibilityEs.sections.map((s) => s.id)).toEqual(accessibility.sections.map((s) => s.id));
    expect(contactEs.notes).toHaveLength(contact.notes.length);
  });

  it("send their calls to action to the Spanish waitlist band and each page's own Spanish links", () => {
    for (const cta of [homeContentEs.hero.primary, ...featuresEs.cta.actions.slice(0, 1)]) {
      expect(cta.href).toBe(waitlistPath("es"));
    }
    const links = accessibilityEs.sections.flatMap((s) => [
      s.summary,
      ...s.formal.filter((b) => typeof b === "string"),
    ]);
    expect(links.join(" ")).toContain("(/es/contact)");
    expect(links.join(" ")).not.toContain("(/contact)");
  });

  it("describe each page at search length, and give every picture alt text", () => {
    for (const { meta } of [homeContentEs, featuresEs, faqEs, contactEs, accessibilityEs]) {
      expect(meta.description.length).toBeGreaterThanOrEqual(70);
      expect(meta.description.length).toBeLessThanOrEqual(260);
    }
    const alts = [
      ...featuresEs.showcases.flatMap((s) => (s.image ? [s.image.alt] : [])),
      ...homeContentEs.gallery.shots.map((s) => s.alt),
    ];
    for (const alt of alts) expect(alt.length).toBeGreaterThanOrEqual(40);
  });
});
