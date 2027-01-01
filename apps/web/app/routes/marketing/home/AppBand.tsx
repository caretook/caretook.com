import type { AppBandContent } from "../sections/types";

import { StoreBadge } from "~/components/brand/StoreBadge";
import { anyStoreLists, useAppOffer, useOfferKnown } from "~/lib/app-shell/appOffer";
import { GET_PATH } from "~/lib/app-shell/storeLinks";
import { qrSrc, useQrSvg } from "~/lib/app-shell/useQrSvg";
import { CONTAINER } from "../sections/look";
import { useSiteLanguage } from "../site/language";

/**
 * The app, offered on Home (after Jot's section) and Features (after Easy entry) as the app's own setup offers it: a phone
 * its own store's badge, a computer every store's, and a code for the phone.
 * Nothing where no store the device could use has the app. The built page
 * can't know the device, so while a store lists the app it holds the band's
 * words and height, and the page doesn't move when the badges come.
 * Its tint is its own, stronger than the page's lavender (`--wash`), which in the dark theme passes for the plain page: it never
 * matches the section before or after it, on Home or Features, light or dark.
 */
export function AppBand({ content }: { content: AppBandContent }) {
  const language = useSiteLanguage();
  const offer = useAppOffer();
  const known = useOfferKnown();
  const code = useQrSvg(offer?.device === "computer" ? new URL(GET_PATH, window.location.origin).href : null);
  if (known ? !offer : !anyStoreLists()) return null;
  const links = offer?.device === "phone" ? [offer.link] : (offer?.links ?? []);
  return (
    <section
      id={content.id}
      aria-labelledby={`${content.id}-heading`}
      className="border-y border-(--line) bg-[color-mix(in_oklab,var(--color-primary)_11%,var(--color-base-100))]"
    >
      <div
        className={`${CONTAINER} flex min-h-22 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 min-[901px]:min-h-30 min-[901px]:py-5`}
      >
        <div className="min-w-0 flex-1 basis-28 max-[359px]:basis-full">
          <h2
            id={`${content.id}-heading`}
            className="text-lg font-bold tracking-[-0.02em] min-[901px]:text-[1.35rem]"
          >
            {content.heading}
          </h2>
          <p className="text-base-content/80">{content.body}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {links.map((link) => (
            <StoreBadge key={link.store} link={link} size="md" language={language} />
          ))}
          {code && (
            <figure className="flex items-center gap-3 min-[901px]:ms-4">
              <img
                src={qrSrc(code)}
                alt={content.codeAlt}
                className="rounded-field size-20"
                data-get-code=""
              />
              <figcaption className="max-w-32 text-sm text-base-content/80">{content.code}</figcaption>
            </figure>
          )}
        </div>
      </div>
    </section>
  );
}
