import { JotIcon } from "~/components/quick-entry/JotIcon";
import { JOT } from "~/components/quick-entry/quickEntryCopy";
import { GHOST_BG } from "~/components/ui";
import { useKeyboardOpen } from "~/lib/app-shell/keyboard";
import { openQuickEntry, warmQuickEntry } from "~/lib/assistant/quickEntryOpen";

/**
 * The one Jot button (B-1129): Jot's mark (`JotIcon`, a `primary` disc) with
 * a thin white rim and a `primary` glow (`jot-glow`, app.css), named Jot,
 * opening the quick entry sheet (`openQuickEntry`; pressing it readies the
 * sheet first, `warmQuickEntry`). No text beside it, on the
 * user's word. The kit's `Button` has no raised-circle form, so it's a plain
 * button styled here. Two places:
 *
 * - `bar`: the phone tab bar's raised circle (`data-tab-bar-jot`,
 *   `--tab-bar-jot` wide); `TabBar` places it. On hover, focus and press it
 *   takes the kit's ghost fill (`GHOST_BG`), the one hover look of every quiet
 *   control, and the disc shrinks to `RING_SCALE` of the button so the fill
 *   shows as a ring around it; at rest the disc fills it, as before.
 * - `corner`: from `sm`, fixed lower right (`data-jot-corner`, 56px,
 *   1.5rem in plus the safe area), under modals (`z-40`). It hides while the
 *   on-screen keyboard is open (`useKeyboardOpen`), like the tab bar.
 *   Toasts stop short of it, beside it (app.css).
 */
/** The bar disc's size on hover, focus and press: about a 5px ring of fill shows around it. */
const RING_SCALE = "group-hover/jot:scale-85 group-focus-visible/jot:scale-85 group-active/jot:scale-85";

export function JotButton({ place, className = "" }: { place: "bar" | "corner"; className?: string }) {
  const keyboard = useKeyboardOpen();
  const corner = place === "corner";
  const hidden = corner && keyboard;
  return (
    <button
      type="button"
      onPointerDown={warmQuickEntry}
      onClick={openQuickEntry}
      aria-haspopup="dialog"
      aria-label={JOT}
      title={JOT}
      data-tab-bar-jot={corner ? undefined : ""}
      data-jot-corner={corner ? "" : undefined}
      aria-hidden={hidden || undefined}
      inert={hidden}
      className={`group/jot jot-glow flex items-center justify-center rounded-full focus-visible:outline-offset-3! focus-visible:outline-base-content! motion-safe:transition-transform motion-safe:duration-(--motion) motion-safe:ease-(--motion-ease) ${
        corner
          ? `fixed right-[calc(1.5rem+env(safe-area-inset-right,0px))] bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] z-40 size-14 max-sm:hidden print:hidden ${
              hidden ? "translate-y-[calc(100%+3rem)]" : "motion-safe:hover:scale-105"
            }`
          : `size-(--tab-bar-jot) ${GHOST_BG}`
      } ${className}`}
    >
      <JotIcon
        className={`pointer-events-none size-full ${
          corner
            ? ""
            : `${RING_SCALE} motion-safe:transition-transform motion-safe:duration-(--motion) motion-safe:ease-(--motion-ease)`
        }`}
      />
    </button>
  );
}
