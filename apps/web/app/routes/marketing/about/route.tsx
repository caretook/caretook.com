import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { CONTAINER, H2, H3 } from "../sections/look";
import type { ProseContent } from "../sections/types";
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

type Section = ProseContent;

const SERIF = "font-[family-name:Georgia,serif] italic";
const TWO_UP = "grid gap-8 min-[901px]:grid-cols-2 min-[901px]:gap-16";
/** The smaller `h2` of the page's lower sections. */
const SMALL_H2 = `${H2} sm:text-[2rem]`;

/** A section's heading and paragraphs, in the lower sections' type. */
function Block({ section }: { section: Section }) {
  return (
    <section id={section.id} aria-labelledby={`${section.id}-heading`} className="scroll-mt-20">
      <h2 id={`${section.id}-heading`} className={SMALL_H2}>
        {section.heading}
      </h2>
      {section.paragraphs.map((p) => (
        <p key={p} className="mt-4 text-[1.05rem] leading-relaxed text-base-content/80">
          {p}
        </p>
      ))}
    </section>
  );
}

/** A person's card: name, role and what they bring. */
function Person({ person }: { person: NonNullable<Section["subsections"]>[number] }) {
  return (
    <div className="rounded-3xl bg-(--wash) p-5 min-[901px]:p-6">
      <h3 className={H3}>{person.heading}</h3>
      {person.label && <p className="text-sm text-base-content/60">{person.label}</p>}
      {person.paragraphs.map((p) => (
        <p key={p} className="mt-2 leading-relaxed text-base-content/80">
          {p}
        </p>
      ))}
    </div>
  );
}

export default function About() {
  const language = useSiteLanguage();
  const words = CONTENT[language];
  const byId = (id: string) => {
    const section = words.sections.find((s) => s.id === id);
    if (!section) throw new Error(`About has no ${id} section`);
    return section;
  };
  const [why, beliefs, story, founders, thanks] = [
    "why",
    "what-we-believe",
    "who",
    "who-we-are",
    "thanks",
  ].map(byId) as [Section, Section, Section, Section, Section];
  const [opening, ...paragraphs] = story.paragraphs;
  return (
    <>
      <header className="border-b border-(--line) bg-linear-115 from-(--wash) via-base-100 via-70% to-(--cream)">
        <div className={`${CONTAINER} ${TWO_UP} items-center py-6 min-[901px]:py-10`}>
          <h1 className="text-[clamp(2.25rem,4.3vw,3.5rem)] leading-[1.08] font-bold tracking-[-0.05em] text-balance">
            {words.intro.heading}
          </h1>
          <p className="text-base text-pretty min-[901px]:text-[1.15rem] min-[901px]:leading-snug">
            {words.intro.lead}
          </p>
        </div>
      </header>
      <section id={story.id} aria-labelledby={`${story.id}-heading`} className={`${CONTAINER} scroll-mt-20`}>
        <div className="py-8 min-[901px]:py-14">
          <h2
            id={`${story.id}-heading`}
            className="mb-2 text-base font-semibold tracking-wide text-primary-ink min-[901px]:mb-4"
          >
            {story.heading}
          </h2>
          <p
            className={`${SERIF} text-[clamp(1.7rem,3.1vw,2.55rem)] leading-[1.24] tracking-tight text-pretty`}
          >
            {opening}
          </p>
        </div>
        <div className="mx-auto max-w-2xl pb-9 text-[1.06rem] leading-[1.65] text-pretty min-[901px]:pb-14 min-[901px]:text-[1.16rem] min-[901px]:leading-[1.75]">
          {paragraphs.map((p, i) => (
            <p
              key={p}
              className={
                i === paragraphs.length - 1
                  ? `${SERIF} mt-8 border-s-[3px] border-primary ps-4 text-xl leading-normal min-[901px]:ps-6 min-[901px]:text-2xl`
                  : i > 0
                    ? "mt-5"
                    : ""
              }
            >
              {p}
            </p>
          ))}
        </div>
      </section>
      <div className="bg-(--cream)">
        <div className={`${CONTAINER} ${TWO_UP} items-start py-9 min-[901px]:py-13`}>
          <Block section={why} />
          <Block section={beliefs} />
        </div>
      </div>
      <section
        id={founders.id}
        aria-labelledby={`${founders.id}-heading`}
        className={`${CONTAINER} scroll-mt-20 py-10 min-[901px]:py-12`}
      >
        <h2 id={`${founders.id}-heading`} className={SMALL_H2}>
          {founders.heading}
        </h2>
        <div className="mt-5 grid gap-5 min-[901px]:grid-cols-2">
          {founders.subsections?.map((person) => (
            <Person key={person.heading} person={person} />
          ))}
        </div>
      </section>
      <section
        id={thanks.id}
        aria-labelledby={`${thanks.id}-heading`}
        className={`${CONTAINER} scroll-mt-20 pb-10 min-[901px]:pb-12`}
      >
        <div className="grid gap-6 border-t border-(--line) pt-8 min-[901px]:grid-cols-[1fr_2fr]">
          <h2 id={`${thanks.id}-heading`} className={SMALL_H2}>
            {thanks.heading}
          </h2>
          <div>
            {thanks.subsections?.map((person) => (
              <Person key={person.heading} person={person} />
            ))}
          </div>
        </div>
      </section>
      <CtaBand content={words.cta} tone="accent" />
    </>
  );
}
