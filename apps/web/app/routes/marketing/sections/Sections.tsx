import type { ReactNode } from "react";
import type { ButtonVariant } from "~/components/ui/plain";

import { Link } from "react-router";
import { FullLogo } from "~/components/brand";
import { Button, LINK } from "~/components/ui/plain";
import { buttonClass } from "~/components/ui/buttonClass";
import { useWaitlistLink } from "../layout/waitlistLink";
import { useSiteLanguage } from "../site/language";
import { foundersPath, MARKETING_LINKS } from "../site/pages";
import { BAND_ACCENT, BAND_ALT, CONTAINER, H1, H2, LEAD, SECTION } from "./look";
import type { Cta, CtaBandContent, HeroContent } from "./types";

/**
 * The marketing site's section components: each renders one shape from
 * `types.ts`, so pages are a list of sections filled from their content module.
 */

/**
 * A call to action. `/join` belongs to another part of the site (access
 * codes) and the demo is another site, so they load as documents; everything else navigates in place.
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
  const look = { variant, size: "lg", className } as const;
  const waitlist = useWaitlistLink(cta.href);
  if (cta.href.endsWith("#waitlist")) {
    return (
      <Link {...waitlist} className={`${buttonClass({ variant, size: "lg" })} ${className ?? ""}`}>
        {cta.label}
      </Link>
    );
  }
  return cta.href.startsWith(MARKETING_LINKS.join) || cta.href === MARKETING_LINKS.demo ? (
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

/**
 * A pair's buttons share a row where they fit and wrap where they don't, their labels too under 768 px
 * (a long Spanish one would push the page sideways at 360 px).
 */
const PAIR_CTA = "max-[768px]:whitespace-normal max-sm:h-11 max-sm:min-h-0 max-sm:px-[0.6rem] max-sm:text-sm";

/** Home's two buttons, in its hero and closing section: the main one filled, the second outlined. */
export function CtaPair({
  primary,
  secondary,
  className = "",
}: {
  primary: Cta;
  secondary?: Cta;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap gap-3 max-sm:gap-2 ${className}`}>
      <CtaLink cta={primary} variant="primary" className={PAIR_CTA} />
      {secondary && <CtaLink cta={secondary} variant="outlined" className={PAIR_CTA} />}
    </div>
  );
}

/** The hero's quietest call to action: a text link on its own line under the buttons, a full tap target high. */
const HERO_LINK = `mt-2 inline-flex min-h-11 items-center max-sm:text-sm ${LINK}`;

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

/** The hero's ground: a soft primary glow low on the left over a slant from the page tone to the wash and the cream. */
const HERO =
  "relative isolate overflow-clip bg-[image:radial-gradient(ellipse_at_16%_95%,color-mix(in_oklab,var(--color-primary)_11%,transparent),transparent_56%),linear-gradient(112deg,var(--color-base-100),var(--wash)_62%,var(--cream))]";

/** The lines drawn behind the hero: seven curves, kept at the foot of the section on a phone. */
const HERO_LINES = Array.from(
  { length: 7 },
  (_, i) =>
    `M -30 ${302 + i * 17} C 360 ${615 - i * 12} 620 ${185 + i * 52} 1040 ${379 + i * 10} S 1470 ${188 - i * 31} 1520 ${153 - i * 34}`,
);

/** The hero's ground and the lines drawn behind it (decorative), around a page's opening (Home, Support). */
export function HeroGround({ labelledBy, children }: { labelledBy: string; children: ReactNode }) {
  return (
    <section aria-labelledby={labelledBy} className={HERO}>
      <div className={`${CONTAINER} pt-8 pb-14 sm:pt-16 min-[901px]:pb-16`}>
        <svg
          className="pointer-events-none absolute inset-0 -z-10 size-full text-primary opacity-[0.13] max-[901px]:top-auto max-[901px]:h-[45%]"
          aria-hidden="true"
          viewBox="0 0 1440 420"
          preserveAspectRatio="none"
          fill="none"
          stroke="currentColor"
        >
          {HERO_LINES.map((d) => (
            <path key={d} d={d} />
          ))}
        </svg>
        {children}
      </div>
    </section>
  );
}

/** The hero's two columns from 980 px, and its second column, ruled off from the first. */
export const HERO_COLUMNS =
  "text-start min-[980px]:grid min-[980px]:grid-cols-2 min-[980px]:items-center min-[980px]:gap-16 min-[980px]:pt-10 min-[980px]:pb-14";
export const HERO_SECOND =
  "min-[980px]:border-s min-[980px]:border-primary/22 min-[980px]:ps-[clamp(1.75rem,3vw,3rem)]";
/** The hero's lead and the one bold line closing it. */
export const HERO_LEAD = `mt-5 max-w-2xl text-pretty ${LEAD} min-[980px]:mt-0 min-[980px]:leading-[1.65]`;
export const HERO_NOTE = "mt-4 max-w-2xl text-lg leading-relaxed font-semibold text-pretty sm:text-xl";

/**
 * The page's opening, left aligned: the lockup (or a heading) on the left and the lead with its buttons
 * on the right from 980 px, one column below. The line art is decorative.
 */
export function Hero({ content }: { content: HeroContent }) {
  return (
    <HeroGround labelledBy="hero-heading">
      <div className={HERO_COLUMNS}>
        <div className="min-w-0">
          {content.lockup ? (
            <>
              <h1 id="hero-heading" data-lockup>
                <FullLogo size="hero" />
              </h1>
              <p
                className="mt-6 max-w-2xl text-[clamp(1.35rem,2.2vw,1.85rem)] leading-[1.4] font-semibold sm:leading-[1.333] tracking-[-0.03em] text-balance"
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
        <div className={HERO_SECOND}>
          <p className={HERO_LEAD}>{content.lead}</p>
          {content.note && (
            <p className={HERO_NOTE} data-note>
              {content.note}
            </p>
          )}
          <CtaPair
            primary={content.primary}
            secondary={content.secondary}
            className="mt-8 min-[980px]:mt-6"
          />
          {content.tertiary && (
            <a href={content.tertiary.href} className={HERO_LINK}>
              {content.tertiary.label}
            </a>
          )}
        </div>
      </div>
    </HeroGround>
  );
}

export function CtaBand({ content, tone = "plain" }: { content: CtaBandContent; tone?: "plain" | "accent" }) {
  const accent = tone === "accent";
  // The demo's own pages never offer the demo.
  const actions = import.meta.env.DEMO_BUILD
    ? content.actions.filter((cta) => cta.href !== MARKETING_LINKS.demo)
    : content.actions;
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
        {actions.length > 0 && (
          <div className="mt-8 flex flex-wrap gap-3">
            {actions.map((cta) => (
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
