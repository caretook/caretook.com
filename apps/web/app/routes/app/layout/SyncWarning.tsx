import type { SyncState } from "~/lib/sync";

import { frame } from "@caretook/data/i18n";
import { CloudAlert, CloudOff, TriangleAlert } from "lucide-react";
import { Link } from "react-router";
import { Badge, HIT_AREA, Popover } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";

/** What the indicator shows of the sync state: the queue's count only offline or failing, where it's on screen. */
export const shown = (s: SyncState) => ({
  connected: s.connected,
  uploadFailed: s.uploadFailed,
  syncing: s.uploading || (s.downloading && !s.hasSynced),
  waiting: !s.connected || s.uploadFailed ? s.waiting : 0,
  notSaved: s.notSaved,
});

export type Shown = ReturnType<typeof shown>;

/** Something to warn of: offline, an upload failing, or changes the server refused. */
export const warns = (s: Shown) => !s.connected || s.uploadFailed || s.notSaved > 0;

/** "N not saved", a link to Settings → Changes not saved. */
export function NotSavedLink({ count, onPress }: { count: number; onPress?: () => void }) {
  const t = useText(frame);
  return (
    <Link to={appUrls.settings("not-saved")} className="inline-flex" data-not-saved-link="" onClick={onPress}>
      <Badge tone="warning" icon={CloudAlert}>
        {t("sync.notSaved", { count })}
      </Badge>
    </Link>
  );
}

/**
 * The narrow header's sync warning: one small badge, an icon (a warning when
 * an upload fails or changes weren't saved, else the offline cloud) and the
 * count of changes waiting plus not saved, whose accessible name is the
 * whole text the wide header shows. A tap opens the details: the same words
 * with their hint, and the not-saved link.
 */
export function SyncWarning({ state }: { state: Shown }) {
  const t = useText(frame);
  const { waiting, notSaved } = state;
  const connection = !state.connected
    ? {
        text: waiting > 0 ? t("sync.offlineWaiting", { count: waiting }) : t("sync.offline"),
        hint: t("sync.offlineHint"),
      }
    : state.uploadFailed
      ? {
          text: waiting > 0 ? t("sync.failedWaiting", { count: waiting }) : t("sync.failed"),
          hint: t("sync.failedHint"),
        }
      : null;
  const label = [connection?.text, notSaved > 0 ? t("sync.notSaved", { count: notSaved }) : null]
    .filter(Boolean)
    .join(" · ");
  const count = waiting + notSaved;
  const alarm = state.uploadFailed || notSaved > 0;
  return (
    <Popover
      label={label}
      dialogLabel={t("sync.details")}
      className={`inline-flex rounded-field ${HIT_AREA}`}
      trigger={
        <Badge
          tone={alarm ? "warning" : "neutral"}
          icon={alarm ? TriangleAlert : CloudOff}
          data-sync-warning=""
        >
          {count > 0 ? count : null}
        </Badge>
      }
    >
      {(close) => (
        <>
          {connection && (
            <p className="text-sm">
              <span className="block font-medium">{connection.text}</span>
              <span className="block text-muted">{connection.hint}</span>
            </p>
          )}
          {notSaved > 0 && <NotSavedLink count={notSaved} onPress={close} />}
        </>
      )}
    </Popover>
  );
}
