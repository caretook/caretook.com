import type { ShowcaseContent } from "../sections/types";
import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { Link } from "react-router";
import { useRef, useState } from "react";
import { foundersPath, pagePath } from "../site/pages";
import { content } from "../about/content";
import { contentEs } from "../about/content.es";
import { content as features } from "../features/content";
import { contentEs as featuresEs } from "../features/content.es";
import { Screenshot } from "../sections/PageSections";
import { CtaLink, Hero } from "../sections/Sections";
import { metaLanguage, useSiteLanguage } from "../site/language";
import { marketingMeta, organizationJsonLd, pageMeta, siteUrlFrom } from "../site/meta";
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
  const story = (language === "es" ? contentEs : content).sections.find((s) => s.id === "who");
  const sections = (language === "es" ? featuresEs : features).groups.flatMap<ShowcaseContent>(
    (group) => group.sections,
  );
  const imageFor = (id: string) => sections.find((section) => section.id === id)?.image;
  const [active, setActive] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const tour = words.compact;
  function choose(index: number) {
    const el = track.current;
    if (!el) return;
    el.scrollTo({
      left: el.clientWidth * index,
      behavior: Math.abs(active - index) > 1 ? "instant" : "auto",
    });
  }
  const shots = [
    words.gallery.shots[0],
    imageFor("medications"),
    imageFor("planner"),
    words.gallery.shots[2],
  ];
  return (
    <>
      <Hero content={words.hero} />
      <section className="glimpse" id="see-it" aria-labelledby="glimpse-title">
        <h2 id="glimpse-title">{tour.title}</h2>
        <div className="switches" role="group" aria-labelledby="glimpse-title">
          {tour.views.map((item, i) => (
            <button
              key={item.label}
              type="button"
              aria-pressed={i === active}
              aria-controls="product-views"
              onClick={() => choose(i)}
              onKeyDown={(event) => {
                const next =
                  event.key === "ArrowRight"
                    ? i + 1
                    : event.key === "ArrowLeft"
                      ? i - 1
                      : event.key === "Home"
                        ? 0
                        : event.key === "End"
                          ? tour.views.length - 1
                          : null;
                if (next === null) return;
                event.preventDefault();
                const index = (next + tour.views.length) % tour.views.length;
                event.currentTarget.parentElement
                  ?.querySelectorAll("button")
                  [index]?.focus({ preventScroll: true });
                choose(index);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
        <p className="desktop-description" aria-live="polite">
          {tour.views[active]?.body}
        </p>
        <div
          className="product-track"
          ref={track}
          id="product-views"
          onScroll={(event) => {
            const el = event.currentTarget;
            if (el.clientWidth)
              setActive(Math.max(0, Math.min(shots.length - 1, Math.round(el.scrollLeft / el.clientWidth))));
          }}
        >
          {tour.views.map((item, i) => {
            const shot = shots[i];
            return (
              <div className="product-panel" key={item.label} aria-hidden={active !== i}>
                <p>{item.body}</p>
                {shot && (
                  <div className="sample">
                    <Screenshot image={shot} expanded />
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <Link to={pagePath("features", language)}>{tour.all} →</Link>
      </section>
      <section className="confidence" id={words.promise.id}>
        <div>
          {story && (
            <aside>
              <blockquote>{story.paragraphs[0]}</blockquote>
              <Link to={foundersPath(language)}>{story.heading} →</Link>
            </aside>
          )}
          <div>
            <h2>{words.promise.heading}</h2>
            <p>{tour.privacy}</p>
            <Link to={pagePath("privacy", language)}>{tour.policy} →</Link>
          </div>
        </div>
      </section>
      <section className="closing">
        <div id={words.price.id}>
          <h2>{words.price.heading}</h2>
          <p>{words.price.body}</p>
        </div>
        <CtaLink cta={words.hero.primary} variant="primary" />
      </section>
    </>
  );
}
