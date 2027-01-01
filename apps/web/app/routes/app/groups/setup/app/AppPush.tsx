import type { AppOffer } from "~/lib/app-shell/storeLinks";

import { setup } from "@caretook/data/i18n";
import { Bell, ScanText, WifiOff } from "lucide-react";
import { StoreBadge } from "~/components/brand/StoreBadge";
import { Button, Card, IconChip, Page, TITLE_SECTION } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { openInAppUrl } from "~/lib/app-shell/installedApp";
import { GET_PATH } from "~/lib/app-shell/storeLinks";
import { qrSrc, useQrSvg } from "~/lib/app-shell/useQrSvg";
import { useLanguage, useText } from "~/lib/i18n/useText";

const REASONS = [
  { id: "scan", icon: ScanText },
  { id: "reminders", icon: Bell },
  { id: "offline", icon: WifiOff },
] as const;

/**
 * The app, offered on the web to the person setting up a group: before the
 * first step (`after` false) and after the last. A phone gets its own store's
 * badge, or where it has the app already (`installed`) the button that opens
 * `onward` there; a computer a code for the phone, with each store's badge under it.
 * One way past, "Not now", to `onward`. No step of the setup: no progress.
 */
export function AppPush({
  offer,
  installed,
  after,
  onward,
}: {
  offer: AppOffer;
  installed: boolean;
  after: boolean;
  onward: string;
}) {
  const t = useText(setup);
  const language = useLanguage();
  const name = { name: useGroup().displayName };
  const computer = offer.device === "computer";
  // The code for `GET_PATH` on this site; null when its maker can't load, and the card then says so.
  const code = useQrSvg(computer ? new URL(GET_PATH, window.location.origin).href : null);
  const notNow = after ? "timeline" : computer ? "computer" : "browser";
  return (
    <Page width={computer ? "wide" : "default"} data-app-push={after ? "after" : "before"}>
      <div className={computer ? "grid items-start gap-8 lg:grid-cols-[1fr_auto]" : ""}>
        <div className="space-y-5">
          <header className="space-y-2">
            <h1 className="text-2xl font-semibold text-balance">
              {after ? t("app.readyTitle", name) : t(installed ? "app.haveTitle" : "app.title")}
            </h1>
            <p className="text-muted">
              {after ? t("app.readyLine") : t(computer ? "app.lineComputer" : "app.line", name)}
            </p>
          </header>
          <ul className="space-y-4">
            {REASONS.map(({ id, icon }) => (
              <li key={id} className="flex gap-3">
                <IconChip icon={icon} accent="indigo" size="lg" />
                <div>
                  <h2 className={TITLE_SECTION}>{t(`app.reasons.${id}.title`)}</h2>
                  <p className="text-muted text-sm">{t(`app.reasons.${id}.line`)}</p>
                </div>
              </li>
            ))}
          </ul>
          {offer.device === "phone" && !installed && (
            <div className="flex justify-center">
              <StoreBadge link={offer.link} size="lg" language={language} />
            </div>
          )}
          <div className={`flex flex-wrap gap-3 ${computer ? "" : "justify-end"}`}>
            <Button to={onward} variant="outlined" data-app-not-now="">
              {t(`app.notNow.${notNow}`)}
            </Button>
            {installed && (
              <Button href={openInAppUrl(onward)} variant="primary" data-app-open="">
                {t("app.open")}
              </Button>
            )}
          </div>
        </div>
        {offer.device === "computer" && (
          <Card
            title={t(code === null ? "app.code.noCode" : "app.code.title")}
            className="text-center lg:w-80"
            data-app-code={code === null ? "none" : ""}
          >
            <div className="flex flex-col items-center gap-3">
              {code === undefined && <div className="size-48" />}
              {code && (
                <img
                  src={qrSrc(code)}
                  alt={t("app.code.label")}
                  className="rounded-box size-48"
                  data-get-code=""
                />
              )}
              {code !== null && <p className="text-muted text-sm">{t("app.code.line")}</p>}
              <div className="flex flex-wrap items-center justify-center">
                {offer.links.map((link) => (
                  <StoreBadge key={link.store} link={link} size="md" language={language} />
                ))}
              </div>
            </div>
          </Card>
        )}
      </div>
    </Page>
  );
}
