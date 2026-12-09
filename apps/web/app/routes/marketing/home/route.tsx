import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { Gallery } from "../sections/PageSections";
import { CtaBand, FeatureGrid, Hero, PromiseSection, Steps } from "../sections/Sections";
import { metaLanguage, useSiteLanguage } from "../site/language";
import { marketingMeta, organizationJsonLd, pageMeta, siteUrlFrom } from "../site/meta";
import { homeContent } from "./content";
import { homeContentEs } from "./content.es";
import { WaitlistBand } from "./WaitlistBand";

/** The page in each language; the route (`/` or `/es`) says which. */
const CONTENT: Record<Language, typeof homeContentEs> = { en: homeContent, es: homeContentEs };

export function meta({ matches }: Route.MetaArgs) {
  const siteUrl = siteUrlFrom(matches);
  const language = metaLanguage(matches);
  return marketingMeta({
    ...CONTENT[language].meta,
    ...pageMeta("home", language),
    siteUrl,
    jsonLd: [organizationJsonLd(siteUrl)],
  });
}

export default function Home() {
  const words = CONTENT[useSiteLanguage()];
  return (
    <>
      <Hero content={words.hero} />
      <FeatureGrid content={words.helps} />
      <Gallery content={words.gallery} />
      <Steps content={words.steps} />
      <PromiseSection content={words.promise} />
      <CtaBand content={words.price} />
      <WaitlistBand content={words.waitlist} />
    </>
  );
}
