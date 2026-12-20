import type { Route } from "./+types/route";

import { settings } from "@caretook/data/i18n";
import { SettingsCard, SettingsPage } from "~/components/settings";
import { HelpPageLink } from "~/components/shell";
import { Button, EmptyState, List, ListRow, Message } from "~/components/ui";
import { sessionContext } from "~/lib/auth/session";
import { canTryAgain } from "~/lib/app-shell/unsavedChanges";
import { loadUnsaved } from "~/lib/app-shell/unsavedChanges.sync";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { settingsMeta } from "../settingsTitle";
import { UnsavedLineText } from "./UnsavedLineText";
import { useUnsavedChanges } from "./useUnsavedChanges";

// `/app/settings/not-saved` (B-285): the changes from this device
// the server refused or set aside, kept on the device (`unsaved_change`) so
// nothing is lost without a word. Shared by web + native: local data only, so
// it works offline. One line per row, newest first; Dismiss deletes a line's
// records; a set-aside line (a server fault, B-286) also has Try again.

export const meta = () => settingsMeta("not-saved");

export async function clientLoader({ context }: Route.ClientLoaderArgs) {
  const { db } = context.get(sessionContext);
  return { records: await loadUnsaved(db) };
}

export default function NotSavedSettings({ loaderData }: Route.ComponentProps) {
  const t = useText(settings);
  const format = useFormat();
  const { lines, dismiss, dismissAll, tryAgain, tries } = useUnsavedChanges(loaderData.records);

  return (
    <SettingsPage id="not-saved" title={t("pages.not-saved.label")}>
      <SettingsCard>
        <p className="text-muted text-sm">{t("notSaved.help")}</p>
        <HelpPageLink page="messages" />
        {lines.length === 0 ? (
          <EmptyState data-not-saved-empty="">{t("notSaved.none")}</EmptyState>
        ) : (
          <>
            <List label={t("pages.not-saved.label")} data-not-saved-list="">
              {lines.map((line) => (
                <ListRow
                  key={line.key}
                  data-not-saved={line.key}
                  trailing={
                    <span className="flex gap-1">
                      {canTryAgain(line) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={tries[line.key] === "sending"}
                          onClick={() => void tryAgain(line)}
                        >
                          {t("notSaved.tryAgain")}
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => void dismiss(line.ids)}>
                        {t("notSaved.dismiss")}
                      </Button>
                    </span>
                  }
                >
                  <UnsavedLineText line={line} />
                  <p className="text-faint text-xs">{`${format.day(line.recordedAt)}, ${format.time(line.recordedAt)}`}</p>
                  {tries[line.key] === "unreachable" && (
                    <Message tone="error">{t("notSaved.unreachable")}</Message>
                  )}
                </ListRow>
              ))}
            </List>
            <div>
              <Button size="sm" onClick={() => void dismissAll()} data-not-saved-dismiss-all="">
                {t("notSaved.dismissAll")}
              </Button>
            </div>
          </>
        )}
      </SettingsCard>
    </SettingsPage>
  );
}
