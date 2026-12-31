import type { Language } from "@caretook/data/language";

import { Link } from "react-router";
import { Notice } from "~/components/ui/plain";

import { FRAME_WORDS } from "../layout/frameWords";
import { ENGLISH, MARKETING_PAGES, pagePath, type MarketingPageId } from "../site/pages";
import { Horizon } from "./Horizon";
import { CONTAINER, OPENING, H1, H2, SECTION } from "./look";
import { fillWords, formatLegalDate, inlineParts, TOC_MIN_SECTIONS } from "./legal";
import type { LegalBlock, LegalPageContent } from "./legal";

/**
 * One legal page (privacy policy, terms, consumer health data notice): the
 * DRAFT banner while it's one, the "last updated" date, a table of contents
 * for long pages, and each section's plain-language summary (when it has one) above its formal
 * text, with an anchor link on every heading.
 *
 * In-page links are React Router `Link`s, not plain `<a href="#…">`: a native
 * hash jump adds a history entry with no state, which `ScrollRestoration`
 * keys as "default" and then scrolls back to that key's stale saved position.
 */

export function Inline({ text }: { text: string }) {
  return (
    <>
      {inlineParts(text).map((part, i) =>
        typeof part === "string" ? (
          part
        ) : (
          <Link key={i} to={part.href} className="link">
            {part.text}
          </Link>
        ),
      )}
    </>
  );
}

function Block({ block }: { block: LegalBlock }) {
  if (typeof block === "string") {
    return (
      <p>
        <Inline text={block} />
      </p>
    );
  }
  if ("list" in block) {
    return (
      <ul className="list-disc space-y-1 pl-6">
        {block.list.map((item) => (
          <li key={item}>
            <Inline text={item} />
          </li>
        ))}
      </ul>
    );
  }
  if ("steps" in block) {
    return (
      <ol className="list-decimal space-y-1 pl-6">
        {block.steps.map((step) => (
          <li key={step}>
            <Inline text={step} />
          </li>
        ))}
      </ol>
    );
  }
  return <h3 className="pt-2 text-lg font-semibold text-base-content">{block.subheading}</h3>;
}

/** The contents' card, the same for the disclosure and the side column. */
const TOC_CARD = "rounded-[1.25rem] bg-(--wash) p-5 sm:p-6";

/** The contents list, drawn once in the disclosure and once in the side column. */
function TocList({ content }: { content: LegalPageContent }) {
  return (
    <ol className="mt-3 list-decimal space-y-1 pl-6 text-base">
      {content.sections.map((s) => (
        <li key={s.id}>
          <Link to={`#${s.id}`} className="link link-hover">
            {s.heading}
          </Link>
        </li>
      ))}
    </ol>
  );
}

export function LegalPage({
  id,
  content,
  language = ENGLISH,
}: {
  /** The page, so a translation can link to its English text. */
  id: MarketingPageId;
  content: LegalPageContent;
  /** The language the page's text is in (the address's). */
  language?: Language;
}) {
  const words = FRAME_WORDS[language].legal;
  const onThisPage = FRAME_WORDS[language].sections.onThisPage;
  const toc = content.sections.length >= TOC_MIN_SECTIONS;
  /** Something stands between the opening and the first section, which then keeps its distance. */
  const opened = toc || content.intro.length > 0;
  // Only the legal texts bind the reader, so only their translations say the English one governs.
  const governed = language !== ENGLISH && MARKETING_PAGES.some((p) => p.id === id && p.area === "legal");
  return (
    // The site's container, with the text kept to a reading width inside it.
    <article aria-labelledby="page-heading">
      <header className={OPENING}>
        <div className={`${CONTAINER} pt-8 pb-3 sm:pt-12`}>
          <div
            className={`mx-auto max-w-3xl ${toc ? "min-[1100px]:ms-0 min-[1100px]:max-w-[calc(100%-300px-3rem)]" : ""}`}
          >
            {governed && (
              <div role="note" data-governing className="mb-8">
                <Notice tone="info">
                  <Inline text={fillWords(words.governing, { path: pagePath(id) })} />
                </Notice>
              </div>
            )}
            {content.draft && (
              <div role="note" data-draft className="mb-8">
                <Notice tone="warning">
                  <strong>{words.draftTitle}</strong> {words.draftBody}
                </Notice>
              </div>
            )}
            <h1 id="page-heading" className={H1}>
              {content.heading}
            </h1>
            <p className="mt-3 text-base text-base-content/70" data-last-updated>
              {words.lastUpdated}{" "}
              <time dateTime={content.lastUpdated}>{formatLegalDate(content.lastUpdated, language)}</time>
            </p>
          </div>
        </div>
        <Horizon />
      </header>
      <div className={`${CONTAINER} ${SECTION}`}>
        <div
          className={`mx-auto max-w-3xl ${toc ? "min-[1100px]:grid min-[1100px]:max-w-none min-[1100px]:grid-cols-[minmax(0,1fr)_300px] min-[1100px]:gap-x-12" : ""}`}
        >
          <div className="min-w-0">
            <div className="space-y-4 leading-relaxed">
              {content.intro.map((p) => (
                <p key={p}>
                  <Inline text={p} />
                </p>
              ))}
            </div>

            {toc && (
              <details className={`group/toc mt-10 min-[1100px]:hidden ${TOC_CARD}`}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold text-primary-ink marker:hidden [&::-webkit-details-marker]:hidden after:text-[1.4rem] after:leading-none after:content-['+'] group-open/toc:after:content-['\2212']">
                  {onThisPage}
                </summary>
                <TocList content={content} />
              </details>
            )}
          </div>

          {/* Between the introduction and the sections, so the keyboard meets it there, as it does the disclosure. */}
          {toc && (
            <nav
              aria-labelledby="toc-heading"
              className={`sticky top-24 hidden max-h-[80vh] self-start overflow-y-auto min-[1100px]:col-start-2 min-[1100px]:row-span-2 min-[1100px]:row-start-1 min-[1100px]:block ${TOC_CARD}`}
            >
              <h2 id="toc-heading" className="font-semibold text-primary-ink">
                {onThisPage}
              </h2>
              <TocList content={content} />
            </nav>
          )}

          <div className="min-w-0 min-[1100px]:col-start-1">
            {content.sections.map((s, i) => (
              <section
                key={s.id}
                aria-labelledby={s.id}
                className={`${i === 0 && !opened ? "" : "mt-12"} ${s.callout ? "rounded-2xl bg-(--cream) p-6" : ""}`}
              >
                <h2 id={s.id} className={`scroll-mt-20 ${H2}`}>
                  {s.heading}
                  <Link
                    to={`#${s.id}`}
                    className="ml-2 rounded-field font-normal text-base-content/65 no-underline hover:text-primary-ink focus-visible:text-primary-ink"
                    aria-label={fillWords(words.sectionLink, { heading: s.heading })}
                    data-anchor
                  >
                    #
                  </Link>
                </h2>
                {s.summary && (
                  <div
                    className="mt-4 rounded-r-2xl border-l-4 border-primary bg-primary/5 p-4 sm:p-5"
                    data-summary
                  >
                    <p className="text-sm font-semibold tracking-wide text-primary-ink uppercase">
                      {words.inPlainWords}
                    </p>
                    <p className="mt-1 leading-relaxed">
                      <Inline text={s.summary} />
                    </p>
                  </div>
                )}
                <div className="mt-5 space-y-4 text-base leading-relaxed text-base-content/85">
                  {s.formal.map((block, i) => (
                    <Block key={i} block={block} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}
