import { useContext } from "react";
import { OpenWaitlist } from "../layout/waitlist";
import { Screenshot } from "./PageSections";
import type { ScreenshotRef } from "../site/screenshots";
import type { ButtonVariant } from "~/components/ui/plain";

import { Link } from "react-router";
import { FullLogo } from "~/components/brand";
import { Button } from "~/components/ui/plain";
import { useSiteLanguage } from "../site/language";
import { pagePath, foundersPath, MARKETING_LINKS } from "../site/pages";
import { MarketingIcon } from "./icons";
import {
  BAND_ACCENT,
  BAND_ALT,
  BAND_PAGE,
  CONTAINER,
  H1,
  H2,
  H3,
  ICON_TILE,
  INTRO,
  LEAD,
  OPENING,
  SECTION,
  TITLE_ROW,
} from "./look";
import type {
  Cta,
  CtaBandContent,
  FeatureGridContent,
  HeroContent,
  PromiseContent,
  StepsContent,
} from "./types";

/**
 * The marketing site's section components: each renders one shape from
 * `types.ts`, so pages are a list of sections filled from their content module.
 */

/**
 * A call to action. `/join` belongs to another part of the site (access
 * codes), so it loads as a document; everything else navigates in place.
 */
export function CtaLink({
  cta,
  variant,
  className,
}: {
  cta: Cta;
  variant?: ButtonVariant;
  className?: string;
}) {
  const openWaitlist = useContext(OpenWaitlist);
  const look = { variant, size: "lg", className } as const;
  if (openWaitlist && cta.href.endsWith("#waitlist"))
    return (
      <Button {...look} type="button" aria-haspopup="dialog" onClick={openWaitlist}>
        {cta.label}
      </Button>
    );
  return cta.href.startsWith(MARKETING_LINKS.join) ? (
    <Button {...look} href={cta.href}>
      {cta.label}
    </Button>
  ) : (
    <Button {...look} to={cta.href}>
      {cta.label}
    </Button>
  );
}

/** On the accent band, a call to action stands on the page's colour. */
export const CTA_ON_ACCENT = "bg-base-100 text-base-content";

/** Both hero buttons share one row from 360 px up: smaller on a phone, never wrapping their label. */
const HERO_CTA = "whitespace-nowrap max-sm:h-11 max-sm:min-h-0 max-sm:px-3 max-sm:text-sm";

/**
 * The descriptor: its closing words (`link`, less the full stop) link to the founders' story, the link
 * broken between its two lines from `sm` up (a phone wraps it where it falls).
 * The one link in running text with no underline, the user's choice (B-1972): don't copy it elsewhere.
 */
function Descriptor({ text, link }: { text: string; link: readonly [string, string] }) {
  const language = useSiteLanguage();
  const [first, second] = link;
  const words = `${first} ${second}`;
  const at = text.lastIndexOf(words);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <Link to={foundersPath(language)} className="link text-primary-ink no-underline">
        {first} <br className="max-sm:hidden" />
        {second}
      </Link>
      {text.slice(at + words.length)}
    </>
  );
}

export function Hero({ content }: { content: HeroContent }) {
  return (
    <section aria-labelledby="hero-heading" className={`hero-preview ${OPENING}`}>
      <div className={`${CONTAINER} ${SECTION}`}>
        <svg
          className="hero-lines"
          aria-hidden="true"
          viewBox="0 0 1440 420"
          preserveAspectRatio="none"
          fill="none"
          stroke="currentColor"
        >
          {Array.from({ length: 7 }, (_, i) => (
            <path
              key={i}
              d={`M -30 ${302 + i * 17} C 360 ${615 - i * 12} 620 ${185 + i * 52} 1040 ${379 + i * 10} S 1470 ${188 - i * 31} 1520 ${153 - i * 34}`}
            />
          ))}
        </svg>
        <div className="hero-copy">
          <div className="min-w-0">
            {content.lockup ? (
              <>
                <h1 id="hero-heading" data-lockup>
                  <FullLogo size="hero" />
                </h1>
                <p
                  className="mt-6 max-w-2xl text-xl font-semibold text-balance sm:text-2xl"
                  data-lockup-part="descriptor"
                >
                  <Descriptor text={content.lockup.descriptor} link={content.lockup.link} />
                </p>
              </>
            ) : (
              <h1 id="hero-heading" className={`max-w-3xl ${H1}`}>
                {content.heading}
              </h1>
            )}
          </div>
          <div className="hero-intro">
            <p className={`mt-5 max-w-2xl ${LEAD}`}>{content.lead}</p>

            <div className="mt-8 flex flex-wrap gap-3">
              <CtaLink cta={content.primary} variant="primary" className={HERO_CTA} />
              {content.secondary && <CtaLink cta={content.secondary} variant="ghost" className={HERO_CTA} />}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function SectionHeading({ id, heading, intro }: { id: string; heading: string; intro?: string }) {
  return (
    <header className="max-w-2xl">
      <h2 id={`${id}-heading`} className={H2}>
        {heading}
      </h2>
      {intro && <p className={`mt-4 ${INTRO}`}>{intro}</p>}
    </header>
  );
}

export function FeatureGrid({
  content,
  shots,
}: {
  content: FeatureGridContent;
  shots?: Record<string, ScreenshotRef | undefined>;
}) {
  const language = useSiteLanguage();
  const targets: Record<string, string> = {
    quickEntry: "quick-entry",
    notes: "notes-together",
    print: "booklet",
  };
  return (
    <section id={content.id} aria-labelledby={`${content.id}-heading`} className={BAND_PAGE}>
      <div className={`${CONTAINER} ${SECTION}`}>
        <SectionHeading id={content.id} heading={content.heading} intro={content.intro} />
        <div className="tour">
          {content.items.map((item, i) => {
            const shot = shots?.[item.icon];
            return (
              <div className="chapter" key={item.icon}>
                <article>
                  <div className="chapter-number">
                    <MarketingIcon name={item.icon} className="size-6" />
                    {String(i + 1).padStart(2, "0")} / {String(content.items.length).padStart(2, "0")}
                  </div>
                  <h3>
                    <Link to={pagePath("features", language) + "#" + (targets[item.icon] ?? item.icon)}>
                      {item.title} <span aria-hidden="true">↗</span>
                    </Link>
                  </h3>
                  <p>{item.body}</p>
                </article>
                {shot && (
                  <div className="screen">
                    <Screenshot image={shot} expanded />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function Steps({ content }: { content: StepsContent }) {
  return (
    <section id={content.id} aria-labelledby={`${content.id}-heading`} className={BAND_ALT}>
      <div className={`${CONTAINER} ${SECTION}`}>
        <SectionHeading id={content.id} heading={content.heading} intro={content.intro} />
        <ol className="mt-10 grid gap-8 lg:grid-cols-3">
          {content.items.map((step, i) => (
            <li key={step.title}>
              {/* Two title lines high where the last title wraps, so the three columns line up. */}
              <div className={`${TITLE_ROW} lg:max-xl:min-h-14`}>
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-lg font-semibold text-primary-content"
                >
                  {i + 1}
                </span>
                <h3 className={H3}>{step.title}</h3>
              </div>
              <p className="mt-3 leading-relaxed text-base-content/80">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function PromiseSection({ content }: { content: PromiseContent }) {
  return (
    <section id={content.id} aria-labelledby={`${content.id}-heading`} className={BAND_PAGE}>
      <div className={`${CONTAINER} ${SECTION}`}>
        <SectionHeading id={content.id} heading={content.heading} intro={content.lead} />
        <ul className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {content.items.map((item) => (
            <li key={item.title} className="flex gap-4">
              <span className={`shrink-0 ${ICON_TILE}`}>
                <MarketingIcon name={item.icon} className="size-6" />
              </span>
              <div>
                <h3 className="text-lg font-semibold">{item.title}</h3>
                <p className="mt-1 leading-relaxed text-base-content/80">{item.body}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function CtaBand({ content, tone = "plain" }: { content: CtaBandContent; tone?: "plain" | "accent" }) {
  const accent = tone === "accent";
  return (
    <section
      id={content.id}
      aria-labelledby={`${content.id}-heading`}
      className={`scroll-mt-20 ${accent ? BAND_ACCENT : BAND_ALT}`}
    >
      <div className={`${CONTAINER} ${SECTION}`}>
        <h2 id={`${content.id}-heading`} className={`max-w-3xl ${H2}`}>
          {content.heading}
        </h2>
        <p className={`mt-4 max-w-2xl text-lg leading-relaxed ${accent ? "" : "text-base-content/80"}`}>
          {content.body}
        </p>
        {content.note && (
          <p className={`mt-5 font-semibold ${accent ? "" : "text-primary-ink"}`} data-note>
            {content.note}
          </p>
        )}
        {content.actions.length > 0 && (
          <div className="mt-8 flex flex-wrap gap-3">
            {content.actions.map((cta) => (
              <CtaLink
                key={cta.href}
                cta={cta}
                variant={accent ? undefined : "primary"}
                className={accent ? CTA_ON_ACCENT : undefined}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
