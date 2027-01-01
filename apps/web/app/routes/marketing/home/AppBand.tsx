import type { AppBandContent } from "../sections/types";

import { StoreBadge } from "~/components/brand/StoreBadge";
import { Button } from "~/components/ui/plain";
import { anyStoreLists, useAppOffer, useOfferKnown } from "~/lib/app-shell/appOffer";
import { openInAppUrl, useAppInstalled } from "~/lib/app-shell/installedApp";
import { GET_PATH } from "~/lib/app-shell/storeLinks";
import { qrSrc, useQrSvg } from "~/lib/app-shell/useQrSvg";
import { CONTAINER } from "../sections/look";
import { useSiteLanguage } from "../site/language";

/**
 * The app, offered on Home (after Jot's section) and Features (after Easy entry) as the app's own setup offers it: a phone
 * its own store's badge, or the button that opens the app where it is known to have it, a computer every store's,
 * and a code for the phone.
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
  const installed = useAppInstalled();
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
            {installed ? content.haveHeading : content.heading}
          </h2>
          {/* With the app on the phone the line says nothing more, and only keeps its room. */}
          <p className={`text-base-content/80 ${installed ? "invisible" : ""}`}>{content.body}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {installed ? (
            // In the badge's room (`StoreBadge`, `md`), so nothing moves as it takes the badge's place; under the
            // heading on the narrowest phones, in line with it.
            <div className="flex h-15 min-w-38.5 items-center justify-center max-[359px]:justify-start">
              <Button href={openInAppUrl("/app")} variant="outlined" data-app-open="">
                {content.open}
              </Button>
            </div>
          ) : (
            links.map((link) => <StoreBadge key={link.store} link={link} size="md" language={language} />)
          )}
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
