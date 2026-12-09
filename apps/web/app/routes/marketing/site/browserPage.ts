import { parseLanguage } from "@caretook/data/language";

import { pageAt, pageLanguages, pagePath } from "./pages";

/** Search crawlers stay on the address they asked for (`/es/` pages, sitemap and `hreflang` keep working). */
const CRAWLER = /bot|crawl|spider|slurp/i;

/**
 * Where a public page should go for the browser's language, or null to stay.
 * The pages are prerendered files, so the client entry asks this before it
 * starts: a Spanish-first browser on `/about` goes to `/es/about`, an
 * English-first one on `/es/faq` to `/faq`. `es-MX` is Spanish. Null for an
 * address that isn't a site page, a browser with no language we speak, the
 * page's own language, a language the page isn't written in and a crawler.
 * Reads only the page list (no page content): the entry imports it.
 */
export function browserPage(
  path: string,
  languages: readonly string[] | null | undefined,
  userAgent: string | null | undefined,
): string | null {
  if (CRAWLER.test(userAgent ?? "")) return null;
  const here = pageAt(path);
  if (!here) return null;
  const wanted = (languages ?? []).map(parseLanguage).find((language) => language !== null);
  if (!wanted || wanted === here.language || !pageLanguages(here.id).includes(wanted)) return null;
  return pagePath(here.id, wanted);
}
