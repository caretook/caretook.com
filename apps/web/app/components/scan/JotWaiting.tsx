import { frame } from "@caretook/data/i18n";
import { JotCount, JotIcon } from "~/components/quick-entry/JotIcon";
import { GHOST_BG } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { resumeQuickEntry, useQuickEntryOffered, useQuickEntryOpen } from "~/lib/assistant/quickEntryOpen";
import { useText } from "~/lib/i18n/useText";
import { useWaitingCount } from "~/lib/scan/waitingScans";

/**
 * The way to what waits in Jot from a form that covers the frame's own Jot button (B-3686): Jot's mark with the
 * same count and name as that button (`JotButton`), beside the form's Scan button, and only while something
 * waits and the frame offers Jot. It opens Jot over the form, with no keyboard: what waits is looked at first.
 */
export function JotWaiting() {
  const t = useText(frame);
  const group = useGroup();
  const offered = useQuickEntryOffered();
  const open = useQuickEntryOpen();
  const waiting = useWaitingCount(group.id);
  if (!offered || !waiting) return null;
  const name = t("jotWaiting", { count: waiting });
  return (
    <button
      type="button"
      onClick={resumeQuickEntry}
      aria-haspopup="dialog"
      aria-label={name}
      title={name}
      // Jot is over the form then, and the button under it.
      inert={open}
      data-jot-door=""
      className={`jot-glow jot-ring relative flex size-10 shrink-0 items-center justify-center rounded-full focus-visible:outline-offset-3! focus-visible:outline-base-content! ${GHOST_BG}`}
    >
      <JotIcon className="pointer-events-none size-full" />
      <JotCount count={waiting} />
    </button>
  );
}
