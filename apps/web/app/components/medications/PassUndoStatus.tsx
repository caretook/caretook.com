import { useEffect, useState, useSyncExternalStore } from "react";
import { common } from "@caretook/data/i18n";
import { Button, holdSheets } from "~/components/ui";
import { useMessageText } from "~/lib/i18n/errorText";
import { useText } from "~/lib/i18n/useText";
import { endUndo, subscribeUndo, undoFor } from "~/lib/medications/passUndo";
import { undoPassLog } from "./usePassLog";

const noOffer = () => null;

/** The Undo offered in this group and `place` while its time lasts, and the press that takes it back. */
export function usePassUndo(groupId: string, place: string | null = null) {
  const shown = useSyncExternalStore(subscribeUndo, () => undoFor(groupId, { place }), noOffer);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Ends itself when its time is up.
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => endUndo(shown.key), Math.max(0, shown.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [shown]);

  const undo = () => {
    if (!shown) return;
    setBusy(true);
    setError(null);
    void holdSheets(undoPassLog(shown.key, shown.doseIds, shown.entryIds))
      .then((result) => !result.ok && setError(result.error))
      .finally(() => setBusy(false));
  };
  return { shown, error, busy, undo };
}

/**
 * The Undo after Given all: "Morning logged · Undo" in one polite status
 * line for about 20 s (`lib/medications/passUndo.ts`), for this group's last round
 * (an Undo toast leaves it be).
 * Undo soft-deletes exactly the doses it wrote; the pass is open again
 * (quick entry's: every entry its line wrote).
 * The live region is always rendered (empty when there's nothing to undo),
 * so the announcement isn't lost. Today, the Dose sheet and the timeline's
 * medication strip each mount one.
 */
export function PassUndoStatus({
  groupId,
  place = null,
  className = "",
}: {
  groupId: string;
  /** Show only offers made here (`offerUndo`'s `place`); left out, Given all's from the medication screens. */
  place?: string | null;
  className?: string;
}) {
  const t = useText(common);
  const said = useMessageText();
  const { shown, error, busy, undo } = usePassUndo(groupId, place);

  return (
    <div role="status" aria-live="polite" className={className} data-pass-undo={shown ? "" : undefined}>
      {shown && (
        <p className="rounded-box bg-info/10 flex items-center justify-between gap-3 px-3 py-2 text-sm">
          <span data-pass-undo-label>{shown.label}</span>
          <Button variant="ghost" size="sm" busy={busy} data-pass-undo-button="" onClick={undo}>
            {t("kit.undo")}
          </Button>
        </p>
      )}
      {error && <p className="text-error-ink text-sm">{said(error)}</p>}
    </div>
  );
}
