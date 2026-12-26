import type { AppOffer } from "~/lib/app-shell/storeLinks";

import { setup } from "@caretook/data/i18n";
import { Bell, ScanText, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Card, IconChip, Page, TITLE_SECTION } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { optionalChunk } from "~/lib/app-shell/optionalChunk";
import { GET_PATH } from "~/lib/app-shell/storeLinks";
import { useText } from "~/lib/i18n/useText";
import { StoreBadge } from "./StoreBadge";

const REASONS = [
  { id: "scan", icon: ScanText },
  { id: "reminders", icon: Bell },
  { id: "offline", icon: WifiOff },
] as const;

/** The code for `GET_PATH` on this site, as an image's address: undefined while it loads, null if it can't. */
function useGetCode(wanted: boolean) {
  const [src, setSrc] = useState<string | null>();
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    const show = (svg: string | null) => {
      if (current) setSrc(svg && `data:image/svg+xml,${encodeURIComponent(svg)}`);
    };
    optionalChunk(() => import("~/lib/core/qrSvg"))
      .then(({ qrSvg }) => qrSvg(new URL(GET_PATH, window.location.origin).href))
      .then(show, () => show(null));
    return () => {
      current = false;
    };
  }, [wanted]);
  return src;
}

/**
 * The app, offered on the web to the person setting up a group: before the
 * first step (`after` false) and after the last. A phone gets its own store's
 * badge; a computer a code for the phone, with each store's badge under it.
 * One way past, "Not now", to `onward`. No step of the setup: no progress.
 */
export function AppPush({ offer, after, onward }: { offer: AppOffer; after: boolean; onward: string }) {
  const t = useText(setup);
  const name = { name: useGroup().displayName };
  const computer = offer.device === "computer";
  const code = useGetCode(computer);
  const notNow = after ? "timeline" : computer ? "computer" : "browser";
  return (
    <Page width={computer ? "wide" : "default"} data-app-push={after ? "after" : "before"}>
      <div className={computer ? "grid items-start gap-8 lg:grid-cols-[1fr_auto]" : ""}>
        <div className="space-y-5">
          <header className="space-y-2">
            <h1 className="text-2xl font-semibold text-balance">
              {after ? t("app.readyTitle", name) : t("app.title")}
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
          {offer.device === "phone" && (
            <div className="flex justify-center">
              <StoreBadge link={offer.link} size="lg" />
            </div>
          )}
          <div className={`flex ${computer ? "" : "justify-end"}`}>
            <Button to={onward} variant="outlined" data-app-not-now="">
              {t(`app.notNow.${notNow}`)}
            </Button>
          </div>
        </div>
        {offer.device === "computer" && (
          <Card title={t("app.code.title")} className="text-center lg:w-80" data-app-code="">
            <div className="flex flex-col items-center gap-3">
              {code === null ? null : code === undefined ? (
                <div className="size-48" />
              ) : (
                <img src={code} alt={t("app.code.label")} className="rounded-box size-48" data-get-code="" />
              )}
              <p className="text-muted text-sm">{t("app.code.line")}</p>
              <div className="flex flex-wrap items-center justify-center">
                {offer.links.map((link) => (
                  <StoreBadge key={link.store} link={link} size="md" />
                ))}
              </div>
            </div>
          </Card>
        )}
      </div>
    </Page>
  );
}
