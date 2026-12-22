import type { Language } from "@caretook/data/language";
import { Search, X } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router";
import type { Route } from "./+types/route";

import type { FaqGroup, FaqItem } from "../sections/types";
import { HELP_SITE } from "~/lib/app-shell/helpSite";
import { FaqList } from "../sections/PageSections";
import { inlineParts } from "../sections/legal";
import { Horizon } from "../sections/Horizon";
import { CONTAINER, OPENING } from "../sections/look";
import { pagePath } from "../site/pages";
import { metaLanguage, useSiteLanguage } from "../site/language";
import { faqPageJsonLd, marketingMeta, pageMeta, siteUrlFrom } from "../site/meta";
import { useSupportLink } from "../site/support";
import { content, faqItems } from "./content";
import { contentEs, faqItemsEs } from "./content.es";

/** The page in each language; the route (`/faq` or `/es/faq`) says which. */
const CONTENT: Record<Language, { page: typeof contentEs; items: FaqItem[] }> = {
  en: { page: content, items: faqItems },
  es: { page: contentEs, items: faqItemsEs },
};

/** The layout's support link, from `meta`'s `matches` as `siteUrlFrom` reads the site URL; `null` when there is none. */
function supportLinkFrom(matches: readonly ({ loaderData?: unknown } | undefined)[]): string | null {
  for (const match of matches) {
    const data = match?.loaderData as { supportLink?: unknown } | undefined;
    if (typeof data?.supportLink === "string") return data.supportLink;
  }
  return null;
}

/** A question as the site shows it: with a support link, its `support` paragraph follows the answer. */
const withSupport = (item: FaqItem, link: string | null): FaqItem =>
  link && item.support ? { ...item, answer: [...item.answer, item.support] } : item;

export function meta({ matches }: Route.MetaArgs) {
  const language = metaLanguage(matches);
  const link = supportLinkFrom(matches);
  return marketingMeta({
    ...CONTENT[language].page.meta,
    ...pageMeta("faq", language),
    siteUrl: siteUrlFrom(matches),
    jsonLd: [faqPageJsonLd(CONTENT[language].items.map((item) => withSupport(item, link)))],
  });
}

/** Lowercase, with no accents or apostrophes, so "Qué" finds "que" and "don't" finds "dont". */
function normalize(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[’']/g, "").trim();
}

/** Text as the page shows it: a link is its words, without its target. */
const shownText = (text: string) =>
  inlineParts(text)
    .map((part) => (typeof part === "string" ? part : part.text))
    .join("");

/** The words of a search, normalized. */
const searchTerms = (query: string) => normalize(query).split(/\s+/).filter(Boolean);

/** The groups' questions whose group heading, question or answer hold every word of `query`; a group with none left goes. */
export function matchFaq(groups: FaqGroup[], query: string): FaqGroup[] {
  const terms = searchTerms(query);
  if (!terms.length) return groups;
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const body = normalize([group.heading, item.question, ...item.answer.map(shownText)].join(" "));
        return terms.every((term) => body.includes(term));
      }),
    }))
    .filter((group) => group.items.length);
}

export default function Faq() {
  const language = useSiteLanguage();
  const { page } = CONTENT[language];
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const link = useSupportLink();
  const shownGroups = page.groups.map((group) => ({
    ...group,
    items: group.items.map((item) => withSupport(item, link)),
  }));
  const groups = matchFaq(shownGroups, query);
  const searching = searchTerms(query).length > 0;
  const count = groups.reduce((n, group) => n + group.items.length, 0);
  const tools = page.tools;
  function clear() {
    setQuery("");
    input.current?.focus();
  }
  return (
    <>
      <section aria-labelledby="page-heading" className={OPENING}>
        <div
          className={`${CONTAINER} grid items-center gap-[1.1rem] pt-7 pb-4 min-[901px]:gap-8 min-[901px]:grid-cols-[1.15fr_1fr] min-[901px]:pt-12`}
        >
          <div>
            <h1
              id="page-heading"
              className="text-[clamp(2rem,3.5vw,3rem)] leading-[1.1] font-bold tracking-[-0.045em]"
            >
              {page.intro.heading}
            </h1>
            <p className="mt-[0.85rem] text-[0.94rem] min-[901px]:text-base">
              {tools.help}{" "}
              <Link
                to={pagePath("contact", language)}
                className="font-semibold whitespace-nowrap text-primary-ink hover:underline"
              >
                {tools.contact} →
              </Link>
            </p>
            <p className="mt-1 text-[0.94rem] min-[901px]:text-base">
              {tools.howTo}{" "}
              <a href={HELP_SITE} className="font-semibold text-primary-ink hover:underline">
                {tools.helpSite}&nbsp;→
              </a>
            </p>
          </div>
          <div
            role="search"
            className="flex items-center gap-3 rounded-2xl border border-base-content/25 bg-base-100 pr-1.5 pl-4 shadow-[0_5px_16px_-8px_rgb(0_0_0/0.13)] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary"
          >
            <Search aria-hidden="true" size={20} className="shrink-0 text-primary-ink" />
            <input
              ref={input}
              type="search"
              autoComplete="off"
              aria-label={tools.search}
              placeholder={tools.search}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-12 w-full min-w-0 text-base outline-none placeholder:text-base-content/68 min-[901px]:h-14 [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                aria-label={tools.clear}
                type="button"
                onClick={clear}
                className="grid h-11 min-w-11 cursor-pointer place-items-center"
              >
                <X size={19} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        <Horizon scene="faq" />
      </section>
      <div role="status" className={CONTAINER}>
        {searching && (
          <p className="py-6">
            {count ? `${tools.matches} (${count})` : tools.empty}{" "}
            <button
              type="button"
              onClick={clear}
              className="ml-2.5 cursor-pointer font-semibold whitespace-nowrap text-primary-ink"
            >
              {tools.clear}
            </button>
          </p>
        )}
      </div>
      <FaqList groups={groups} />
    </>
  );
}
