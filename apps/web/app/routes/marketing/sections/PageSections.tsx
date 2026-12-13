import { Link } from "react-router";
import { Notice } from "~/components/ui/plain";

import { FRAME_WORDS } from "../layout/frameWords";
import type { LayoutContent } from "../layout/content";
import { useSiteLanguage } from "../site/language";
import { screenshotFrame, screenshotSize, screenshotSources, type ScreenshotRef } from "../site/screenshots";
import { MarketingIcon } from "./icons";
import { Inline } from "./LegalPage";
import {
  BAND_ALT,
  BAND_PAGE,
  CARD,
  CONTAINER,
  H1,
  H2,
  H3,
  H3_SECTION,
  ICON_TILE,
  INTRO,
  LEAD,
  OPENING,
  SECTION,
} from "./look";
import type {
  FaqGroup,
  GalleryContent,
  PageIntroContent,
  ProseContent,
  ShowcaseContent,
  ShowcaseGroupContent,
} from "./types";

/**
 * Section components for the inner pages (features, FAQ, about), beside the
 * home page's in `Sections.tsx`. Each renders one shape from `types.ts`; width,
 * bands, cards and heading sizes come from `look.ts`.
 */

/** A page's opening, with its only `h1`. */
export function PageIntro({ content }: { content: PageIntroContent }) {
  return (
    <section aria-labelledby="page-heading" className={OPENING}>
      <div className={`${CONTAINER} ${SECTION}`}>
        <h1 id="page-heading" className={`max-w-3xl ${H1}`}>
          {content.heading}
        </h1>
        <p className={`mt-5 max-w-2xl ${LEAD}`}>{content.lead}</p>
      </div>
    </section>
  );
}

/**
 * "On this page": a link to each block below. One row that scrolls sideways
 * on a phone, wrapping from `sm`. Hash `Link`s, not `<a href="#…">`, as on
 * the legal pages (marketing.md: a native hash jump confuses
 * `ScrollRestoration`).
 */
export function JumpLinks({
  items,
  words,
}: {
  items: { id: string; heading: string }[];
  /** The frame's words in the page's language (`FRAME_WORDS`). */
  words: LayoutContent["sections"];
}) {
  return (
    <nav aria-labelledby="jump-heading" className={`jump ${BAND_PAGE} border-b border-base-300`}>
      <div className={`${CONTAINER} py-6`}>
        <h2 id="jump-heading" className="text-sm font-semibold tracking-wide text-base-content/70 uppercase">
          {words.onThisPage}
        </h2>
        <ul className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          {items.map((item) => (
            <li key={item.id} className="shrink-0">
              <Link
                to={`#${item.id}`}
                className="inline-flex min-h-11 items-center rounded-full border border-base-300 bg-base-100 px-4 whitespace-nowrap hover:border-primary hover:text-primary-ink focus-visible:border-primary"
              >
                {item.heading}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}

/**
 * An app picture from the image host, in the theme the page shows, each at
 * 420 or 840 px for its frame. The first `<picture>` follows the device
 * (`prefers-color-scheme`); the second is its opposite, and app.css swaps
 * them when a stored theme (`data-theme`, set before paint) differs from the
 * device. CSS alone, so prerendered HTML picks right with no JavaScript and no
 * flash. The opposite is always lazy: hidden, it's never fetched. Lazy unless
 * `eager` (the first image on a page that shows it above the fold).
 *
 * A phone picture is a rounded card up to 300 px wide; a desktop picture sits
 * in a plain laptop: a dark bezel round the screen over a wider base (drawn,
 * so hidden from assistive tech), up to 560 px wide.
 */
export function Screenshot({
  image,
  eager = false,
  expanded = false,
  className = "",
}: {
  expanded?: boolean;
  image: ScreenshotRef;
  eager?: boolean;
  className?: string;
}) {
  const sources = screenshotSources(image.name, useSiteLanguage());
  const size = screenshotSize(image.name);
  const desktop = screenshotFrame(image.name) === "desktop";
  const sizes = expanded
    ? desktop
      ? "720px"
      : "(max-width: 460px) 96vw, 440px"
    : desktop
      ? DESKTOP_SIZES
      : PHONE_SIZES;
  const img = desktop
    ? "block h-auto w-full rounded-sm bg-base-100"
    : "h-auto w-full rounded-box border border-base-300 bg-base-100 shadow-lg";
  const pictures = (
    <>
      <picture data-shot="device">
        <source media="(prefers-color-scheme: dark)" srcSet={sources.dark} sizes={sizes} />
        <img
          src={sources.src}
          srcSet={sources.light}
          sizes={sizes}
          width={size.width}
          height={size.height}
          alt={image.alt}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          className={img}
        />
      </picture>
      <picture data-shot="opposite">
        <source media="(prefers-color-scheme: dark)" srcSet={sources.light} sizes={sizes} />
        {/* `src` serves only browsers without `srcset`. */}
        <img
          src={sources.src}
          srcSet={sources.dark}
          sizes={sizes}
          width={size.width}
          height={size.height}
          alt={image.alt}
          loading="lazy"
          decoding="async"
          className={img}
        />
      </picture>
    </>
  );
  return (
    <figure className={`mx-auto w-full ${desktop ? "max-w-[560px]" : "max-w-[300px]"} ${className}`}>
      {desktop && !expanded ? (
        <div data-frame="desktop">
          <div className="mx-[6%] rounded-t-xl bg-neutral p-[2%] pb-[3%] shadow-lg">{pictures}</div>
          <div aria-hidden="true" className="h-3 rounded-t-sm rounded-b-xl bg-base-300 shadow-md">
            <div className="mx-auto h-1.5 w-1/6 rounded-b-md bg-base-content/15" />
          </div>
        </div>
      ) : (
        pictures
      )}
      {image.caption && (
        <figcaption className="mt-3 text-center text-base text-base-content/70">{image.caption}</figcaption>
      )}
    </figure>
  );
}

/** A phone frame is at most 300 px wide, narrower only on the smallest phones. */
const PHONE_SIZES = "(max-width: 340px) 100vw, 300px";
/** A desktop screen is most of a 560 px laptop, or of the phone's width below it. */
const DESKTOP_SIZES = "(max-width: 600px) 90vw, 500px";

/**
 * One feature at length on its own band: text beside its
 * screenshot (alternating sides from `sm`; a desktop picture takes half the
 * row, a phone one a 300 px track). With no screenshot, its icon
 * stands large in the image's column instead (decorative, so hidden from
 * assistive tech; the phone keeps the small tile above the heading). Its
 * heading is an `h3`, inside a group.
 */
export function Showcase({
  content,
  flip = false,
  eager = false,
  band = "page",
}: {
  content: ShowcaseContent;
  flip?: boolean;
  eager?: boolean;
  band?: "page" | "alt";
}) {
  const aside = flip ? "sm:order-1" : "";
  // The text always takes the flexible track and a phone aside the 300px one, on either side.
  const tracks =
    content.image && screenshotFrame(content.image.name) === "desktop"
      ? "sm:grid-cols-2"
      : flip
        ? "sm:grid-cols-[300px_minmax(0,1fr)]"
        : "sm:grid-cols-[minmax(0,1fr)_300px]";
  return (
    <section
      id={content.id}
      aria-labelledby={`${content.id}-heading`}
      className={`${band === "alt" ? BAND_ALT : BAND_PAGE} scroll-mt-16`}
    >
      {content.alsoAt?.map((id) => (
        <span key={id} id={id} className="block scroll-mt-16" />
      ))}
      <div className={`${CONTAINER} ${SECTION} grid items-center gap-10 sm:gap-14 ${tracks}`}>
        <div className={flip ? "sm:order-2" : ""}>
          <span className={`${ICON_TILE} ${content.image ? "" : "sm:hidden"}`}>
            <MarketingIcon name={content.icon} className="size-6" />
          </span>
          <h3 id={`${content.id}-heading`} className={`mt-4 ${H3_SECTION}`}>
            {content.heading}
          </h3>
          {content.paragraphs.map((p) => (
            <p key={p} className={`mt-4 ${INTRO}`}>
              {p}
            </p>
          ))}
        </div>
        {content.image ? (
          <Screenshot image={content.image} eager={eager} className={aside} />
        ) : (
          <div
            aria-hidden="true"
            data-showcase-icon
            className={`${CARD} hidden aspect-square w-full items-center justify-center text-primary-ink sm:flex ${aside}`}
          >
            <span className="flex size-40 items-center justify-center rounded-full bg-primary/10">
              <MarketingIcon name={content.icon} className="size-20" />
            </span>
          </div>
        )}
      </div>
    </section>
  );
}

/** The band of the section at this place on the page, the first set apart from the jump links. */
const bandAt = (place: number) => (place % 2 === 0 ? "alt" : "page");

/**
 * A run of showcases, alternating sides and bands by each one's place on the
 * page: `start` is how many come before this run. The page's first screenshot
 * is near the fold on wide screens, so it loads at once.
 */
function ShowcaseList({ sections, start = 0 }: { sections: ShowcaseContent[]; start?: number }) {
  return sections.map((section, i) => {
    const place = start + i;
    return (
      <Showcase
        key={section.id}
        content={section}
        flip={place % 2 === 1}
        band={bandAt(place)}
        eager={place === 0}
      />
    );
  });
}

/**
 * Features that belong together: the group's `h2` on its first section's
 * band, then each section under an `h3`. `start` is how many sections come
 * before the group on the page.
 */
export function ShowcaseGroup({ content, start }: { content: ShowcaseGroupContent; start: number }) {
  const showImage = FRAME_WORDS[useSiteLanguage()].sections.viewScreenshot;
  return (
    <section id={content.id} aria-labelledby={`${content.id}-heading`} className="scroll-mt-16">
      <div className={bandAt(start) === "alt" ? BAND_ALT : BAND_PAGE}>
        <div className={`${CONTAINER} pt-16 sm:pt-24`}>
          <h2 id={`${content.id}-heading`} className={H2}>
            {content.heading}
          </h2>
        </div>
      </div>
      <div className="group-preview">
        <ShowcaseList sections={content.sections.slice(0, 1)} start={start} />
        {content.sections.length > 1 && (
          <div className={`${CONTAINER} supports`}>
            {content.sections.slice(1).map((s) => (
              <section id={s.id} key={s.id}>
                {s.alsoAt?.map((id) => (
                  <span key={id} id={id} />
                ))}
                <MarketingIcon name={s.icon} className="mb-4 size-6 text-primary-ink" />
                <h3 className={H3}>{s.heading}</h3>
                {s.paragraphs.map((p) => (
                  <p key={p} className="mt-2 leading-relaxed text-base-content/80">
                    {p}
                  </p>
                ))}
                {s.image && (
                  <details>
                    <summary>{showImage}</summary>
                    <Screenshot image={s.image} />
                  </details>
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/** A row of screenshots (three across from `sm`, scrolling sideways on phones). */
export function Gallery({ content }: { content: GalleryContent }) {
  return (
    <section id={content.id} aria-labelledby={`${content.id}-heading`} className={BAND_PAGE}>
      <div className={`${CONTAINER} ${SECTION}`}>
        <header className="max-w-2xl">
          <h2 id={`${content.id}-heading`} className={H2}>
            {content.heading}
          </h2>
          {content.intro && <p className={`mt-4 ${INTRO}`}>{content.intro}</p>}
        </header>
        <ul className="mt-10 grid gap-10 sm:grid-cols-3 sm:gap-6">
          {content.shots.map((shot) => (
            <li key={shot.name}>
              <Screenshot image={shot} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** A heading and paragraphs; placeholder copy is marked so it can't pass for final. */
export function Prose({ content, words }: { content: ProseContent; words: LayoutContent["sections"] }) {
  return (
    <section
      id={content.id}
      aria-labelledby={`${content.id}-heading`}
      className={`${CONTAINER} py-10 sm:py-12`}
    >
      <div className="max-w-2xl">
        <h2 id={`${content.id}-heading`} className={H2}>
          {content.heading}
          {content.placeholder && (
            <span className="badge badge-soft badge-warning ms-3 align-middle font-medium">
              {words.toBeWritten}
            </span>
          )}
        </h2>
        {content.paragraphs.map((p) => (
          <p key={p} className="mt-4 leading-relaxed text-base-content/80">
            {p}
          </p>
        ))}
        {content.subsections?.map((sub) => (
          <div key={sub.heading} className="mt-8">
            <h3 className={H3}>{sub.heading}</h3>
            {sub.label && <p className="text-sm text-base-content/60">{sub.label}</p>}
            {sub.paragraphs.map((p) => (
              <p key={p} className="mt-2 leading-relaxed text-base-content/80">
                {p}
              </p>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Keep every answer in the initial HTML alongside its FAQPage structured data.
 */
export function FaqList({ groups }: { groups: FaqGroup[] }) {
  const frame = FRAME_WORDS[useSiteLanguage()];
  const draftTitle = frame.legal.draftTitle;
  return (
    <>
      <div className={`${CONTAINER} questions`}>
        {groups.map((group) => (
          <section
            key={group.id}
            id={group.id}
            aria-labelledby={`${group.id}-heading`}
            className="scroll-mt-20 py-6"
          >
            <h2 id={`${group.id}-heading`} className={H2}>
              {group.heading}
            </h2>
            <div className="mt-6 max-w-3xl divide-y divide-base-300">
              {group.items.map((item) => (
                <details key={item.question} className="py-5" data-faq-item>
                  <summary>
                    <h3 className={H3}>{item.question}</h3>
                  </summary>
                  {item.draft ? (
                    <div role="note" data-draft className="mt-3">
                      <Notice tone="warning">
                        <strong>{draftTitle}</strong>
                      </Notice>
                    </div>
                  ) : null}
                  {item.answer.map((p) => (
                    <p key={p} className="mt-2 leading-relaxed text-base-content/80">
                      <Inline text={p} />
                    </p>
                  ))}
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
