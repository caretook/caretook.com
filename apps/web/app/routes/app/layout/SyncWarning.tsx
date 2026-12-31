import type { ReactNode } from "react";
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
  stalled: s.stalled,
  uploadFailed: s.uploadFailed,
  syncing: s.uploading || (s.downloading && !s.hasSynced),
  waiting: !s.connected || s.stalled || s.uploadFailed ? s.waiting : 0,
  notSaved: s.notSaved,
});

export type Shown = ReturnType<typeof shown>;

/** Something to warn of: offline, nothing coming in, an upload failing, or changes the server refused. */
export const warns = (s: Shown) => !s.connected || s.stalled || s.uploadFailed || s.notSaved > 0;

/**
 * What to say of the connection, in this order; null when all is well.
 * `stalled` wins over not connected: a page waiting for another one to let go
 * of the sync never reads as connected, though the device is online.
 */
export const useConnectionNote = ({ connected, stalled, uploadFailed, waiting }: Shown) => {
  const t = useText(frame);
  if (stalled || (connected && uploadFailed))
    return {
      alarm: true,
      text: waiting > 0 ? t("sync.failedWaiting", { count: waiting }) : t("sync.failed"),
      hint: uploadFailed ? t("sync.failedHint") : t("sync.stalledHint"),
    };
  if (!connected)
    return {
      alarm: false,
      text: waiting > 0 ? t("sync.offlineWaiting", { count: waiting }) : t("sync.offline"),
      hint: t("sync.offlineHint"),
    };
  return null;
};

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
 * A header mark too small for its words: a button around `badge` named by them, on hover too, which
 * opens a panel that says them (`children`), as a phone has no hover.
 */
export function SyncMark({
  label,
  badge,
  children,
}: {
  label: string;
  badge: ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  const t = useText(frame);
  return (
    <Popover
      label={label}
      dialogLabel={t("sync.details")}
      // 4px more than the header's gap: its 44px hit area and search's, right after it on a tight bar, never overlap.
      className="mr-1 inline-flex rounded-field"
      // The hover name is inside the button, whose own label a screen reader says: it is heard once.
      // The hit area is the named part's, so the name shows all over it.
      trigger={
        <span title={label} className={`inline-flex ${HIT_AREA}`}>
          {badge}
        </span>
      }
    >
      {children}
    </Popover>
  );
}

/** The largest count a phone's badge shows. */
const MOST = 99;

/**
 * The narrow header's sync warning: one small badge, an icon (a warning when
 * sync is stuck, an upload fails or changes weren't saved, else the offline cloud) and the
 * count of changes waiting plus not saved, whose accessible name is the
 * whole text the wide header shows. A tap opens the details: the same words
 * with their hint, and the not-saved link. On a phone the count stops at 99+,
 * and beside the page's name on the narrowest it goes: that place has one width (`FrameHeader`).
 */
export function SyncWarning({ state }: { state: Shown }) {
  const t = useText(frame);
  const { waiting, notSaved } = state;
  const connection = useConnectionNote(state);
  const label = [connection?.text, notSaved > 0 ? t("sync.notSaved", { count: notSaved }) : null]
    .filter(Boolean)
    .join(" · ");
  const count = waiting + notSaved;
  const alarm = state.stalled || state.uploadFailed || notSaved > 0;
  return (
    <SyncMark
      label={label}
      badge={
        <Badge
          tone={alarm ? "warning" : "neutral"}
          icon={alarm ? TriangleAlert : CloudOff}
          data-sync-warning=""
        >
          {count > 0 && (
            <span className="max-[22.5rem]:group-has-[[data-bar-title]]/lead:hidden">
              {count > MOST ? (
                <>
                  <span className="sm:hidden">{MOST}+</span>
                  <span className="max-sm:hidden">{count}</span>
                </>
              ) : (
                count
              )}
            </span>
          )}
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
    </SyncMark>
  );
}
