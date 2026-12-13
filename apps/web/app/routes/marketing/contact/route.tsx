import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { BAND_ALT, CONTAINER, H1, H3, LEAD, SECTION } from "../sections/look";
import { metaLanguage, useSiteLanguage } from "../site/language";
import { marketingMeta, pageMeta, siteUrlFrom } from "../site/meta";
import { ContactForm } from "./ContactForm";
import { content } from "./content";
import { contentEs } from "./content.es";

/** The page in each language; the route (`/contact` or `/es/contact`) says which. */
const CONTENT: Record<Language, typeof contentEs> = { en: content, es: contentEs };

export function meta({ matches }: Route.MetaArgs) {
  const language = metaLanguage(matches);
  return marketingMeta({
    ...CONTENT[language].meta,
    ...pageMeta("contact", language),
    siteUrl: siteUrlFrom(matches),
  });
}

export default function Page() {
  const words = CONTENT[useSiteLanguage()];
  return (
    <section aria-labelledby="page-heading" className={BAND_ALT}>
      <div className={`${CONTAINER} ${SECTION} grid gap-10 md:grid-cols-[2fr_3fr] md:gap-14`}>
        <div>
          <h1 id="page-heading" className={H1}>
            {words.heading}
          </h1>
          <p className={`mt-5 ${LEAD}`}>{words.lead}</p>
          {words.notes.map((note) => (
            <div key={note.heading} className="guidance mt-5 rounded-2xl bg-base-100 p-4 text-base">
              <h2 className={H3}>{note.heading}</h2>
              <p className="mt-2 leading-relaxed text-base-content/80">{note.body}</p>
            </div>
          ))}
        </div>
        <ContactForm copy={words.form} />
      </div>
    </section>
  );
}
