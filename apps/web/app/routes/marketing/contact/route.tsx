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
      <div
        className={`${CONTAINER} ${SECTION} grid gap-10 min-[901px]:grid-cols-[2fr_3fr] min-[901px]:grid-rows-[auto_1fr] min-[901px]:gap-x-14 min-[901px]:gap-y-8`}
      >
        <div>
          <h1 id="page-heading" className={H1}>
            {words.heading}
          </h1>
          <p className={`mt-5 ${LEAD}`}>{words.lead}</p>
        </div>
        <div className="min-[901px]:col-start-2 min-[901px]:row-span-2 min-[901px]:row-start-1">
          <ContactForm copy={words.form} />
        </div>
        <div className="min-[901px]:col-start-1 min-[901px]:row-start-2">
          {words.notes.map((note) => (
            <div key={note.heading} className="mt-5 rounded-2xl bg-base-100 p-4 text-base first:mt-0">
              <h2 className={H3}>{note.heading}</h2>
              <p className="mt-2 leading-relaxed text-base-content/80">{note.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
