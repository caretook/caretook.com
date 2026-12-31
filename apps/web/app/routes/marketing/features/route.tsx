import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { Fragment } from "react";

import { AppBand } from "../home/AppBand";
import { FRAME_WORDS } from "../layout/frameWords";
import { PageIntro } from "../sections/PageSections";
import { ProductTour } from "../sections/ProductTour";
import { CtaBand } from "../sections/Sections";
import { metaLanguage, useSiteLanguage } from "../site/language";
import { marketingMeta, pageMeta, siteUrlFrom } from "../site/meta";
import type { ShowcaseContent, TourView, Translated } from "../sections/types";
import { content, type FeaturesContent } from "./content";
import { contentEs } from "./content.es";
import { GroupNav } from "./GroupNav";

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

/** A section as a view of its group's tour. */
const asView = (section: ShowcaseContent): TourView => ({
  id: section.id,
  label: section.label ?? section.heading,
  heading: section.heading,
  body: section.paragraphs,
  image: section.image,
  alsoAt: section.alsoAt,
});

/**
 * The features in groups, each a product tour of its sections, on alternating
 * sides and bands. A link to a group, a section or an old section's id lands
 * on the group, with that section's view open.
 */
export default function Features() {
  const language = useSiteLanguage();
  const words = CONTENT[language];
  return (
    <>
      <PageIntro content={words.intro} scene="features" />
      <GroupNav groups={words.groups} label={FRAME_WORDS[language].sections.onThisPage} />
      {words.groups.map((group, i) => (
        <Fragment key={group.id}>
          <ProductTour
            id={group.id}
            heading={group.heading}
            intro={group.intro}
            views={group.sections.map(asView)}
            layout="features"
            flip={i % 2 === 1}
            anchors
            eager={i === 0}
          />
          {group.id === "easy-entry" && <AppBand content={words.app} />}
        </Fragment>
      ))}
      <div className="[&>section>div]:py-12">
        <CtaBand content={words.cta} tone="accent" />
      </div>
    </>
  );
}
