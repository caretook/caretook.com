import "./features.css";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { tour } from "./tour";
import type { ShowcaseGroupContent, ShowcaseContent } from "../sections/types";
import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { FRAME_WORDS } from "../layout/frameWords";
import { PageIntro, Screenshot } from "../sections/PageSections";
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

function FeatureText({ item }: { item: ShowcaseContent }) {
  return (
    <div className="feature-text relative">
      <h3 className="sr-only">{item.heading}</h3>
      {item.paragraphs.map((text) => (
        <p key={text}>{text}</p>
      ))}
    </div>
  );
}

function FeatureGroup({ group, position }: { group: ShowcaseGroupContent; position: number }) {
  const words = tour[useSiteLanguage()][position];
  const location = useLocation();
  const [active, setActive] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const current = group.sections[active];
  const count = group.sections.length;
  function choose(index: number) {
    const el = track.current;
    if (!el) return;
    el.scrollTo({
      left: el.clientWidth * index,
      behavior: Math.abs(active - index) > 1 ? "instant" : "auto",
    });
  }
  useEffect(() => {
    const id = location.hash.slice(1);
    const index = group.sections.findIndex((item) => item.id === id || item.alsoAt?.includes(id));
    if (index >= 0) {
      const el = track.current;
      el?.scrollTo({ left: el.clientWidth * index, behavior: "instant" });
    }
  }, [location, group]);
  useEffect(() => {
    const row = controls.current;
    const button = row?.children[active];
    if (row && button && row.scrollWidth > row.clientWidth) {
      row.scrollLeft +=
        button.getBoundingClientRect().left -
        row.getBoundingClientRect().left +
        (button.clientWidth - row.clientWidth) / 2;
    }
  }, [active]);
  return (
    <section className="feature-group" id={group.id} aria-labelledby={group.id + "-heading"}>
      {group.sections
        .flatMap((item) => [item.id, ...(item.alsoAt ?? [])])
        .map((id) => (
          <span className="feature-anchor" key={id} id={id} />
        ))}
      <div className="feature-inner">
        <div className="feature-copy">
          <h2 id={group.id + "-heading"}>{group.heading}</h2>
          <p className="feature-lead">{count === 1 ? current?.paragraphs.join(" ") : words?.intro}</p>
          {count > 1 && (
            <div className="switches" ref={controls} role="group" aria-labelledby={group.id + "-heading"}>
              {group.sections.map((item, i) => (
                <button
                  key={item.id}
                  type="button"
                  aria-controls={group.id + "-views"}
                  aria-pressed={i === active}
                  onClick={() => choose(i)}
                  onKeyDown={(e) => {
                    const next =
                      e.key === "ArrowRight"
                        ? i + 1
                        : e.key === "ArrowLeft"
                          ? i - 1
                          : e.key === "Home"
                            ? 0
                            : e.key === "End"
                              ? count - 1
                              : null;
                    if (next === null) return;
                    e.preventDefault();
                    const index = (next + count) % count;
                    controls.current?.querySelectorAll("button")[index]?.focus({ preventScroll: true });
                    choose(index);
                  }}
                >
                  {words?.labels[i] ?? item.heading}
                </button>
              ))}
            </div>
          )}
          <div className="feature-description" aria-live="polite">
            {count > 1 && current && <FeatureText item={current} />}
          </div>
        </div>
        <div
          className="product-track"
          ref={track}
          id={group.id + "-views"}
          onScroll={(event) => {
            const el = event.currentTarget;
            if (el.clientWidth)
              setActive(Math.max(0, Math.min(count - 1, Math.round(el.scrollLeft / el.clientWidth))));
          }}
        >
          {group.sections.map((item, i) => (
            <div className="product-panel" key={item.id} aria-hidden={active !== i}>
              {count > 1 && <FeatureText item={item} />}
              {item.image && (
                <div className="sample">
                  <Screenshot image={item.image} eager={position === 0 && i === 0} expanded />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function Features() {
  const language = useSiteLanguage();
  const words = CONTENT[language];
  const root = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  useEffect(() => {
    const groups = Array.from(root.current?.querySelectorAll(".feature-group") ?? []);
    function update() {
      let current = 0;
      groups.forEach((group, i) => {
        if (group.getBoundingClientRect().top <= Math.max(165, window.innerHeight * 0.38)) current = i;
      });
      setActive(current);
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  useEffect(() => {
    const el = nav.current?.firstElementChild;
    const link = el?.children[active];
    if (el && link && el.scrollWidth > el.clientWidth)
      el.scrollLeft +=
        link.getBoundingClientRect().left -
        el.getBoundingClientRect().left +
        (link.clientWidth - el.clientWidth) / 2;
  }, [active]);
  return (
    <div className="features-tour" ref={root}>
      <PageIntro content={words.intro} />
      <nav className="feature-nav" ref={nav} aria-label={FRAME_WORDS[language].sections.onThisPage}>
        <div>
          {words.groups.map((group, i) => (
            <Link key={group.id} to={"#" + group.id} aria-current={active === i ? "location" : undefined}>
              {group.heading}
            </Link>
          ))}
        </div>
      </nav>
      {words.groups.map((group, i) => (
        <FeatureGroup key={group.id} group={group} position={i} />
      ))}
      <CtaBand content={words.cta} tone="accent" />
    </div>
  );
}
