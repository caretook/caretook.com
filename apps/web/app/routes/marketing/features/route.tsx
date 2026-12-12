import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { FRAME_WORDS } from "../layout/frameWords";
import { JumpLinks, PageIntro, ShowcaseGroup } from "../sections/PageSections";
import { CtaBand } from "../sections/Sections";
import { metaLanguage, useSiteLanguage } from "../site/language";
import { marketingMeta, pageMeta, siteUrlFrom } from "../site/meta";
import type { Translated } from "../sections/types";
import { content, type FeaturesContent } from "./content";
import { contentEs } from "./content.es";

/** The page in each language; the route (`/features` or `/es/features`) says which. */
const CONTENT: Record<Language, Translated<FeaturesContent>> = { en: content, es: contentEs };

export function meta({ matches }: Route.MetaArgs) {
  const language = metaLanguage(matches);
  return marketingMeta({
    ...CONTENT[language].meta,
    ...pageMeta("features", language),
    siteUrl: siteUrlFrom(matches),
  });
}

export default function Features() {
  const language = useSiteLanguage();
  const words = CONTENT[language];
  return (
    <>
      <PageIntro content={words.intro} />
      <JumpLinks items={words.groups} words={FRAME_WORDS[language].sections} />
      {words.groups.map((group, i) => (
        <ShowcaseGroup
          key={group.id}
          content={group}
          start={words.groups.slice(0, i).reduce((n, g) => n + g.sections.length, 0)}
        />
      ))}
      <CtaBand content={words.cta} tone="accent" />
    </>
  );
}
