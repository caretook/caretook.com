import type { CalendarCardProps } from "./calendarPage";
import type { ShareOutcome } from "../members/linkRules";
import type { FeedActionResult } from "./feedActions";

import { connections } from "@caretook/data/i18n";
import { Copy, Link2Off, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { useFetcher } from "react-router";
import { SettingsCard } from "~/components/settings";
import { Button, ConfirmDialog, Message } from "~/components/ui";
import { cardDay } from "~/lib/calendars/calendarDates";
import { feedLinks } from "~/lib/calendars/feedLinks";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { FOR_USER_FIELD } from "../members/forUser";
import { copyLinkText } from "../members/linkRules";

/** The card's sentences in English: the screen says them in the language in use (`connections.calendar.feed`). */
export const FEED_SECRET = connections.text.calendar.feed.secret;

export const FEED_SAYS = connections.text.calendar.feed.says;

export const REGENERATE_WARNING = connections.text.calendar.feed.regenerateWarning;

/**
 * The member's calendar feed (calendars): make it, copy its
 * link or add it to Apple, Google or Outlook, regenerate (the old link stops
 * working, after a confirm) or revoke. Every member, viewers included. The
 * server keeps only the link's hash, so the link is shown once, when it's
 * made; later the card says the feed is on and offers Regenerate. Online
 * only (the posts are oRPC).
 */
export function FeedCard({ userId, settings, online }: CalendarCardProps) {
  const t = useText(connections);
  const language = useLanguage();
  const fetcher = useFetcher<FeedActionResult>();
  const busy = fetcher.state !== "idle";
  const result = fetcher.data;
  const failed = !busy && result?.ok === false ? result.error : null;
  const url = !busy && result?.ok ? ((result as { feedUrl?: string }).feedUrl ?? null) : null;
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState<ShareOutcome | null>(null);
  useEffect(() => {
    if (copied !== "copied") return;
    const t = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(t);
  }, [copied]);

  const send = (intent: "feedCreate" | "feedRotate" | "feedRevoke") => {
    setCopied(null);
    void fetcher.submit({ intent, [FOR_USER_FIELD]: userId }, { method: "post" });
  };

  const active = settings?.feed.active ?? false;
  const links = url ? feedLinks(url, "Caretook") : null;

  return (
    <>
      <SettingsCard id="calendar-feed" title={t("calendar.feed.title")}>
        <p className="text-muted text-sm">{t("calendar.feed.explained")}</p>
        {!settings ? (
          <p className="text-sm" data-feed-unknown="">
            {t("calendar.feed.unknown")}
          </p>
        ) : (
          <>
            <p className="text-muted text-sm" data-feed-says="">
              {t(`calendar.feed.says.${settings.shareLevel}`)}
            </p>
            {!active && (
              <div>
                <Button
                  variant="primary"
                  disabled={!online}
                  busy={busy}
                  busyLabel={t("calendar.feed.creating")}
                  data-feed-create=""
                  onClick={() => send("feedCreate")}
                >
                  {t("calendar.feed.create")}
                </Button>
              </div>
            )}
            {active && (
              <>
                {url && links ? (
                  <div className="space-y-3" data-feed-link="">
                    <label className="block text-sm font-medium">
                      {t("calendar.feed.linkLabel")}
                      <input
                        readOnly
                        value={url}
                        onFocus={(e) => e.currentTarget.select()}
                        className="input mt-1 w-full font-normal"
                      />
                    </label>
                    <p className="text-sm" data-feed-secret="">
                      {t("calendar.feed.secret")}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        icon={Copy}
                        onClick={() => void copyLinkText(navigator, url).then(setCopied)}
                      >
                        {t("calendar.feed.copy")}
                      </Button>
                      <Button size="sm" href={links.apple}>
                        {t("calendar.feed.addApple")}
                      </Button>
                      <Button size="sm" href={links.google} target="_blank" rel="noreferrer">
                        {t("calendar.feed.addGoogle")}
                      </Button>
                      <Button size="sm" href={links.outlook} target="_blank" rel="noreferrer">
                        {t("calendar.feed.addOutlook")}
                      </Button>
                    </div>
                    {copied === "copied" && <Message tone="success">{t("calendar.feed.copied")}</Message>}
                    {copied === "failed" && <Message tone="error">{t("calendar.feed.copyFailed")}</Message>}
                  </div>
                ) : (
                  <p className="text-sm" data-feed-active="">
                    {settings.feed.rotatedAt
                      ? t("calendar.feed.activeMade", { date: cardDay(settings.feed.rotatedAt, language) })
                      : t("calendar.feed.active")}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    icon={RefreshCw}
                    disabled={!online || busy}
                    data-feed-regenerate=""
                    onClick={() => setConfirming(true)}
                  >
                    {t("calendar.feed.regenerate")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={Link2Off}
                    disabled={!online || busy}
                    data-feed-revoke=""
                    onClick={() => send("feedRevoke")}
                  >
                    {t("calendar.feed.revoke")}
                  </Button>
                </div>
              </>
            )}
          </>
        )}
        <Message>{busy ? t("calendar.feed.working") : ""}</Message>
        {failed && <Message tone="error">{failed}</Message>}
      </SettingsCard>
      <ConfirmDialog
        open={confirming}
        title={t("calendar.feed.regenerateTitle")}
        message={t("calendar.feed.regenerateWarning")}
        confirmLabel={t("calendar.feed.regenerate")}
        onClose={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          send("feedRotate");
        }}
      />
    </>
  );
}
