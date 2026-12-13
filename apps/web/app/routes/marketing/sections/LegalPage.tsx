import type { Language } from "@caretook/data/language";

import { Link } from "react-router";
import { Notice } from "~/components/ui/plain";

import { FRAME_WORDS } from "../layout/frameWords";
import { ENGLISH, MARKETING_PAGES, pagePath, type MarketingPageId } from "../site/pages";
import { CONTAINER, H1, H2, SECTION } from "./look";
import { fillWords, formatLegalDate, inlineParts, TOC_MIN_SECTIONS } from "./legal";
import type { LegalBlock, LegalPageContent } from "./legal";

/**
 * One legal page (privacy policy, terms, consumer health data notice): the
 * DRAFT banner, the "last updated" date, a table of contents for long pages,
 * and each section's plain-language summary above its formal text, with an
 * anchor link on every heading.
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
  return <h3 className="pt-2 text-lg font-semibold text-base-content">{block.subheading}</h3>;
}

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
  // Only the legal texts bind the reader, so only their translations say the English one governs.
  const governed = language !== ENGLISH && MARKETING_PAGES.some((p) => p.id === id && p.area === "legal");
  return (
    // The site's container, with the text kept to a reading width inside it.
    <article aria-labelledby="page-heading" className={`${CONTAINER} ${SECTION}`}>
      <div
        className={
          toc
            ? "mx-auto max-w-3xl min-[1100px]:grid min-[1100px]:max-w-[67rem] min-[1100px]:grid-cols-[16rem_minmax(0,1fr)] min-[1100px]:gap-12"
            : "mx-auto max-w-3xl"
        }
      >
        {toc && (
          <nav
            aria-labelledby="toc-heading"
            className="sticky top-24 hidden max-h-[calc(100vh-7rem)] self-start overflow-y-auto min-[1100px]:block"
          >
            <h2 id="toc-heading" className="font-semibold">
              {onThisPage}
            </h2>
            <TocList content={content} />
          </nav>
        )}
        <div className="min-w-0">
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
          <div className="mt-6 space-y-4 leading-relaxed">
            {content.intro.map((p) => (
              <p key={p}>
                <Inline text={p} />
              </p>
            ))}
          </div>

          {toc && (
            <details className="mt-10 rounded-box bg-base-200 p-5 min-[1100px]:hidden sm:p-6">
              <summary className="cursor-pointer font-semibold">{onThisPage}</summary>
              <TocList content={content} />
            </details>
          )}

          {content.sections.map((s) => (
            <section key={s.id} aria-labelledby={s.id} className="mt-12">
              <h2 id={s.id} className={`scroll-mt-20 ${H2}`}>
                {s.heading}
                <Link
                  to={`#${s.id}`}
                  className="ml-2 rounded-field font-normal text-base-content/50 no-underline hover:text-primary-ink focus-visible:text-primary-ink"
                  aria-label={fillWords(words.sectionLink, { heading: s.heading })}
                  data-anchor
                >
                  #
                </Link>
              </h2>
              <div className="mt-4 rounded-box border-l-4 border-primary bg-primary/5 p-4 sm:p-5">
                <p className="text-sm font-semibold tracking-wide text-primary-ink uppercase">
                  {words.inPlainWords}
                </p>
                <p className="mt-1 leading-relaxed">
                  <Inline text={s.summary} />
                </p>
              </div>
              <div className="mt-5 space-y-4 text-base leading-relaxed text-base-content/85">
                {s.formal.map((block, i) => (
                  <Block key={i} block={block} />
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </article>
  );
}
