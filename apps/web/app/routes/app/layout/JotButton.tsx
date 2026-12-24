import { frame } from "@caretook/data/i18n";
import { memo } from "react";
import { JotIcon } from "~/components/quick-entry/JotIcon";
import { JOT } from "~/components/quick-entry/quickEntryCopy";
import { GHOST_BG } from "~/components/ui";
import { useKeyboardOpen } from "~/lib/app-shell/keyboard";
import { useInSetupFlow } from "~/lib/app-shell/setupFlow";
import { openQuickEntry, warmQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { useText } from "~/lib/i18n/useText";
import { useWaitingCount } from "~/lib/scan/waitingScans";

/**
 * The one Jot button (B-1129): Jot's mark (`JotIcon`, a `primary` disc) with
 * a thin white rim (`jot-glow`, app.css), named Jot,
 * opening the quick entry sheet (`openQuickEntry`; pressing it readies the
 * sheet first, `warmQuickEntry`). No text beside it, on the
 * user's word. The kit's `Button` has no raised-circle form, so it's a plain
 * button styled here. Two places:
 *
 * - `bar`: the phone tab bar's raised circle (`data-tab-bar-jot`,
 *   `--tab-bar-jot` wide); `TabBar` places it. On hover, focus and press it
 *   takes the kit's ghost fill (`GHOST_BG`), the one hover look of every quiet
 *   control, and the disc shrinks so the fill shows as a ring around it
 *   (`jot-ring`, app.css: a rule there, not classes here, keeps the app
 *   bundle under its budget); at rest the disc fills it.
 * - `corner`: from `sm`, fixed lower right (`data-jot-corner`,
 *   `--jot-corner` wide, 1.5rem in plus the safe area), under modals (`z-40`);
 *   it fades while pressed. It hides while the
 *   on-screen keyboard is open (`useKeyboardOpen`), like the tab bar.
 *   Toasts stop short of it, beside it (app.css). In a group's setup flow
 *   (`useInSetupFlow`) the corner button renders nothing (B-2083).
 *
 * It wears a count of what waits in Jot unsaved (`useWaitingCount`), so a line left there isn't forgotten.
 *
 * Memoized: it reads its group from `groupId`, not the route, so a render of the
 * frame with the same props doesn't render it again.
 */
export const JotButton = memo(function JotButton({
  place,
  groupId,
  className = "",
}: {
  place: "bar" | "corner";
  /** The group whose page it's on (its setup flow hides the corner button). */
  groupId: string;
  className?: string;
}) {
  const keyboard = useKeyboardOpen();
  const inFlow = useInSetupFlow(groupId);
  const t = useText(frame);
  const waiting = useWaitingCount(groupId);
  const corner = place === "corner";
  const hidden = corner && keyboard;
  if (corner && inFlow) return null;
  const name = waiting ? t("jotWaiting", { count: waiting }) : JOT;
  return (
    <button
      type="button"
      onPointerDown={warmQuickEntry}
      onClick={openQuickEntry}
      aria-haspopup="dialog"
      aria-label={name}
      title={name}
      data-tab-bar-jot={corner ? undefined : ""}
      data-jot-corner={corner ? "" : undefined}
      aria-hidden={hidden || undefined}
      inert={hidden}
      className={`jot-glow flex items-center justify-center rounded-full focus-visible:outline-offset-3! focus-visible:outline-base-content! motion-safe:transition-transform motion-safe:duration-(--motion) motion-safe:ease-(--motion-ease) ${
        corner
          ? `fixed right-[calc(1.5rem+env(safe-area-inset-right,0px))] bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] z-40 size-(--jot-corner) max-sm:hidden print:hidden ${
              hidden ? "translate-y-[calc(100%+3rem)]" : "active:opacity-75 motion-safe:hover:scale-105"
            }`
          : `jot-ring size-(--tab-bar-jot) ${GHOST_BG}`
      } ${className}`}
    >
      <JotIcon className="pointer-events-none size-full" />
      {waiting > 0 && (
        <span
          aria-hidden="true"
          className="bg-warning text-warning-content pointer-events-none absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold tabular-nums"
          data-jot-waiting=""
        >
          {waiting > 9 ? "9+" : waiting}
        </span>
      )}
    </button>
  );
});
