import "./about.css";
import { Image as Photo } from "lucide-react";
import { CONTAINER } from "../sections/look";
import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { FRAME_WORDS } from "../layout/frameWords";
import { Prose } from "../sections/PageSections";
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
  const [why, beliefs, story, founders, thanks] = words.sections;
  const [opening, ...paragraphs] = story.paragraphs;
  const frame = FRAME_WORDS[language].sections;
  return (
    <div className="about-page">
      <header className="about-intro">
        <div className={CONTAINER}>
          <h1>{words.intro.heading}</h1>
          <p>{words.intro.lead}</p>
        </div>
      </header>
      <section className={CONTAINER} id={story.id} aria-labelledby="who-heading">
        <div className="story-opening">
          <div>
            <h2 id="who-heading">{story.heading}</h2>
            <p>{opening}</p>
          </div>
          <div className="fathers">
            {[words.fathers.tedder, words.fathers.bo].map((label) => (
              <figure key={label}>
                <div className="photo-space" role="img" aria-label={words.fathers.placeholder}>
                  <Photo size={32} strokeWidth={1.25} aria-hidden="true" />
                </div>
                <figcaption>{label}</figcaption>
              </figure>
            ))}
          </div>
        </div>
        <div className="story-body">
          {paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </section>
      <div className="principles">
        <div className={CONTAINER}>
          <Prose content={why} words={frame} />
          <Prose content={beliefs} words={frame} />
        </div>
      </div>
      <Prose content={founders} words={frame} />
      <Prose content={thanks} words={frame} />
      <CtaBand content={words.cta} tone="accent" />
    </div>
  );
}
