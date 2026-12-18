import { Inline } from "../sections/LegalPage";
import { Horizon } from "../sections/Horizon";
import { CONTAINER, OPENING, H1, H3, SECTION } from "../sections/look";
import type { DemoPrivacyContent } from "./demoContent";

/**
 * The demo build's privacy page: short, so it has none of `LegalPage`'s
 * summaries, formal text or contents list, only its look and its links.
 */
export function DemoPrivacy({ content }: { content: DemoPrivacyContent }) {
  return (
    <article aria-labelledby="page-heading">
      <header className={OPENING}>
        <div className={`${CONTAINER} pt-8 pb-3 sm:pt-12`}>
          <div className="mx-auto max-w-3xl">
            <h1 id="page-heading" className={H1}>
              {content.heading}
            </h1>
          </div>
        </div>
        <Horizon />
      </header>
      <div className={`${CONTAINER} ${SECTION}`}>
        <div className="mx-auto max-w-3xl space-y-8 leading-relaxed">
          {content.intro.map((p) => (
            <p key={p}>{p}</p>
          ))}
          {content.sections.map((s) => (
            <section key={s.id} aria-labelledby={s.id} className="space-y-3">
              <h2 id={s.id} className={`scroll-mt-20 ${H3}`}>
                {s.heading}
              </h2>
              {s.body.map((p) => (
                <p key={p}>
                  <Inline text={p} />
                </p>
              ))}
            </section>
          ))}
          <p>
            <Inline text={content.closing} />
          </p>
        </div>
      </div>
    </article>
  );
}
