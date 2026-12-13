import { Notice } from "~/components/ui/plain";

import { FRAME_WORDS } from "../layout/frameWords";
import type { LayoutContent } from "../layout/content";
import { useSiteLanguage } from "../site/language";
import { screenshotFrame, screenshotSize, screenshotSources, type ScreenshotRef } from "../site/screenshots";
import { Inline } from "./LegalPage";
import { CONTAINER, H2, H3, OPENING } from "./look";
import type { FaqGroup, PageIntroContent, ProseContent } from "./types";

/**
 * Section components for the inner pages (features, FAQ, about), beside the
 * home page's in `Sections.tsx`. Each renders one shape from `types.ts`; width,
 * bands, cards and heading sizes come from `look.ts`.
 */

/** A page's opening, with its only `h1`. */
export function PageIntro({ content }: { content: PageIntroContent }) {
  return (
    <section aria-labelledby="page-heading" className={OPENING}>
      <div className={`${CONTAINER} py-7 min-[901px]:py-10`}>
        <h1
          id="page-heading"
          className="max-w-[26ch] text-[clamp(2rem,3.5vw,3.25rem)] leading-[1.1] font-bold tracking-tight text-balance"
        >
          {content.heading}
        </h1>
        <p className="mt-4 max-w-[65ch] text-base/[1.5] text-base-content/80 min-[901px]:text-[1.12rem] min-[901px]:leading-relaxed">
          {content.lead}
        </p>
      </div>
    </section>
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
 * The picture stands alone, with no device drawn round it, as wide as
 * `className` says.
 */
export function Screenshot({
  image,
  eager = false,
  className = "",
}: {
  image: ScreenshotRef;
  eager?: boolean;
  className?: string;
}) {
  const sources = screenshotSources(image.name, useSiteLanguage());
  const size = screenshotSize(image.name);
  const [sizes, img] = FRAMES[screenshotFrame(image.name)];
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
  return <figure className={`mx-auto ${className}`}>{pictures}</figure>;
}

/** Each frame's `sizes` and its picture's look. */
const FRAMES = {
  phone: [
    "(max-width: 460px) 96vw, 440px",
    "h-auto w-full rounded-[1.3rem] border border-base-300 bg-base-100 shadow-[0_10px_26px_-12px_rgb(0_0_0/0.35)]",
  ],
  desktop: [
    "720px",
    "block h-auto w-full rounded-[0.35rem] bg-base-100 shadow-[0_10px_26px_-12px_rgb(0_0_0/0.35)]",
  ],
} as const;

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
 * The FAQ: groups of questions, each a native `details` (closed at first)
 * with its `h3` in the `summary`. Every answer is in the first render, so
 * what the page holds and its `FAQPage` JSON-LD are the same text.
 */
export function FaqList({ groups }: { groups: FaqGroup[] }) {
  const draftTitle = FRAME_WORDS[useSiteLanguage()].legal.draftTitle;
  return (
    <div className={CONTAINER}>
      {groups.map((group) => (
        <section
          key={group.id}
          id={group.id}
          aria-labelledby={`${group.id}-heading`}
          className="scroll-mt-20 border-[var(--line)] py-[1.4rem] not-first:border-t min-[901px]:grid min-[901px]:grid-cols-[minmax(0,1fr)_minmax(0,2.25fr)] min-[901px]:gap-8 min-[901px]:py-9"
        >
          <h2
            id={`${group.id}-heading`}
            className={`${H2} !text-[clamp(1.4rem,2vw,1.75rem)] !tracking-[-0.035em] max-[901px]:mb-1 min-[901px]:pt-[0.85rem]`}
          >
            {group.heading}
          </h2>
          <div className="divide-y divide-[var(--line)]">
            {group.items.map((item) => (
              <details key={item.question} className="group/faq" data-faq-item>
                <summary className="group/sum flex cursor-pointer list-none items-center justify-between gap-[0.6rem] py-[0.8rem] leading-[1.4] min-[901px]:gap-4 min-[901px]:py-[0.92rem] marker:hidden [&::-webkit-details-marker]:hidden after:grid after:size-[1.6rem] after:shrink-0 after:place-items-center after:rounded-full after:bg-[var(--wash)] after:text-[1.25rem] after:leading-none after:text-primary-ink after:content-['+'] group-open/faq:after:bg-primary group-open/faq:after:text-primary-content group-open/faq:after:content-['\2212']">
                  <h3 className="text-base font-[550] tracking-[-0.012em] group-hover/sum:text-primary-ink group-open/faq:text-primary-ink min-[901px]:text-[1.12rem]">
                    {item.question}
                  </h3>
                </summary>
                {item.draft ? (
                  <div role="note" data-draft className="mb-[0.8rem]">
                    <Notice tone="warning">
                      <strong>{draftTitle}</strong>
                    </Notice>
                  </div>
                ) : null}
                {item.answer.map((p) => (
                  <p
                    key={p}
                    className="mr-4 mb-[0.8rem] max-w-[65ch] text-base leading-[1.65] text-base-content/80 last:mb-[1.35rem] min-[901px]:text-[1.05rem]"
                  >
                    <Inline text={p} />
                  </p>
                ))}
              </details>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
