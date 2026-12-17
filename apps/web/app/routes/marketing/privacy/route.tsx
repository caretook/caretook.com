import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { LegalPage } from "../sections/LegalPage";
import { metaLanguage, useSiteLanguage } from "../site/language";
import { marketingMeta, pageMeta, siteUrlFrom } from "../site/meta";
import { content } from "./content";
import { contentEs } from "./content.es";
import { DemoPrivacy } from "./DemoPrivacy";
import { demoContent, type DemoPrivacyContent } from "./demoContent";
import { demoContentEs } from "./demoContent.es";

/** The page in each language; the route (`/privacy` or `/es/privacy`) says which. */
const CONTENT: Record<Language, typeof contentEs> = { en: content, es: contentEs };

/** The demo build's own short page, in each language. */
const DEMO_CONTENT: Record<Language, DemoPrivacyContent> = { en: demoContent, es: demoContentEs };

export function meta({ matches }: Route.MetaArgs) {
  const language = metaLanguage(matches);
  return marketingMeta({
    ...(import.meta.env.DEMO_BUILD ? DEMO_CONTENT : CONTENT)[language].meta,
    ...pageMeta("privacy", language),
    siteUrl: siteUrlFrom(matches),
  });
}

export default function Page() {
  const language = useSiteLanguage();
  // `DEMO_BUILD` is a literal at build: each build holds only its own page.
  if (import.meta.env.DEMO_BUILD) return <DemoPrivacy content={DEMO_CONTENT[language]} />;
  return <LegalPage id="privacy" content={CONTENT[language]} language={language} />;
}
