import type { RecentAction } from "~/lib/app-shell/recentActions";

import { common, groupSettings } from "@caretook/data/i18n";
import { useSyncExternalStore } from "react";
import { SettingsCard, SettingsPage } from "~/components/settings";
import { HelpPageLink } from "~/components/shell";
import { Button, EmptyState, List, ListRow } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import {
  recentActions,
  recentActionsSnapshot,
  subscribeRecentActions,
  undoAction,
} from "~/lib/app-shell/recentActions";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useNow } from "~/lib/live-notes/editors.sync";
// For the bundle only: every screen that loads the recent-actions store also
// loads the session, so the two share a chunk of the /app shell. Without this
// the store would be a chunk of its own, and the shell about 210 B larger.
import "~/lib/auth/session";

// `…/settings/recent`. Shared by web + native. This group's entries in the
// recent-actions store, newest first: what this member did on this device in
// the last 30 minutes, each with Undo, which asks the store (a failed one
// comes back as a row and a toast to try again). Each undo checks the role
// itself. Quick entry's lines aren't listed: their Undo is where they were saved.

/** How often the page drops what's past its 30 minutes and updates how long ago. */
const TICK_MS = 15_000;

export const meta = () => {
  const t = textOf(groupSettings);
  return [{ title: pageTitle(t("recent.title"), t("recent.section")) }];
};

/** A quick entry line's offer: its data names the entries it wrote. */
const isQuickEntryLine = ({ data }: RecentAction) =>
  typeof data === "object" &&
  data !== null &&
  "entryIds" in data &&
  Array.isArray(data.entryIds) &&
  data.entryIds.length > 0;

export default function GroupRecentActions() {
  const t = useText(groupSettings);
  const words = useText(common);
  const group = useGroup();
  const now = useNow(TICK_MS);
  // Renders again when the store changes; the group's live actions are read from it below.
  useSyncExternalStore(subscribeRecentActions, recentActionsSnapshot, recentActionsSnapshot);
  const actions = recentActions(group.id, now).filter((a) => !isQuickEntryLine(a));

  const ago = (at: number) => {
    const minutes = Math.floor((now - at) / 60_000);
    return minutes < 1 ? t("recent.justNow") : t("recent.minutesAgo", { minutes });
  };

  return (
    <SettingsPage title={t("recent.title")}>
      <SettingsCard id="recent">
        {actions.length ? (
          <>
            <p className="text-muted text-sm">{t("recent.about")}</p>
            <List label={t("recent.list")} data-recent-list="">
              {actions.map(({ id, label, at }) => (
                <ListRow
                  key={id}
                  data-recent-action={id}
                  trailing={
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={t("recent.undoNamed", { action: label })}
                      onClick={() => void undoAction(id)}
                    >
                      {words("kit.undo")}
                    </Button>
                  }
                >
                  <p className="break-words" data-recent-label="">
                    {label}
                  </p>
                  <p className="text-muted text-sm" data-recent-ago="">
                    {ago(at)}
                  </p>
                </ListRow>
              ))}
            </List>
          </>
        ) : (
          <EmptyState data-recent-empty="">{t("recent.empty")}</EmptyState>
        )}
        <HelpPageLink page="undo" />
      </SettingsCard>
    </SettingsPage>
  );
}
