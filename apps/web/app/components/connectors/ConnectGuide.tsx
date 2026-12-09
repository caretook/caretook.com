import type { GuideGroup, GuidePlace } from "~/lib/connectors/connectGuide";
import { AskOwners } from "./ask";

import { connections } from "@caretook/data/i18n";
import { Copy, ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import { SettingsCard } from "~/components/settings";
import { Button, Field, ICON_SM, LINK, Message, TITLE_SUB } from "~/components/ui/plain";
import { connectClients, guideView, mcpUrl } from "~/lib/connectors/connectGuide";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";

type CopyState = "copied" | "failed" | null;

/**
 * How to connect a member's own Claude or ChatGPT (B-193): the
 * MCP address with Copy, each client's steps and help page. With no group
 * allowing assistants it says so instead; a viewer is told their assistant
 * only reads. With `askGroupId` (a group's page, for a member who isn't an
 * owner), the off note comes with the button that asks the owners to turn
 * it on. The wording is `lib/connectors/connectGuide`.
 */
export function ConnectGuide({
  place,
  groups,
  canToggle = false,
  askGroupId,
  userId,
}: {
  place: GuidePlace;
  groups: readonly GuideGroup[];
  canToggle?: boolean;
  askGroupId?: string;
  /** The user the page was loaded for, whom asking names. */
  userId?: string;
}) {
  const t = useText(connections);
  const words = useWords();
  const view = guideView(place, groups, canToggle, words);
  // Native apps give the web address, not `capacitor://localhost`.
  const url = mcpUrl(import.meta.env.VITE_API_ORIGIN, window.location.origin);
  const [copy, setCopy] = useState<CopyState>(null);
  useEffect(() => {
    if (copy !== "copied") return;
    const t = setTimeout(() => setCopy(null), 2500);
    return () => clearTimeout(t);
  }, [copy]);

  const copyUrl = async () => {
    try {
      if (!navigator.clipboard) throw new Error("no clipboard");
      await navigator.clipboard.writeText(url);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  };

  if (view.show === "none") return null;

  return (
    <SettingsCard id="connect-guide" title={t("guide.title")}>
      {view.show === "off" ? (
        <div className="space-y-3">
          <p className="text-sm" data-guide-note="off">
            {view.note}
          </p>
          {askGroupId && <AskOwners groupId={askGroupId} userId={userId} />}
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-muted text-sm">{t("guide.intro")}</p>
          {view.viewerNote && (
            <p className="text-sm" data-guide-note="viewer">
              {view.viewerNote}
            </p>
          )}
          <div className="space-y-2">
            <Field kind="input" label={t("guide.address")}>
              {(control) => (
                <div className="flex gap-2">
                  <input
                    {...control}
                    className={`${control.className} min-w-0 flex-1 font-normal`}
                    readOnly
                    value={url}
                    data-guide-url=""
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <Button icon={Copy} onClick={() => void copyUrl()}>
                    {t("guide.copy")}
                  </Button>
                </div>
              )}
            </Field>
            <Message tone="success" data-guide-status="">
              {copy === "copied" ? t("guide.copied") : ""}
            </Message>
            {copy === "failed" && <Message tone="error">{t("guide.copyFailed")}</Message>}
          </div>
          {connectClients(words).map((client) => (
            <section
              key={client.id}
              data-guide-client={client.id}
              aria-labelledby={`guide-${client.id}`}
              className="space-y-2"
            >
              <h3 id={`guide-${client.id}`} className={TITLE_SUB}>
                {client.name}
              </h3>
              <ol className="list-decimal space-y-1 ps-5 text-sm">
                {client.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <a
                href={client.help.href}
                target="_blank"
                rel="noreferrer"
                className={`${LINK} inline-flex items-center gap-1 text-sm`}
              >
                {client.help.label}
                <ExternalLink aria-hidden="true" className={ICON_SM} />
              </a>
            </section>
          ))}
        </div>
      )}
    </SettingsCard>
  );
}
