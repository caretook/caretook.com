import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { Link } from "react-router";
import { ProductTour } from "../sections/ProductTour";
import { CtaBand, FeatureGrid, Hero, PromiseSection, Steps } from "../sections/Sections";
import { metaLanguage, useSiteLanguage } from "../site/language";
import { marketingMeta, organizationJsonLd, pageMeta, siteUrlFrom } from "../site/meta";
import { pagePath } from "../site/pages";
import { homeContent } from "./content";
import { homeContentEs } from "./content.es";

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
  const language = useSiteLanguage();
  const words = CONTENT[language];
  return (
    <>
      <Hero content={words.hero} />
      <FeatureGrid content={words.helps} />
      <ProductTour
        id={words.tour.id}
        heading={words.tour.heading}
        views={words.tour.views}
        layout="home"
        footer={
          <Link
            to={pagePath("features", language)}
            className="inline-flex min-h-11 items-center text-base font-semibold text-primary-ink hover:underline min-[901px]:-mt-2"
          >
            {words.tour.all} →
          </Link>
        }
      />
      <Steps content={words.steps} />
      <PromiseSection content={words.promise} />
      <CtaBand content={words.price} />
    </>
  );
}
