import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { EyeOff, HeartHandshake, Server, Users } from "lucide-react";
import { data, Link } from "react-router";
import { Button } from "~/components/ui/plain";
import { BAND_ACCENT, CONTAINER, H1, H2, H3, SECTION, SERIF } from "../sections/look";
import {
  CTA_ON_ACCENT,
  HERO_COLUMNS,
  HERO_LEAD,
  HERO_NOTE,
  HERO_SECOND,
  HeroGround,
} from "../sections/Sections";
import { metaLanguage, useSiteLanguage } from "../site/language";
import { foundersPath } from "../site/pages";
import { marketingMeta, pageMeta, siteUrlFrom } from "../site/meta";
import { readSupportLink, supportLinkFor, useSupportLink } from "../site/support";
import { content } from "./content";
import { contentEs } from "./content.es";

/** The page in each language; the route (`/support` or `/es/support`) says which. */
const CONTENT: Record<Language, typeof contentEs> = { en: content, es: contentEs };

/** The page is there only with a support link; without one it is the site's 404. */
export const supportPage = (link: string | null) => {
  if (!link) throw data("Not found", { status: 404 });
  return null;
};

// The link the build saw, as the layout's loader reads it: at runtime on Vercel SUPPORT_PAYMENT_LINK is unset.
export const loader = () => supportPage(readSupportLink(import.meta.env.BUILD_SUPPORT_LINK));

export function meta({ matches }: Route.MetaArgs) {
  const language = metaLanguage(matches);
  return marketingMeta({
    ...CONTENT[language].meta,
    ...pageMeta("support", language),
    siteUrl: siteUrlFrom(matches),
  });
}

/** The link to the rest of the founders' story: Home's look for the same link. */
const MORE = "mt-4 inline-block min-h-11 py-2 text-base font-semibold text-primary-ink hover:underline";

/** One icon per thing a gift does, in `does.items`' order. */
const DOES_ICONS = [Server, Users, EyeOff];

/** The page's one action, in its opening and its closing band: Stripe's page, sent no referrer. */
function GiveButton({
  link,
  label,
  variant,
  className,
}: {
  link: string;
  label: string;
  variant?: "primary";
  className?: string;
}) {
  return (
    <Button
      href={supportLinkFor(link, useSiteLanguage())}
      rel="noreferrer noopener"
      size="lg"
      variant={variant}
      icon={HeartHandshake}
      className={className}
    >
      {label}
    </Button>
  );
}

/**
 * Fundraising told as a story, in shapes of its own (the user's word: not About's layout again).
 * The opening is Home's hero (its ground, lines and two columns) with the ask; then a note
 * from the founders on paper, signed, beside what a gift does; and last the accent band with the
 * ask, Stripe's note and the gift's terms in one small line under its button. The button also
 * closes the opening. With no support link the page is a 404 (`supportPage`).
 */
export default function Page() {
  const language = useSiteLanguage();
  const { hero, letter, does, give } = CONTENT[language];
  const link = useSupportLink();
  return (
    <>
      <HeroGround labelledBy="page-heading" scene="support">
        <div className={HERO_COLUMNS}>
          <div className="min-w-0">
            <h1 id="page-heading" className={`max-w-3xl ${H1} lg:!text-[3.4rem]`}>
              {hero.heading}
            </h1>
          </div>
          <div className={HERO_SECOND}>
            <p className={HERO_LEAD}>{hero.lead}</p>
            <p className={HERO_NOTE}>{hero.note}</p>
            {link && (
              <div className="mt-8 min-[980px]:mt-6">
                <GiveButton link={link} label={give.button} variant="primary" />
              </div>
            )}
          </div>
        </div>
      </HeroGround>
      <div
        className={`${CONTAINER} ${SECTION} grid items-start gap-10 min-[901px]:grid-cols-[3fr_2fr] min-[901px]:gap-16`}
      >
        <section
          id={letter.id}
          aria-labelledby={`${letter.id}-heading`}
          className="scroll-mt-20 rounded-3xl border border-(--line) bg-(--cream) p-6 sm:p-10"
        >
          <h2
            id={`${letter.id}-heading`}
            className="mb-4 text-base font-semibold tracking-wide text-primary-ink"
          >
            {letter.heading}
          </h2>
          <div className="text-[1.06rem] leading-[1.7] text-pretty min-[761px]:text-[1.12rem]">
            {letter.paragraphs.map((p, i) => (
              <p key={p} className={i > 0 ? "mt-4" : ""}>
                {p}
              </p>
            ))}
            <p className={`${SERIF} mt-6 text-xl leading-normal min-[761px]:text-2xl`}>{letter.closing}</p>
            <p className={`${SERIF} mt-5 text-xl`} data-signature>
              {letter.signature}
            </p>
          </div>
          <Link to={foundersPath(language)} className={MORE}>
            {letter.more}
          </Link>
        </section>
        <section
          id={does.id}
          aria-labelledby={`${does.id}-heading`}
          className="scroll-mt-20 min-[901px]:pt-10"
        >
          <h2 id={`${does.id}-heading`} className="text-2xl leading-tight font-bold tracking-tight">
            {does.heading}
          </h2>
          <ul className="mt-6 space-y-6" data-does>
            {does.items.map((item, i) => {
              const Icon = DOES_ICONS[i] ?? HeartHandshake;
              return (
                <li key={item.heading} className="flex gap-4">
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-(--wash) text-primary-ink">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className={H3}>{item.heading}</h3>
                    <p className="mt-1 text-base leading-relaxed text-base-content/80">{item.body}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
      {link && (
        <section
          id={give.id}
          aria-labelledby={`${give.id}-heading`}
          className={`scroll-mt-20 ${BAND_ACCENT}`}
        >
          <div className={`${CONTAINER} ${SECTION}`}>
            <h2 id={`${give.id}-heading`} className={`max-w-3xl ${H2}`}>
              {give.heading}
            </h2>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed">{give.body}</p>
            <div className="mt-8">
              <GiveButton link={link} label={give.button} className={CTA_ON_ACCENT} />
            </div>
            <p className="mt-5 max-w-2xl text-base" data-small-print>
              {give.note} {give.terms}
            </p>
          </div>
        </section>
      )}
    </>
  );
}
