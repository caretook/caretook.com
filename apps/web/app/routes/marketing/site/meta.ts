import type { MetaDescriptor } from "react-router";

import type { Language } from "@caretook/data/language";

import { inlineParts } from "../sections/legal";
import { ENGLISH, pageLanguages, pagePath, type MarketingPageId } from "./pages";

/**
 * SEO and share tags for marketing pages. Pure: the site URL comes from the
 * marketing layout's loader (`APP_URL` on the server, read at prerender).
 */
export const SITE_NAME = "Caretook";
export const DEFAULT_SITE_URL = "https://caretook.com";

/**
 * The default share image (1200×630) in each language, in `public/`: the lockup
 * (home's hero) in that language. Each PNG's source is the SVG beside it, rendered
 * by `node scripts/build/share-image.mjs`. Change the words in the SVG, here and in
 * home's content together, then render again.
 */
export const DEFAULT_OG_IMAGES: Record<
  Language,
  { path: string; width: number; height: number; alt: string }
> = {
  en: {
    path: "/og-default.png",
    width: 1200,
    height: 630,
    alt: "Caretook. Care, taken. A family care journal, made by caregivers who've been there.",
  },
  es: {
    path: "/og-default.es.png",
    width: 1200,
    height: 630,
    alt: "Caretook. Care, taken. Un diario de cuidado familiar, hecho por quienes ya lo han vivido.",
  },
};
/** The square logo, in `public/`. */
export const LOGO_PATH = "/icons/icon-512.png";

/** `APP_URL` → an origin with no trailing slash; anything unusable falls back to caretook.com. */
export function resolveSiteUrl(value: string | undefined): string {
  if (!value) return DEFAULT_SITE_URL;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return DEFAULT_SITE_URL;
    return url.origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

/** The marketing layout's loader data, found from any child's meta `matches`. */
export function siteUrlFrom(matches: readonly ({ loaderData?: unknown } | undefined)[]): string {
  for (const match of matches) {
    const data = match?.loaderData as { siteUrl?: unknown } | undefined;
    if (typeof data?.siteUrl === "string") return data.siteUrl;
  }
  return DEFAULT_SITE_URL;
}

export function absoluteUrl(siteUrl: string, path: string): string {
  return new URL(path, siteUrl + "/").toString();
}

/** "Features" → "Features · Caretook"; a title that already names Caretook (home's, which opens with the name and tagline) is kept. */
export function pageTitle(title: string): string {
  return title.includes(SITE_NAME) ? title : `${title} · ${SITE_NAME}`;
}

/** Open Graph's locale for each language (`es_LA`: the Latin American Spanish Open Graph knows). */
export const OG_LOCALES: Record<Language, string> = { en: "en_US", es: "es_LA" };

/** A page's address in one of its languages. */
export type PageAlternate = { language: Language; path: string };

export type MarketingMetaInput = {
  title: string;
  description: string;
  /** The page's address in the language shown: its canonical. */
  path: string;
  siteUrl: string;
  /** The language the page is shown in (English if not given). */
  language?: Language;
  /** The page's address in each language it's written in; with more than one, the `hreflang` links. */
  alternates?: readonly PageAlternate[];
  /** The link card's picture; else the default one in the page's language. */
  image?: { path: string; width: number; height: number; alt: string };
  /** The link card's own title and description (`PageMeta.share`); else the page's. */
  share?: { title: string; description: string };
  /** JSON-LD objects, each emitted as its own `<script type="application/ld+json">`. */
  jsonLd?: object[];
};

export function marketingMeta({
  title,
  description,
  path,
  siteUrl,
  language = ENGLISH,
  image = DEFAULT_OG_IMAGES[language],
  jsonLd = [],
  alternates = [],
  share,
}: MarketingMetaInput): MetaDescriptor[] {
  const fullTitle = pageTitle(title);
  const url = absoluteUrl(siteUrl, path);
  const imageUrl = absoluteUrl(siteUrl, image.path);
  const translated = alternates.length > 1;
  const english = alternates.find((a) => a.language === ENGLISH);
  const card = share ?? { title: fullTitle, description };
  return [
    { title: fullTitle },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: url },
    ...(translated
      ? [
          ...alternates.map((a) => ({
            tagName: "link",
            rel: "alternate",
            hrefLang: a.language,
            href: absoluteUrl(siteUrl, a.path),
          })),
          ...(english
            ? [
                {
                  tagName: "link",
                  rel: "alternate",
                  hrefLang: "x-default",
                  href: absoluteUrl(siteUrl, english.path),
                },
              ]
            : []),
        ]
      : []),
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:title", content: card.title },
    { property: "og:description", content: card.description },
    { property: "og:url", content: url },
    { property: "og:image", content: imageUrl },
    { property: "og:image:width", content: String(image.width) },
    { property: "og:image:height", content: String(image.height) },
    { property: "og:image:alt", content: image.alt },
    { property: "og:locale", content: OG_LOCALES[language] },
    ...(translated
      ? alternates
          .filter((a) => a.language !== language)
          .map((a) => ({ property: "og:locale:alternate", content: OG_LOCALES[a.language] }))
      : []),
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: card.title },
    { name: "twitter:description", content: card.description },
    { name: "twitter:image", content: imageUrl },
    { name: "twitter:image:alt", content: image.alt },
    ...jsonLd.map((data) => ({ "script:ld+json": data })),
  ];
}

/** A page's own address, language and alternates in `language`, for `marketingMeta`. */
export const pageMeta = (id: MarketingPageId, language: Language = ENGLISH) => ({
  path: pagePath(id, language),
  language,
  alternates: pageLanguages(id).map((lang) => ({ language: lang, path: pagePath(id, lang) })),
});

/** `Organization` structured data (home). */
export function organizationJsonLd(siteUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    url: absoluteUrl(siteUrl, "/"),
    logo: absoluteUrl(siteUrl, LOGO_PATH),
  };
}

/** `WebSite` structured data (the English home): the site name search engines show above a result. */
export function webSiteJsonLd(siteUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: absoluteUrl(siteUrl, "/"),
  };
}

/** A paragraph without link markup: each link's text in its place. */
const plainText = (paragraph: string) =>
  inlineParts(paragraph)
    .map((part) => (typeof part === "string" ? part : part.text))
    .join("");

/**
 * `FAQPage` structured data (the FAQ): the same questions and answers the page
 * shows, in order, links as their text. Paragraphs are joined with a blank line.
 */
export function faqPageJsonLd(items: readonly { question: string; answer: readonly string[] }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer.map(plainText).join("\n\n") },
    })),
  };
}
