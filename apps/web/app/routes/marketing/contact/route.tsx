import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { HELP_SITE } from "~/lib/app-shell/helpSite";
import { Horizon } from "../sections/Horizon";
import { CONTAINER, OPENING, H1, H3, LEAD } from "../sections/look";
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
    <section aria-labelledby="page-heading" className={OPENING}>
      <div
        className={`${CONTAINER} pt-10 pb-4 sm:pt-16 grid gap-4 md:grid-cols-[2fr_3fr] md:grid-rows-[auto_1fr] md:gap-x-14 md:gap-y-5`}
      >
        <div>
          <h1 id="page-heading" className={H1}>
            {words.heading}
          </h1>
          <p className={`mt-5 ${LEAD}`}>{words.lead}</p>
        </div>
        <div className="md:col-start-2 md:row-span-2 md:row-start-1">
          <ContactForm copy={words.form} />
        </div>
        <div className="md:col-start-1 md:row-start-2">
          {words.notes.map((note) => (
            <div key={note.heading} className="mt-5 rounded-2xl bg-base-100 p-4 text-base first:mt-0">
              <h2 className={H3}>{note.heading}</h2>
              <p className="mt-2 leading-relaxed text-base-content/80">{note.body}</p>
              {note.help && (
                <p className="mt-2 leading-relaxed text-base-content/80">
                  {note.help.text}{" "}
                  <a href={HELP_SITE} className="font-semibold text-primary-ink hover:underline">
                    {note.help.link}&nbsp;→
                  </a>
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
      <Horizon />
    </section>
  );
}
