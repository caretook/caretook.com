import type { SyncState } from "~/lib/sync";

import { frame } from "@caretook/data/i18n";
import { CloudAlert, CloudOff, RefreshCw, TriangleAlert } from "lucide-react";
import { memo } from "react";
import { Link } from "react-router";
import { Badge, ICON_SM } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { useSyncState } from "~/lib/sync";

/** What the indicator shows of the sync state: the queue's count only offline or failing, where it's on screen. */
const shown = (s: SyncState) => ({
  connected: s.connected,
  uploadFailed: s.uploadFailed,
  syncing: s.uploading || (s.downloading && !s.hasSynced),
  waiting: !s.connected || s.uploadFailed ? s.waiting : 0,
  notSaved: s.notSaved,
});

/**
 * A quiet note in the header when changes aren't reaching the server yet:
 * "Offline" (they're saved on this device and sync later), with how many
 * wait, "Can't sync, retrying" (the server failed on a change, B-286), or
 * "Syncing…". Then "N not saved" when the server refused changes,
 * a link to Settings → Changes not saved. Nothing when all is well.
 * It reads only what it shows (`shown`), so a change to anything else (a
 * write's count while online, the download's progress) doesn't render it
 * again, and it's memoized: the frame rendering doesn't either.
 */
export const SyncIndicator = memo(function SyncIndicator() {
  const t = useText(frame);
  const state = useSyncState(shown);
  if (!state) return null;
  return (
    <span className="flex items-center gap-1">
      <ConnectionBadge state={state} />
      {state.notSaved > 0 && (
        <Link to={appUrls.settings("not-saved")} className="inline-flex" data-not-saved-link="">
          <Badge tone="warning" icon={CloudAlert}>
            {t("sync.notSaved", { count: state.notSaved })}
          </Badge>
        </Link>
      )}
    </span>
  );
});

function ConnectionBadge({ state }: { state: ReturnType<typeof shown> }) {
  const t = useText(frame);
  const { waiting } = state;
  if (!state.connected)
    return (
      <span className="inline-flex" role="status" title={t("sync.offlineHint")}>
        <Badge icon={CloudOff}>
          {waiting > 0 ? t("sync.offlineWaiting", { count: waiting }) : t("sync.offline")}
        </Badge>
      </span>
    );
  if (state.uploadFailed)
    return (
      <span className="inline-flex" role="status" title={t("sync.failedHint")}>
        <Badge tone="warning" icon={TriangleAlert}>
          {waiting > 0 ? t("sync.failedWaiting", { count: waiting }) : t("sync.failed")}
        </Badge>
      </span>
    );
  if (state.syncing)
    return (
      <span className="inline-flex" role="status">
        <Badge>
          <RefreshCw aria-hidden className={`${ICON_SM} animate-spin`} />
          {t("sync.syncing")}
        </Badge>
      </span>
    );
  return (
    <span role="status" className="sr-only">
      {t("sync.synced")}
    </span>
  );
}
