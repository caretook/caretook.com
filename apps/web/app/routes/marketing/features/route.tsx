import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { FRAME_WORDS } from "../layout/frameWords";
import { JumpLinks, PageIntro, Showcase } from "../sections/PageSections";
import { CtaBand } from "../sections/Sections";
import { metaLanguage, useSiteLanguage } from "../site/language";
import { marketingMeta, pageMeta, siteUrlFrom } from "../site/meta";
import { content } from "./content";
import { contentEs } from "./content.es";

/** The page in each language; the route (`/features` or `/es/features`) says which. */
const CONTENT: Record<Language, typeof contentEs> = { en: content, es: contentEs };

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
      <JumpLinks items={words.showcases} words={FRAME_WORDS[language].sections} />
      {words.showcases.map((showcase, i) => (
        // The first screenshot is near the fold on wide screens: load it at once.
        // Blocks alternate sides and bands, the first set apart from the jump links.
        <Showcase
          key={showcase.id}
          content={showcase}
          flip={i % 2 === 1}
          band={i % 2 === 0 ? "alt" : "page"}
          eager={i === 0}
        />
      ))}
      <CtaBand content={words.cta} tone="accent" />
    </>
  );
}
