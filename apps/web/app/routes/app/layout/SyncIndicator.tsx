import type { Shown } from "./SyncWarning";

import { frame } from "@caretook/data/i18n";
import { CloudOff, RefreshCw, TriangleAlert } from "lucide-react";
import { memo, useSyncExternalStore } from "react";
import { Badge, ICON_SM } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useSyncState } from "~/lib/sync";
import { NotSavedLink, shown, SyncMark, SyncWarning, useConnectionNote, warns } from "./SyncWarning";
import { useSyncFailToast } from "./useSyncFailToast";

/** Wide enough for the warnings' words beside the section links (Tailwind's `lg`). */
const WIDE = "(min-width: 64rem)";
const subscribeWide = (onChange: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const isWide = () => window.matchMedia(WIDE).matches;
const wideOnServer = () => true;

/**
 * A quiet note in the header when changes aren't reaching the server yet:
 * "Offline" (they're saved on this device and sync later), with how many
 * wait, "Can't sync, retrying" (the server failed on a change, B-286, or
 * nothing new comes in), or
 * "Syncing…". Then "N not saved" when the server refused changes,
 * a link to Settings → Changes not saved. Nothing when all is well.
 * Below `lg` the warnings are one small badge with a count that opens them
 * (`SyncWarning`), so they never crowd search; "Syncing…" is its icon alone
 * beside a page's Back, a mark that opens the word (`SyncMark`). The first failed upload also
 * shows a toast, once (`useSyncFailToast`).
 * It reads only what it shows (`shown`), so a change to anything else (a
 * write's count while online, the download's progress) doesn't render it
 * again, and it's memoized: the frame rendering doesn't either.
 */
export const SyncIndicator = memo(function SyncIndicator() {
  const state = useSyncState(shown);
  const wide = useSyncExternalStore(subscribeWide, isWide, wideOnServer);
  useSyncFailToast(state?.uploadFailed ?? false);
  if (!state) return null;
  if (!wide && warns(state))
    return (
      <span className="inline-flex" role="status">
        <SyncWarning state={state} />
      </span>
    );
  return (
    <span className="flex items-center gap-1">
      <ConnectionBadge state={state} />
      {state.notSaved > 0 && <NotSavedLink count={state.notSaved} />}
    </span>
  );
});

function ConnectionBadge({ state }: { state: Shown }) {
  const t = useText(frame);
  const note = useConnectionNote(state);
  if (note)
    return (
      <span className="inline-flex" role="status" title={note.hint}>
        <Badge tone={note.alarm ? "warning" : undefined} icon={note.alarm ? TriangleAlert : CloudOff}>
          {note.text}
        </Badge>
      </span>
    );
  if (state.syncing) {
    const spinner = <RefreshCw aria-hidden className={`${ICON_SM} animate-spin`} />;
    return (
      <span className="inline-flex" role="status">
        <span className="inline-flex group-has-[[data-page-back]]/lead:hidden">
          <Badge>
            {spinner}
            {t("sync.syncing")}
          </Badge>
        </span>
        {/* Beside a page's Back (phones) only the icon shows: the word would leave its label no room. */}
        <span className="hidden group-has-[[data-page-back]]/lead:inline-flex">
          <SyncMark label={t("sync.syncing")} badge={<Badge data-syncing-mark="">{spinner}</Badge>}>
            <p className="text-sm font-medium">{t("sync.syncing")}</p>
          </SyncMark>
        </span>
      </span>
    );
  }
  return (
    <span role="status" className="sr-only">
      {t("sync.synced")}
    </span>
  );
}
