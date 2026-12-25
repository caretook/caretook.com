import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { CirclePlay } from "lucide-react";
import { Link } from "react-router";
import { SERIF } from "../sections/look";
import { ProductTour } from "../sections/ProductTour";
import { CtaPair, Hero } from "../sections/Sections";
import { metaLanguage, useSiteLanguage } from "../site/language";
import { marketingMeta, organizationJsonLd, pageMeta, siteUrlFrom, webSiteJsonLd } from "../site/meta";
import { STORY_OPENING } from "../about/story";
import { ENGLISH, foundersPath, pagePath } from "../site/pages";
import { homeContent } from "./content";
import { homeContentEs } from "./content.es";
import { DemoStart } from "./DemoStart";

/** The page in each language; the route (`/` or `/es`) says which. */
const CONTENT: Record<Language, typeof homeContentEs> = { en: homeContent, es: homeContentEs };

export function meta({ matches }: Route.MetaArgs) {
  const siteUrl = siteUrlFrom(matches);
  const language = metaLanguage(matches);
  return marketingMeta({
    ...CONTENT[language].meta,
    ...pageMeta("home", language),
    siteUrl,
    // The site has one name and one root, so only the English home names it.
    jsonLd: [organizationJsonLd(siteUrl), ...(language === ENGLISH ? [webSiteJsonLd(siteUrl)] : [])],
  });
}

/** A link under a section's text. */
const MORE = "inline-block min-h-11 py-2 text-base font-semibold text-primary-ink hover:underline";
/** The size of a Home section's heading. */
const HEADING = "text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.12] font-[650] tracking-[-0.04em] text-balance";
/** A Home section's two columns from 901 px, one block below. */
const PAIR =
  "mx-auto max-w-6xl min-[901px]:grid min-[901px]:grid-cols-2 min-[901px]:items-center min-[901px]:gap-16";

/** The links to Home's old sections land here, at the top of the tour. */
const OLD_LINKS = ["what-it-helps-with", "how-it-works"];

/**
 * The demo's start page: its form posts here (nothing else on the home page does). Imported on a
 * submit: React Router preloads a route's action chunk and its static imports with the page.
 */
export async function clientAction(args: Route.ClientActionArgs) {
  const { demoStartAction } = await import("./DemoStart");
  return demoStartAction(args);
}

export default function Home() {
  // On the demo build the start page takes the home page's place. `DEMO_BUILD` is a literal at build
  // (isDemoBuild's rule), so every other build's home chunk holds none of the start page's code.
  return import.meta.env.DEMO_BUILD ? <DemoStart /> : <HomePage />;
}

/** Jot's words after its video, or above it up to 900 px: a marked place in the video's shape (4:5) until there is one. */
function JotVideo({ words, to }: { words: typeof homeContent.jot; to: string }) {
  return (
    <section id={words.id} aria-labelledby={`${words.id}-heading`} className="scroll-mt-16 bg-(--wash)">
      <div className={`${PAIR} px-4 py-9 sm:px-6 min-[901px]:py-14 lg:px-8`}>
        <div>
          <h2 id={`${words.id}-heading`} className={HEADING}>
            {words.heading}
          </h2>
          {words.body.map((text) => (
            <p key={text} className="mt-4 text-[1.06rem]/[1.5] text-pretty min-[901px]:text-[1.26rem]/[1.5]">
              {text}
            </p>
          ))}
          <Link to={to} className={`${MORE} mt-2`}>
            {words.more} →
          </Link>
        </div>
        <div
          data-video-place
          className="mx-auto grid aspect-4/5 w-full max-w-[440px] place-content-center justify-items-center gap-3 rounded-[2rem] border-2 border-dashed border-(--line) bg-base-100 p-6 text-center max-[901px]:mt-6 min-[901px]:order-first"
        >
          <CirclePlay aria-hidden className="size-16 text-primary-ink" strokeWidth={1.25} />
          <p className="font-semibold">{words.video}</p>
        </div>
      </div>
    </section>
  );
}

function HomePage() {
  const language = useSiteLanguage();
  const words = CONTENT[language];
  return (
    <>
      <Hero content={words.hero} />
      <div className="relative">
        {OLD_LINKS.map((id) => (
          <span key={id} id={id} className="absolute top-0 scroll-mt-16" />
        ))}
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
      </div>
      <JotVideo words={words.jot} to={`${pagePath("features", language)}#the-day`} />
      <section
        id={words.promise.id}
        aria-labelledby={`${words.promise.id}-heading`}
        className="scroll-mt-16 bg-(--cream)"
      >
        <div className={`${PAIR} min-[901px]:px-6 min-[901px]:py-14 min-[1024px]:px-8`}>
          <aside className="max-[901px]:px-4 max-[901px]:py-8 max-[901px]:sm:px-6">
            <blockquote className={`mb-4 ${SERIF} text-[clamp(1.5rem,2.5vw,2.15rem)]/[1.3]`}>
              {STORY_OPENING[language]}
            </blockquote>
            <Link to={foundersPath(language)} className={MORE}>
              {words.story.link} →
            </Link>
          </aside>
          <div className="max-[901px]:bg-(--wash) max-[901px]:px-4 max-[901px]:py-8 max-[901px]:sm:px-6">
            <h2 id={`${words.promise.id}-heading`} className={HEADING}>
              {words.promise.heading}
            </h2>
            <p className="my-4 leading-[1.6]">{words.promise.body}</p>
            <Link to={pagePath("privacy", language)} className={MORE}>
              {words.promise.policy} →
            </Link>
          </div>
        </div>
      </section>
      <section
        id={words.price.id}
        aria-labelledby={`${words.price.id}-heading`}
        className="mx-auto grid max-w-6xl scroll-mt-20 px-4 py-9 max-[901px]:sm:px-6 min-[901px]:grid-cols-2 min-[901px]:items-center min-[901px]:gap-16 min-[901px]:px-6 min-[901px]:py-14 min-[1024px]:px-8"
      >
        <div>
          <h2 id={`${words.price.id}-heading`} className={HEADING}>
            {words.price.heading}
          </h2>
          <p className="my-4 leading-[1.6] text-pretty">{words.price.body}</p>
        </div>
        <CtaPair
          primary={words.hero.primary}
          secondary={words.hero.secondary}
          className="justify-center justify-self-center"
        />
      </section>
    </>
  );
}
