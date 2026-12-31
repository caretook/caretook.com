import type { AppOffer } from "~/lib/app-shell/storeLinks";

import { setup } from "@caretook/data/i18n";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** The link as tall as its tap area, so that takes none of a button above, on a line of its own too. */
const TALL = "inline-flex min-h-11 items-center";

/**
 * "Get the app", after a line saying what the app does: this phone's store, or on a computer `page`, the page
 * with the code; nothing on a computer without one.
 */
export function GetAppLink({ offer, page }: { offer: AppOffer; page?: string | null }) {
  const t = useText(setup);
  if (offer.device === "phone")
    return (
      <Button variant="link" href={offer.link.url} className={TALL}>
        {t("app.get")}
      </Button>
    );
  return page ? (
    <Button variant="link" to={page} className={TALL}>
      {t("app.get")}
    </Button>
  ) : null;
}
