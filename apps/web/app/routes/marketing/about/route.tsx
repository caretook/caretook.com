import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { FRAME_WORDS } from "../layout/frameWords";
import { PageIntro, Prose } from "../sections/PageSections";
import { CtaBand } from "../sections/Sections";
import { metaLanguage, useSiteLanguage } from "../site/language";
import { marketingMeta, pageMeta, siteUrlFrom } from "../site/meta";
import { content } from "./content";
import { contentEs } from "./content.es";

/** The page in each language; the route (`/about` or `/es/about`) says which. */
const CONTENT: Record<Language, typeof contentEs> = { en: content, es: contentEs };

export function meta({ matches }: Route.MetaArgs) {
  const language = metaLanguage(matches);
  return marketingMeta({
    ...CONTENT[language].meta,
    ...pageMeta("about", language),
    siteUrl: siteUrlFrom(matches),
  });
}

export default function About() {
  const language = useSiteLanguage();
  const words = CONTENT[language];
  return (
    <>
      <PageIntro content={words.intro} />
      {words.sections.map((section) => (
        <Prose key={section.id} content={section} words={FRAME_WORDS[language].sections} />
      ))}
      <CtaBand content={words.cta} tone="accent" />
    </>
  );
}
