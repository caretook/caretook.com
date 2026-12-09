import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { LegalPage } from "../sections/LegalPage";
import { metaLanguage, useSiteLanguage } from "../site/language";
import { marketingMeta, pageMeta, siteUrlFrom } from "../site/meta";
import { content } from "./content";
import { contentEs } from "./content.es";

/** The page in each language; the route (`/health-data-privacy` or `/es/health-data-privacy`) says which. */
const CONTENT: Record<Language, typeof contentEs> = { en: content, es: contentEs };

export function meta({ matches }: Route.MetaArgs) {
  const language = metaLanguage(matches);
  return marketingMeta({
    ...CONTENT[language].meta,
    ...pageMeta("health-data-privacy", language),
    siteUrl: siteUrlFrom(matches),
  });
}

export default function Page() {
  const language = useSiteLanguage();
  return <LegalPage id="health-data-privacy" content={CONTENT[language]} language={language} />;
}
