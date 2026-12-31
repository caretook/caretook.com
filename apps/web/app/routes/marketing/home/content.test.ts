import { describe, expect, it } from "vitest";

import { BRAND } from "../../../components/brand/name";
import { GROUP_SECTIONS } from "../../../lib/app-shell/groupSections";
import { MARKETING_LINKS } from "../site/pages";
import { homeContent } from "./content";
import { homeContentEs } from "./content.es";

// The home content module's shape: what the page needs to render well, so a
// copy edit can't drop a heading or a call to action unnoticed.
const nonEmpty = (s: string | undefined) => typeof s === "string" && s.trim().length > 0;

describe("homeContent", () => {
  it("has a title and a search-length description", () => {
    expect(nonEmpty(homeContent.meta.title)).toBe(true);
    expect(homeContent.meta.description.length).toBeGreaterThanOrEqual(70);
    expect(homeContent.meta.description.length).toBeLessThanOrEqual(200);
  });

  it("leads with the lockup: a two-clause descriptor, and a lead", () => {
    expect(Object.keys(homeContent.hero.lockup)).toEqual(["descriptor", "link"]);
    expect(homeContent.hero.lockup.descriptor).toContain(",");
    expect(homeContent.hero.lockup.descriptor).toContain(`${homeContent.hero.lockup.link.join(" ")}.`);
    expect("heading" in homeContent.hero).toBe(false);
    expect(nonEmpty(homeContent.hero.lead)).toBe(true);
  });

  it("carries the tagline in its title, and keeps the founder clause out of the description", () => {
    expect(homeContent.meta.title).toContain(`${BRAND.name}: ${BRAND.tagline}`);
    // With the founder clause, the description would pass the search length
    // the first test holds it to.
    const [, founder = ""] = homeContent.hero.lockup.descriptor.split(", ");
    expect(nonEmpty(founder)).toBe(true);
    expect(homeContent.meta.description).not.toContain(founder.replace(/\.$/, ""));
  });

  it("says what Caretook is for in at most three sentences and 200 characters", () => {
    const { lead } = homeContent.hero;
    expect(lead).toMatch(/^[A-Z][^.!?]*\.( [A-Z][^.!?]*\.){0,2}$/);
    expect(lead.length).toBeLessThanOrEqual(200);
  });

  it("offers three calls to action: the waitlist, the demo, then an access code", () => {
    expect(homeContent.hero.primary.href).toBe(MARKETING_LINKS.waitlist);
    for (const { hero } of [homeContent, homeContentEs]) {
      expect(hero.secondary.href).toBe(MARKETING_LINKS.demo);
      expect(hero.tertiary.href).toBe(MARKETING_LINKS.join);
    }
    // The waitlist link's hash is what opens the dialog.
    expect(MARKETING_LINKS.waitlist).toBe(`/#${homeContent.waitlist.id}`);
  });

  const sections = [
    homeContent.app,
    homeContent.jot,
    homeContent.tour,
    homeContent.promise,
    homeContent.price,
    homeContent.waitlist,
  ];

  it("gives every section a unique id and a heading", () => {
    const ids = sections.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of sections) {
      expect(s.id).toMatch(/^[a-z][a-z-]*$/);
      expect(nonEmpty(s.heading)).toBe(true);
    }
  });

  it("looks inside the app at the same views in both languages, each with words and its own picture", () => {
    const views = homeContent.tour.views.map((v) => ({ id: v.id, picture: v.image.name }));
    expect(new Set(views.map((v) => v.picture)).size).toBe(views.length);
    expect(homeContentEs.tour.views.map((v) => ({ id: v.id, picture: v.image.name }))).toEqual(views);
    for (const view of [...homeContent.tour.views, ...homeContentEs.tour.views]) {
      expect(nonEmpty(view.label) && view.body.length > 0 && view.body.every(nonEmpty), view.id).toBe(true);
    }
  });

  it("tours the phone's bottom bar: its items in its order, Jot in the middle, under its names", () => {
    const bar = GROUP_SECTIONS.map(({ id, label }) => ({ id, label }));
    const middle = Math.ceil(bar.length / 2);
    const jot = { id: "jot", label: "Jot" };
    const items = [...bar.slice(0, middle), jot, ...bar.slice(middle)];
    expect(homeContent.tour.views.map(({ id, label }) => ({ id, label }))).toEqual(items);
  });

  it("says what Caretook is for, mentioning medication, and nothing as coming", () => {
    expect(homeContent.hero.lead).toMatch(/medication/);
    expect(homeContent.hero.lead).not.toMatch(/\bsoon\b/i);
  });

  it("keeps the privacy promise in both languages: ads, trackers, selling, AI training, a copy and deletion", () => {
    const points = {
      en: [/ads/i, /trackers/i, /sell/i, /train AI/i, /download a copy/i, /delete/i],
      es: [/anuncios/i, /rastreadores/i, /vendemos/i, /entrenar IA/i, /descarga una copia/i, /bórralo/i],
    };
    for (const [language, content] of [
      ["en", homeContent],
      ["es", homeContentEs],
    ] as const) {
      const { id, heading, body, policy } = content.promise;
      expect(id).toBe("privacy-promise");
      expect(nonEmpty(heading) && nonEmpty(policy)).toBe(true);
      for (const point of points[language]) expect(body, `${language}: ${point}`).toMatch(point);
    }
  });

  it("labels every waitlist field and thanks the visitor", () => {
    const { email, optional, firstName, caringFor, heardFrom, submit, sending, thanks } =
      homeContent.waitlist.form;
    for (const field of [email, firstName, caringFor, heardFrom]) expect(nonEmpty(field.label)).toBe(true);
    expect(nonEmpty(caringFor.none) && nonEmpty(submit) && nonEmpty(sending)).toBe(true);
    expect(nonEmpty(thanks.heading) && nonEmpty(thanks.body)).toBe(true);
    expect(nonEmpty(optional) && nonEmpty(homeContent.waitlist.close)).toBe(true);
  });
});
