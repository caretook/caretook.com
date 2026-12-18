import type { Language } from "@caretook/data/language";
import type { Route } from "./+types/route";

import { data } from "react-router";

import { CONTAINER, H1, LEAD, OPENING, SECTION } from "../sections/look";
import { metaLanguage, useSiteLanguage } from "../site/language";
import { marketingMeta, pageMeta, siteUrlFrom } from "../site/meta";
import { readSupportLink, supportLinkFor, useSupportLink } from "../site/support";
import { content } from "./content";
import { contentEs } from "./content.es";

/** The page in each language; the route (`/support` or `/es/support`) says which. */
const CONTENT: Record<Language, typeof contentEs> = { en: content, es: contentEs };

/** The page is there only with a support link; without one it is the site's 404. */
export const supportPage = (link: string | null) => {
  if (!link) throw data("Not found", { status: 404 });
  return null;
};

export const loader = () => supportPage(readSupportLink(process.env.SUPPORT_PAYMENT_LINK));

export function meta({ matches }: Route.MetaArgs) {
  const language = metaLanguage(matches);
  return marketingMeta({
    ...CONTENT[language].meta,
    ...pageMeta("support", language),
    siteUrl: siteUrlFrom(matches),
  });
}

export default function Page() {
  const language = useSiteLanguage();
  const words = CONTENT[language];
  const link = useSupportLink();
  return (
    <section aria-labelledby="page-heading" className={OPENING}>
      <div className={`${CONTAINER} ${SECTION} text-center`}>
        <h1 id="page-heading" className={H1}>
          {words.heading}
        </h1>
        <div className="mx-auto mt-5 max-w-2xl space-y-5">
          <p className={LEAD}>{words.price}</p>
          <p className="leading-relaxed text-base-content/80">{words.help}</p>
          <p className="leading-relaxed text-base-content/80">{words.terms}</p>
          {link && (
            <p>
              <a href={supportLinkFor(link, language)} rel="noreferrer noopener" className="btn btn-primary">
                {words.button}
              </a>
            </p>
          )}
          <p className="text-base text-base-content/80">{words.note}</p>
        </div>
      </div>
    </section>
  );
}
