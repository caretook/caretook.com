import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import type { FaqItem } from "../sections/types";
import { FaqList, PageIntro } from "../sections/PageSections";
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

export default function Faq() {
  const { page } = CONTENT[useSiteLanguage()];
  return (
    <>
      <PageIntro content={page.intro} />
      <FaqList groups={page.groups} />
    </>
  );
}
