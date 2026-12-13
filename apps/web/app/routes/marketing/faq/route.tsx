import "./faq.css";
import { Search, X } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { pagePath } from "../site/pages";
import { CONTAINER } from "../sections/look";
import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import type { FaqItem } from "../sections/types";
import { FaqList } from "../sections/PageSections";
import { metaLanguage, useSiteLanguage } from "../site/language";
import { faqPageJsonLd, marketingMeta, pageMeta, siteUrlFrom } from "../site/meta";
import { content, faqItems } from "./content";
import { contentEs, faqItemsEs } from "./content.es";

/** The page in each language; the route (`/faq` or `/es/faq`) says which. */
const CONTENT: Record<Language, { page: typeof contentEs; items: FaqItem[] }> = {
  en: { page: content, items: faqItems },
  es: { page: contentEs, items: faqItemsEs },
};

export function meta({ matches }: Route.MetaArgs) {
  const language = metaLanguage(matches);
  return marketingMeta({
    ...CONTENT[language].page.meta,
    ...pageMeta("faq", language),
    siteUrl: siteUrlFrom(matches),
    jsonLd: [faqPageJsonLd(CONTENT[language].items)],
  });
}

function normalize(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[’']/g, "").trim();
}

export default function Faq() {
  const language = useSiteLanguage();
  const { page } = CONTENT[language];
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  const groups = page.groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const body = normalize([group.heading, item.question, ...item.answer].join(" "));
        return terms.every((term) => body.includes(term));
      }),
    }))
    .filter((group) => group.items.length);
  const count = groups.reduce((n, group) => n + group.items.length, 0);
  const tools = page.tools;
  function clear() {
    setQuery("");
    input.current?.focus();
  }
  return (
    <div className="faq">
      <section className="faq-opening" aria-labelledby="page-heading">
        <div className={CONTAINER}>
          <div>
            <h1 id="page-heading">{page.intro.heading}</h1>
            <p>
              {tools.help} <Link to={pagePath("contact", language)}>{tools.contact} →</Link>
            </p>
          </div>
          <div className="faq-search" role="search">
            <Search aria-hidden="true" size={20} />
            <input
              ref={input}
              type="search"
              autoComplete="off"
              aria-label={tools.search}
              placeholder={tools.search}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button aria-label={tools.clear} type="button" onClick={clear}>
                <X size={19} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </section>
      <div role="status" className={CONTAINER}>
        {terms.length > 0 && (
          <p className="faq-status">
            {count ? (
              <>
                {tools.matches} ({count})
              </>
            ) : (
              tools.empty
            )}{" "}
            <button type="button" className="link" onClick={clear}>
              {tools.clear}
            </button>
          </p>
        )}
      </div>
      <FaqList groups={groups} />
    </div>
  );
}
