import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BRAND } from "../../../components/brand/name";

import { content as about } from "../about/content";
import { contentEs as aboutEs } from "../about/content.es";
import * as aboutRoute from "../about/route";
import { content as contact } from "../contact/content";
import { content as faq } from "../faq/content";
import { content as features } from "../features/content";
import { homeContent } from "../home/content";
import { homeContentEs } from "../home/content.es";
import {
  DEFAULT_OG_IMAGES,
  DEFAULT_SITE_URL,
  marketingMeta,
  organizationJsonLd,
  pageMeta,
  pageTitle,
  resolveSiteUrl,
  siteUrlFrom,
  webSiteJsonLd,
} from "./meta";

type Tag = Record<string, unknown>;
const find = (tags: Tag[], key: string, value: string) => tags.find((t) => t[key] === value);
const content = (tags: Tag[], key: string, value: string) => find(tags, key, value)?.content;

describe("resolveSiteUrl", () => {
  it("uses APP_URL's origin, without a trailing slash or path", () => {
    expect(resolveSiteUrl("https://staging.caretook.com/")).toBe("https://staging.caretook.com");
    expect(resolveSiteUrl("http://localhost:6273/app")).toBe("http://localhost:6273");
  });

  it("falls back to caretook.com when unset or unusable", () => {
    expect(resolveSiteUrl(undefined)).toBe(DEFAULT_SITE_URL);
    expect(resolveSiteUrl("")).toBe(DEFAULT_SITE_URL);
    expect(resolveSiteUrl("not a url")).toBe(DEFAULT_SITE_URL);
    expect(resolveSiteUrl("javascript:alert(1)")).toBe(DEFAULT_SITE_URL);
  });
});

describe("siteUrlFrom", () => {
  it("finds the marketing layout's loader data among the matches", () => {
    const matches = [{ loaderData: undefined }, { loaderData: { siteUrl: "https://x.test" } }, undefined];
    expect(siteUrlFrom(matches)).toBe("https://x.test");
  });

  it("falls back when no match carries it", () => {
    expect(siteUrlFrom([{ loaderData: null }])).toBe(DEFAULT_SITE_URL);
  });
});

describe("pageTitle", () => {
  it("adds the site name unless the title has it", () => {
    expect(pageTitle("Features")).toBe("Features · Caretook");
    expect(pageTitle("Caretook: keep track")).toBe("Caretook: keep track");
  });

  it("opens home's with the name and tagline, then what Caretook is, and gives every other page its own name", () => {
    for (const { meta } of [homeContent, homeContentEs]) {
      expect(pageTitle(meta.title)).toBe(meta.title);
      const opening = `${BRAND.name}: ${BRAND.tagline} `;
      expect(meta.title.startsWith(opening)).toBe(true);
      expect(meta.title.length).toBeGreaterThan(opening.length);
    }
    for (const page of [features, faq, about, contact])
      expect(pageTitle(page.meta.title)).toBe(`${page.meta.title} · ${BRAND.name}`);
  });

  it("gives home, features, FAQ and About a description of a sane length, Caretook named in it or the title", () => {
    for (const page of [homeContent, features, faq, about]) {
      const { title, description } = page.meta;
      expect(`${title} ${description}`).toMatch(/caretook/i);
      expect(description.length).toBeGreaterThan(80);
      expect(description.length).toBeLessThanOrEqual(200);
      expect(description).not.toMatch(/care notebook/i);
    }
  });
});

describe.each([
  ["en", homeContent],
  ["es", homeContentEs],
] as const)("the share image (%s)", (language, home) => {
  const { name, tagline } = BRAND;
  const { descriptor } = home.hero.lockup;
  const image = DEFAULT_OG_IMAGES[language];
  const publicFile = (path: string) =>
    readFileSync(fileURLToPath(new URL(`../../../../public${path}`, import.meta.url)));

  it("has the lockup as its alt text", () => {
    expect(image.alt).toBe(`${name}. ${tagline} ${descriptor}`);
  });

  it("is drawn from an SVG source that says the same words", () => {
    const svg = publicFile(image.path.replace(/\.png$/, ".svg")).toString("utf8");
    const words = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
    // The descriptor is too long for one line: it's drawn as two, between the
    // tagline and the site's address.
    expect(words.slice(0, 2)).toEqual([name, tagline]);
    expect(words.slice(2, -1)).toHaveLength(2);
    expect(words.slice(2, -1).join(" ")).toBe(descriptor);
    expect(words.at(-1)).toBe("caretook.com");
    expect(svg).toContain(`viewBox="0 0 ${image.width} ${image.height}"`);
  });

  it("is a PNG of the size the tags give", () => {
    const png = publicFile(image.path);
    expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
    // The IHDR chunk: width then height, big-endian, from byte 16.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([image.width, image.height]);
  });
});

describe("marketingMeta", () => {
  const tags = marketingMeta({
    title: "Features",
    description: "What Caretook does.",
    path: "/features",
    siteUrl: "https://caretook.com",
  }) as Tag[];

  it("sets the title, description and canonical URL", () => {
    expect(find(tags, "title", "Features · Caretook")).toBeTruthy();
    expect(content(tags, "name", "description")).toBe("What Caretook does.");
    expect(tags.filter((t) => t.rel === "canonical")).toEqual([
      { tagName: "link", rel: "canonical", href: "https://caretook.com/features" },
    ]);
  });

  it("sets Open Graph tags, with the default share image as an absolute URL", () => {
    expect(content(tags, "property", "og:type")).toBe("website");
    expect(content(tags, "property", "og:site_name")).toBe("Caretook");
    expect(content(tags, "property", "og:title")).toBe("Features · Caretook");
    expect(content(tags, "property", "og:description")).toBe("What Caretook does.");
    expect(content(tags, "property", "og:url")).toBe("https://caretook.com/features");
    expect(content(tags, "property", "og:image")).toBe("https://caretook.com/og-default.png");
    expect(content(tags, "property", "og:image:width")).toBe("1200");
    expect(content(tags, "property", "og:image:height")).toBe("630");
    expect(content(tags, "property", "og:image:alt")).toBe(DEFAULT_OG_IMAGES.en.alt);
  });

  it("sets a large-image Twitter card", () => {
    expect(content(tags, "name", "twitter:card")).toBe("summary_large_image");
    expect(content(tags, "name", "twitter:title")).toBe("Features · Caretook");
    expect(content(tags, "name", "twitter:description")).toBe("What Caretook does.");
    expect(content(tags, "name", "twitter:image")).toBe("https://caretook.com/og-default.png");
  });

  it("gives a Spanish page the Spanish share image", () => {
    const spanish = marketingMeta({
      title: "t",
      description: "d",
      siteUrl: DEFAULT_SITE_URL,
      ...pageMeta("about", "es"),
    }) as Tag[];
    for (const [key, name] of [
      ["property", "og:image"],
      ["name", "twitter:image"],
    ] as const) {
      expect(content(spanish, key, name)).toBe(`${DEFAULT_SITE_URL}${DEFAULT_OG_IMAGES.es.path}`);
      expect(content(spanish, key, `${name}:alt`)).toBe(DEFAULT_OG_IMAGES.es.alt);
    }
  });

  it("uses a page's own image, and emits JSON-LD", () => {
    const own = marketingMeta({
      title: "Home",
      description: "d",
      path: "/",
      siteUrl: "http://localhost:6273",
      image: { path: "/shots/timeline.webp", width: 840, height: 1800, alt: "The timeline" },
      jsonLd: [organizationJsonLd("http://localhost:6273"), webSiteJsonLd("http://localhost:6273")],
    }) as Tag[];
    expect(own.find((t) => t.rel === "canonical")?.href).toBe("http://localhost:6273/");
    expect(content(own, "property", "og:image")).toBe("http://localhost:6273/shots/timeline.webp");
    expect(content(own, "property", "og:image:alt")).toBe("The timeline");
    expect(own.filter((t) => "script:ld+json" in t)).toEqual([
      {
        "script:ld+json": {
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "Caretook",
          url: "http://localhost:6273/",
          logo: "http://localhost:6273/icons/icon-512.png",
        },
      },
      {
        "script:ld+json": {
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "Caretook",
          url: "http://localhost:6273/",
        },
      },
    ]);
  });

  it("emits each tag once", () => {
    const keys = tags.map((t) => JSON.stringify([t.title, t.name, t.property, t.rel]));
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("home's link card", () => {
  /** Every run of three words, lowercased, punctuation dropped. */
  const phrases = (text: string) => {
    const words = text.toLowerCase().match(/[\p{L}\p{N}'’]+/gu) ?? [];
    return new Set(words.slice(2).map((_, i) => words.slice(i, i + 3).join(" ")));
  };
  const shared = (a: string, b: string) => [...phrases(a)].filter((p) => phrases(b).has(p));
  const lockups = { en: homeContent.hero.lockup, es: homeContentEs.hero.lockup };

  for (const language of ["en", "es"] as const) {
    const words = language === "en" ? homeContent : homeContentEs;
    const tags = marketingMeta({
      ...words.meta,
      ...pageMeta("home", language),
      siteUrl: DEFAULT_SITE_URL,
    }) as Tag[];
    const ogTitle = String(content(tags, "property", "og:title"));
    const ogDescription = String(content(tags, "property", "og:description"));

    it(`(${language}) has its own title and description, apart from the search result's`, () => {
      expect(ogTitle).not.toBe(pageTitle(words.meta.title));
      expect(ogDescription).not.toBe(words.meta.description);
      expect(ogTitle).not.toBe("undefined");
      expect(ogDescription).not.toBe("undefined");
      expect(content(tags, "name", "twitter:title")).toBe(ogTitle);
      expect(content(tags, "name", "twitter:description")).toBe(ogDescription);
    });

    it(`(${language}) says nothing twice: not between its title and description, nor the share image's words`, () => {
      expect(shared(ogTitle, ogDescription)).toEqual([]);
      const image = [DEFAULT_OG_IMAGES[language].alt, BRAND.tagline, lockups[language].descriptor].join(" ");
      for (const text of [ogTitle, ogDescription]) {
        expect(text).not.toContain(BRAND.tagline);
        expect(shared(text, image)).toEqual([]);
      }
    });
  }
});

describe("a page's languages in its head", () => {
  const siteUrl = "https://caretook.com";
  const head = (page: Parameters<typeof pageMeta>[0], language: "en" | "es") =>
    marketingMeta({ title: "t", description: "d", siteUrl, ...pageMeta(page, language) }) as Tag[];
  const alternates = (tags: Tag[]) =>
    Object.fromEntries(
      tags.filter((t) => t.rel === "alternate").map((t) => [String(t.hrefLang), t.href] as const),
    );
  const canonical = (tags: Tag[]) => tags.filter((t) => t.rel === "canonical").map((t) => t.href);

  it("gives a page with Spanish the en, es and x-default alternates, and its own canonical in each language", () => {
    const both = { en: `${siteUrl}/about`, es: `${siteUrl}/es/about`, "x-default": `${siteUrl}/about` };
    const english = head("about", "en");
    const spanish = head("about", "es");
    expect(alternates(english)).toEqual(both);
    expect(alternates(spanish)).toEqual(both);
    expect(canonical(english)).toEqual([`${siteUrl}/about`]);
    expect(canonical(spanish)).toEqual([`${siteUrl}/es/about`]);
    expect(content(spanish, "property", "og:url")).toBe(`${siteUrl}/es/about`);
    expect(content(english, "property", "og:locale")).toBe("en_US");
    expect(content(spanish, "property", "og:locale")).toBe("es_LA");
    expect(content(spanish, "property", "og:locale:alternate")).toBe("en_US");
  });

  it("gives a page in one language no alternates", () => {
    const tags = marketingMeta({
      title: "Notes",
      description: "A page with no translation.",
      path: "/notes",
      siteUrl,
      alternates: [{ language: "en", path: "/notes" }],
    });
    expect(alternates(tags)).toEqual({});
    expect(find(tags, "property", "og:locale:alternate")).toBeUndefined();
    expect(canonical(tags)).toEqual([`${siteUrl}/notes`]);
  });

  it("follows the route: About's /es/ route has the Spanish title and address", () => {
    const meta = (id: string) =>
      aboutRoute.meta({ matches: [{ id: "marketing", loaderData: { siteUrl } }, { id }] } as never) as Tag[];
    const spanish = meta("es/about");
    expect(find(spanish, "title", pageTitle(aboutEs.meta.title))).toBeTruthy();
    expect(canonical(spanish)).toEqual([`${siteUrl}/es/about`]);
    const english = meta("routes/marketing/about/route");
    expect(find(english, "title", pageTitle(about.meta.title))).toBeTruthy();
    expect(canonical(english)).toEqual([`${siteUrl}/about`]);
  });
});
