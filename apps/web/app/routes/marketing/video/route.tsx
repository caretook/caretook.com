import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { Link } from "react-router";
import { homeContent } from "../home/content";
import { homeContentEs } from "../home/content.es";
import { JotFilm } from "../home/JotFilm";
import { CONTAINER } from "../sections/look";
import { metaLanguage, useSiteLanguage } from "../site/language";
import { marketingMeta, pageMeta, siteUrlFrom } from "../site/meta";
import { pagePath } from "../site/pages";
import { content } from "./content";
import { contentEs } from "./content.es";

/** The page in each language; the route (`/video` or `/es/video`) says which. */
const CONTENT: Record<Language, { page: typeof content; jot: typeof homeContentEs.jot }> = {
  en: { page: content, jot: homeContent.jot },
  es: { page: contentEs, jot: homeContentEs.jot },
};

export function meta({ matches }: Route.MetaArgs) {
  const language = metaLanguage(matches);
  const { page, jot } = CONTENT[language];
  return marketingMeta({
    ...page.meta,
    ...pageMeta("video", language),
    siteUrl: siteUrlFrom(matches),
    // The video's still on a wide card: the picture's words are the video's own, in English on both pages.
    image: { path: "/og-video.png", width: 1200, height: 630, alt: jot.film.stillAlt },
  });
}

/**
 * Home's video on a page of its own, which its Share button hands out; nothing on the site links here. The video
 * is as wide as Home's or as the screen's height lets it be, so that it, its Play and the row under it are whole
 * in the first screen.
 */
export default function Video() {
  const language = useSiteLanguage();
  const { page, jot } = CONTENT[language];
  return (
    <section aria-labelledby="video-heading" className="bg-(--cream)">
      <div
        className={`${CONTAINER} grid pt-4 pb-8 min-[901px]:grid-cols-2 min-[901px]:grid-rows-[1fr_1fr] min-[901px]:gap-x-16 min-[901px]:pt-6`}
      >
        <div className="min-[901px]:self-end">
          <h1
            id="video-heading"
            className="text-[1.75rem] leading-[1.12] font-[650] tracking-[-0.04em] text-balance min-[901px]:text-[3.5rem]"
          >
            {jot.heading}
          </h1>
          <p className="mt-2 text-base leading-normal text-pretty text-base-content/80 min-[901px]:mt-3 min-[901px]:text-xl min-[901px]:leading-relaxed">
            {jot.body[0]}
          </p>
        </div>
        <div className="mx-auto mt-4 w-full max-w-[max(18rem,min(27.5rem,calc((100svh-19rem)*0.8)))] min-[901px]:col-start-2 min-[901px]:row-span-2 min-[901px]:row-start-1 min-[901px]:mt-0 min-[901px]:max-w-[max(18rem,min(27.5rem,calc((100svh-10.5rem)*0.8)))]">
          <JotFilm content={jot.film} />
        </div>
        <p className="mt-2 text-center min-[901px]:mt-3 min-[901px]:text-start">
          <Link
            to={pagePath("home", language)}
            className="inline-block min-h-11 py-2 text-base font-semibold text-primary-ink hover:underline"
          >
            {page.more}
          </Link>
        </p>
      </div>
    </section>
  );
}
