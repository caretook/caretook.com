import { setup } from "@caretook/data/i18n";
import { useLocation, useParams } from "react-router";
import { useCanScan } from "~/components/scan";
import { Button } from "~/components/ui";
import { useAppOffer } from "~/lib/app-shell/appOffer";
import { appUrls } from "~/lib/app-shell/appUrls";
import { openInAppUrl, useAppInstalled } from "~/lib/app-shell/installedApp";
import { useText } from "~/lib/i18n/useText";

/** The link as tall as its tap area, so that takes none of the scan button above, on a line of its own too. */
const TALL = "inline-flex min-h-11 items-center";

/**
 * Under a setup step's scan button, and only with it (the same `useCanScan` and flags decide both): where
 * the button can only take pasted text and the app is on offer, a line that the app scans with the camera,
 * with the way to get it (this phone's store, or on a computer the page with the code), or to this page in it
 * where the phone has it; then a ruled "or type one in" over the form.
 */
export function OrTypeOne({ scans, pastes }: { scans: boolean; pastes: boolean }) {
  const t = useText(setup);
  const can = useCanScan();
  const offer = useAppOffer();
  const installed = useAppInstalled();
  const { groupId } = useParams();
  const { pathname } = useLocation();
  if (can === null || !(can ? scans : pastes)) return null;
  const store = offer?.device === "phone" ? offer.link.url : null;
  const get = store
    ? installed
      ? openInAppUrl(pathname)
      : store
    : groupId
      ? appUrls.setupApp(groupId)
      : null;
  return (
    <>
      {!can && offer && get && (
        <p className="text-muted -mb-2 flex min-h-11 flex-wrap items-center gap-x-3 text-sm" data-get-app="">
          {t("app.scans")}
          {offer.device === "phone" ? (
            <Button variant="link" href={get} className={TALL}>
              {t(installed ? "app.open" : "app.get")}
            </Button>
          ) : (
            <Button variant="link" to={get} className={TALL}>
              {t("app.get")}
            </Button>
          )}
        </p>
      )}
      <p
        className="text-muted before:bg-base-300 after:bg-base-300 my-3 flex items-center gap-3 text-sm before:h-px before:grow after:h-px after:grow"
        data-or-type=""
      >
        {t("scanFirst.orType")}
      </p>
    </>
  );
}
