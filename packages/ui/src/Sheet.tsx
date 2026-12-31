import type { ComponentProps, CSSProperties, ReactNode } from "react";

import { X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog, Heading, Modal, ModalOverlay } from "react-aria-components";
import { IconButton } from "./IconButton";
import { useSheetChanges } from "./useSheetChanges";
import { useSheetSwipe } from "./useSheetSwipe";
import { useViewportInsets } from "./viewport";
import { ConfirmDialog } from "./ConfirmDialog";
import { InSheet } from "./Help";
import { NavigationHold, useSheetExit } from "./useSheetExit";
import { useKitText } from "./kitWords";

/** What had focus as the sheet mounted. A menu item is gone by the close, so its menu's trigger instead. */
function findOpener() {
  if (typeof document === "undefined") return null;
  const active = document.activeElement;
  const trigger = active?.closest<HTMLElement>('[role="menu"]')?.dataset.menuOf;
  return (trigger && document.querySelector(`[data-menu-trigger="${CSS.escape(trigger)}"]`)) || active;
}

/**
 * The rendered height of the element the returned callback ref is put on, kept
 * current as it grows and shrinks; null until it is measured.
 */
function useMeasuredHeight(on: boolean) {
  const [height, setHeight] = useState<number | null>(null);
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      if (!on || !el) return;
      const measure = () => setHeight(el.getBoundingClientRect().height);
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(el);
      return () => observer.disconnect();
    },
    [on],
  );
  return [height, ref] as const;
}

/**
 * React Aria's `Dialog`, with focus inside it as soon as it mounts. After a
 * focus move with no press or key (a dialog that just closed) or a screen
 * reader's press, React Aria holds focus back until every transition ends, so
 * VoiceOver doesn't scroll to a panel still off screen; an Escape before that
 * went to the page body and was lost. A sheet only fades in place, so there is
 * nothing to wait for. This effect is the parent's, so it runs after React
 * Aria's own: a field that took focus keeps it, and React Aria still focuses
 * the dialog again half a second on, for VoiceOver to read its title.
 */
function FocusedDialog(props: ComponentProps<typeof Dialog>) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.contains(document.activeElement)) dialog.focus({ preventScroll: true });
  }, []);
  return <Dialog {...props} ref={ref} />;
}

/** Inside the panel, so its listeners come and go with it. */
function SheetSwipe(props: Parameters<typeof useSheetSwipe>[0]) {
  useSheetSwipe(props);
  return null;
}

// The mask: a dark tint of primary over a light blur (`--sheet-scrim`, `--sheet-blur`, theme.css), a dialog's too.
const OVERLAY = "fixed inset-0 z-50 flex justify-center bg-(--sheet-scrim) backdrop-blur-(--sheet-blur)";
// Below `sm` the full sheet starts at the top of the visible area (`--sheet-top`), not the layout's.
const FULL_OVERLAY = `${OVERLAY} items-stretch pt-(--sheet-top) sm:items-center sm:p-4`;
const CENTER_OVERLAY = `${OVERLAY} items-center pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))]`;
// The strip under the phone's clock is the panel's top border: it doesn't scroll, what scrolls is cut off below it,
// and, transparent, it shows the panel's own colour.
const FULL_PANEL =
  "bg-base-100 sm:rounded-box h-[calc(100dvh-var(--sheet-top))] w-full overflow-y-auto overscroll-contain border-t-[length:env(safe-area-inset-top)] border-t-transparent pt-[max(0rem,0.75rem-env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] shadow-xl sm:h-auto sm:max-h-[92dvh] sm:max-w-lg sm:border-t-0 sm:pt-0";
// A card's title and Close sit in its top padding: the padding is 44px on
// every side (`p-11`), the title row fills the top band, and Close (32px, its
// hit area 44px) is centred in the top-right corner's 44px square, so the
// content is as far from the top edge as from the sides and bottom. The title
// starts as far from the left edge as Close's X ends from the right. A title
// that wraps pushes the content down rather than overlapping it. The full
// placement does the same from `sm`, where it is a card too; below `sm` it is
// the whole screen, with no card edge to even out and every pixel of width
// needed for its forms, so it keeps its narrow insets and the row above the
// content.
const CENTER_HEADER = "-mx-(--sheet-inset) flex min-h-11 items-center justify-between gap-2 pl-3.5";
const FULL_HEADER = "mb-1.5 flex items-center justify-between gap-2 sm:mb-0 sm:min-h-11 sm:pl-3.5";
// The full placement's side and bottom padding from `sm`, and the header's reach back over it.
const FULL_INSET = {
  default: { panel: "sm:px-11 sm:pb-11", header: "sm:-mx-11" },
  title: { panel: "sm:px-3.5 sm:pb-3.5", header: "sm:-mx-3.5" },
} as const;
// The card's side padding is `--sheet-inset`, shared with its content: see `SHEET_BLEED`.
const CENTER_PANEL =
  "bg-base-100 rounded-box max-h-full w-full max-w-lg overflow-y-auto overscroll-contain shadow-xl motion-safe:transition-[height] motion-safe:duration-(--motion) motion-safe:ease-(--motion-ease)";
const CENTER_INSET = "[--sheet-inset:2.75rem]";
const NARROW_INSET = "[--sheet-inset:1rem] sm:[--sheet-inset:2.75rem]";
// The title's own start (`CENTER_HEADER`'s `pl-3.5`), so title and content share one left edge.
const TITLE_INSET = "[--sheet-inset:0.875rem]";
const INSET = { default: CENTER_INSET, narrow: NARROW_INSET, title: TITLE_INSET } as const;

/**
 * `placement="full"` (the default): the full screen on phones (below `sm`: the whole viewport, no gap above for
 * the header, the safe-area insets kept, its own scroll, its top the visible area's:
 * `useViewportInsets`), a centered dialog on
 * wider screens (`inset="title"` lines its content up with the title there, as
 * a filter sheet's), named by its
 * `title` (React Aria: focus moves in and is trapped, Escape, a tap outside
 * and Close close it, and focus returns to the opener). Its overlay is
 * `z-50`, above the tab bar (`z-40`).
 *
 * There a swipe down closes it too, just as Close does (`useSheetSwipe`),
 * unless `outsideCloses` is false.
 *
 * `placement="center"`: a centred card at every width, inset from the edges
 * (at most `max-w-lg`). Its height is its content's, up to the visible area
 * between the top safe-area inset and the on-screen keyboard
 * (`useViewportInsets`), and it is centred in that space, scrolling inside
 * past it (it shrinks, never sliding above the top). As the content grows or shrinks the height
 * follows on `--motion` (at once under "reduce motion").
 *
 * A centred card shares two measures with its content: `--sheet-inset`, its
 * side padding (`SHEET_BLEED` spans past it), and `--sheet-height`, the most
 * height it can take. `titleButton` shows in the title's place, for a title
 * that is itself a button (Jot's, with its ?); the heading is then read only.
 * Its side and bottom padding is 2.75rem; `inset="narrow"` makes it 1rem below
 * `sm`, for a card whose content needs the width (Jot's); `inset="title"`
 * makes it 0.875rem at every width, so the content lines up with the title
 * (a filter sheet's).
 *
 * Sheets are routes, so they usually close by unmounting. React Aria then
 * returns focus only when its own bookkeeping allows; as a backstop, if focus
 * is left on the page body, it goes back to whatever had it when the sheet
 * mounted.
 *
 * It closes the way it opened (`useSheetExit`): a dismissal plays the exit and
 * then calls `onOpenChange(false)`; a navigation that changes the path is held
 * for the exit. Under "reduce motion" nothing is held.
 *
 * `guardChanges` (a sheet that edits data): once its form differs from where
 * it started, Close, Escape, a tap outside and Back ask "Discard changes?"
 * first. A save and the form's own Cancel don't ask, nor does a value a sync
 * put there. Back from a sheet on top asks for a changed one under it. A
 * caller whose record was deleted elsewhere passes `false` before closing. A
 * small form inside any sheet marks its own draft: `data-sheet-unsaved`.
 */
export function Sheet({
  isOpen,
  onOpenChange,
  title,
  titleButton,
  guardChanges = false,
  placement = "full",
  outsideCloses = true,
  inset,
  className = "",
  children,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** A button that shows the title itself, in the heading's place (a small ghost `Button` with `HIT_AREA`). */
  titleButton?: ReactNode;
  /** `true` watches the whole sheet; a selector watches just that form (a sheet that also lists and saves). */
  guardChanges?: boolean | string;
  placement?: "full" | "center";
  /** `false`: neither a tap outside nor a swipe down closes it (work in it that a slip would lose); Close and Escape still do. */
  outsideCloses?: boolean;
  /**
   * `title`: the content lines up with the title (a full sheet's does below `sm` anyway).
   * `narrow`, a centred card only: less padding at phone width.
   */
  inset?: "narrow" | "title";
  /** Classes for the panel (the overlay is the kit's: `--sheet-scrim`). */
  className?: string;
  children: ReactNode;
}) {
  const [opener] = useState(findOpener);
  useEffect(
    () => () => {
      // After React Aria's own restore (the next frame).
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (document.activeElement !== document.body) return;
          if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected) opener.focus();
        }),
      );
    },
    [opener],
  );

  const panelRef = useRef<HTMLDivElement>(null);
  const hasChanges = useSheetChanges(panelRef, guardChanges, isOpen);
  const { closing, dismiss, asking, keepEditing, discard, hold } = useSheetExit({
    isOpen,
    onOpenChange,
    panelRef,
    hasChanges,
  });

  const words = useKitText();
  const center = placement === "center";
  const fullInset = FULL_INSET[inset === "title" ? "title" : "default"];
  const visible = useViewportInsets();
  const [contentHeight, contentRef] = useMeasuredHeight(center && isOpen);

  const body = (
    <FocusedDialog className="outline-none">
      {({ close }) => (
        <>
          <div className={center ? CENTER_HEADER : `${FULL_HEADER} ${fullInset.header}`} data-sheet-title="">
            <Heading slot="title" className={titleButton ? "sr-only" : "min-w-0 text-lg font-semibold"}>
              {title}
            </Heading>
            {titleButton && (
              <div className={`mr-auto min-w-0 ${center ? "my-1.5" : "sm:my-1.5"}`}>{titleButton}</div>
            )}
            <IconButton
              label={words.close}
              icon={X}
              onPress={close}
              hitArea
              className={center ? "m-1.5" : "sm:m-1.5"}
            />
          </div>
          {children}
          {/* An unguarded sheet asks too, for a changed sheet under it that Back would close. */}
          {(guardChanges !== false || asking) && (
            <ConfirmDialog
              open={asking}
              title={words.discardTitle}
              message={words.discardMessage}
              confirmLabel={words.discard}
              cancelLabel={words.keepEditing}
              onConfirm={discard}
              onClose={keepEditing}
            />
          )}
        </>
      )}
    </FocusedDialog>
  );

  return (
    <InSheet value>
      <ModalOverlay
        // While the exit plays, React Aria sees it closed but kept (exiting): the
        // page under it is no longer inert and focus no longer trapped, so a tap
        // during the exit reaches what's under it. It stays mounted, so a caller
        // that keeps it open gets the same sheet back.
        isOpen={isOpen && !closing}
        isExiting={isOpen && closing}
        onOpenChange={dismiss}
        isDismissable
        shouldCloseOnInteractOutside={() => outsideCloses}
        data-sheet="overlay"
        data-closing={closing || undefined}
        data-placement={placement}
        className={center ? CENTER_OVERLAY : FULL_OVERLAY}
        // The card is centred in the visible area: below its top (scrolled down
        // `visible.top` inside the layout viewport in iOS's installed app) and the
        // top safe-area inset, above the keyboard. Padding only by the keyboard
        // let the installed app's scroll carry the card's top under the status bar.
        // A full one, below `sm`, starts `visible.top` down too: laid out from the
        // layout's top, with the visible area scrolled down inside it (the
        // installed app on iOS, after the keyboard or with it up as Jot's Edit
        // opens a sheet), its title and first fields opened above the screen, as
        // if scrolled down. Its bottom stays the layout's, so a keyboard is as before.
        style={
          center
            ? ({
                "--sheet-height": `calc(100dvh - 2rem - env(safe-area-inset-top) - env(safe-area-inset-bottom) - ${visible.top + visible.bottom}px)`,
                paddingTop: `calc(max(1rem, env(safe-area-inset-top)) + ${visible.top}px)`,
                paddingBottom: `calc(max(1rem, env(safe-area-inset-bottom)) + ${visible.bottom}px)`,
              } as CSSProperties)
            : ({ "--sheet-top": `${visible.top}px` } as CSSProperties)
        }
      >
        {hold && <NavigationHold {...hold} />}
        <Modal
          ref={panelRef}
          data-sheet="panel"
          data-closing={closing || undefined}
          className={`${
            center ? `${CENTER_PANEL} ${INSET[inset ?? "default"]}` : `${FULL_PANEL} ${fullInset.panel}`
          } ${className}`.trim()}
          style={center && contentHeight !== null ? { height: contentHeight } : undefined}
        >
          {!center && outsideCloses && (
            <SheetSwipe
              panelRef={panelRef}
              busy={!isOpen || closing || asking}
              asks={hasChanges}
              dismiss={() => dismiss(false)}
            />
          )}
          {/* One box for both placements, so a sheet that grows from a card to full keeps what it holds. */}
          <div
            ref={center ? contentRef : undefined}
            className={center ? "px-(--sheet-inset) pb-(--sheet-inset)" : "contents"}
          >
            {body}
          </div>
        </Modal>
      </ModalOverlay>
    </InSheet>
  );
}
