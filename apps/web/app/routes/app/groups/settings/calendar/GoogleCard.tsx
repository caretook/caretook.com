import type { ActionResult } from "~/lib/core/api";
import type { GoogleStatusRead } from "~/lib/calendars/useGoogleStatus";
import type { CalendarCardProps } from "./calendarPage";

import { connections } from "@caretook/data/i18n";
import { useEffect, useRef, useState } from "react";
import { useFetcher, useSearchParams } from "react-router";
import { SettingsCard } from "~/components/settings";
import { Button, ConfirmDialog, Loading, Message } from "~/components/ui";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { googleCardView, googleConnectHref, googleOutcome } from "./googleCardView";
import { FOR_USER_FIELD } from "../members/forUser";

/**
 * Google Calendar (web only): Connect, which goes to Google's
 * consent page and back (`?google=` says how it went), or the calendar's
 * name, when it last synced, any error (Reconnect after a refused token),
 * and Disconnect, after a confirm. Online only: the page reads the status
 * (`useGoogleStatus`) and shares it with the Details card.
 */
export function GoogleCard({
  groupId,
  userId,
  online,
  google,
}: CalendarCardProps & { google: GoogleStatusRead }) {
  const t = useText(connections);
  const words = useWords();
  const { status, failed, reload } = google;
  const view = googleCardView({ online, status, failed, words });
  const [params] = useSearchParams();
  const code = params.get("google") ?? "";
  const outcome = googleOutcome(code, words);
  const [confirming, setConfirming] = useState(false);
  const fetcher = useFetcher<ActionResult>();
  const disconnecting = fetcher.state !== "idle";
  const result = disconnecting ? undefined : fetcher.data;

  // Once Disconnect has gone through, show the card's new state.
  const reloaded = useRef<ActionResult | undefined>(undefined);
  useEffect(() => {
    if (result?.ok && reloaded.current !== result) {
      reloaded.current = result;
      reload();
    }
  }, [result, reload]);

  const disconnect = () => {
    setConfirming(false);
    void fetcher.submit({ intent: "googleDisconnect", [FOR_USER_FIELD]: userId }, { method: "post" });
  };

  return (
    <>
      <SettingsCard id="google-calendar" title={t("calendar.google.title")}>
        <p className="text-muted text-sm">{t("calendar.google.explained")}</p>
        {outcome && (
          <Message tone={outcome.tone} data-google-outcome="">
            {outcome.text}
          </Message>
        )}
        {view.kind === "offline" && <p className="text-sm">{t("calendar.google.offline")}</p>}
        {view.kind === "loading" && <Loading label={t("calendar.google.loading")} />}
        {view.kind === "failed" && <p className="text-sm">{t("calendar.google.loadFailed")}</p>}
        {/* The outcome may have said it already. */}
        {view.kind === "unavailable" && code !== "unavailable" && (
          <p className="text-sm">{t("calendar.google.unavailable")}</p>
        )}
        {view.kind === "connect" && (
          <div>
            <Button
              variant="primary"
              size="sm"
              href={googleConnectHref(groupId, userId)}
              data-google-connect=""
            >
              {t("calendar.google.connect")}
            </Button>
          </div>
        )}
        {view.kind === "connected" && (
          <div className="space-y-2" data-google-connected="">
            <p className="text-sm">
              <RichText
                of={connections}
                k="calendar.google.syncing"
                parts={{ name: <span className="font-medium" /> }}
                values={{ name: view.calendarName }}
              />
            </p>
            <p className="text-muted text-sm" data-google-synced="">
              {view.lastSynced
                ? t("calendar.google.lastSynced", { when: view.lastSynced })
                : t("calendar.google.notSynced")}
            </p>
            {view.error && (
              <Message tone="error" data-google-error="">
                {view.error}
              </Message>
            )}
            <div className="flex flex-wrap gap-2">
              {view.reconnect && (
                <Button variant="primary" size="sm" href={googleConnectHref(groupId, userId)}>
                  {t("calendar.google.reconnect")}
                </Button>
              )}
              <Button
                size="sm"
                data-google-disconnect=""
                busy={disconnecting}
                busyLabel={t("calendar.google.disconnecting")}
                onClick={() => setConfirming(true)}
              >
                {t("calendar.google.disconnect")}
              </Button>
            </div>
          </div>
        )}
        {result && !result.ok && <Message tone="error">{result.error}</Message>}
      </SettingsCard>
      {/* Outside the card, so it isn't one of the card's parts. */}
      <ConfirmDialog
        open={confirming}
        title={t("calendar.google.disconnectTitle")}
        message={t("calendar.google.disconnectMessage")}
        confirmLabel={t("calendar.google.disconnect")}
        onConfirm={disconnect}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}
