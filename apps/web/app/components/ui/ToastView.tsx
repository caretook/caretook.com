import type { CSSProperties } from "react";
import type { QueuedToast } from "react-aria-components";
import type { ToastContent } from "./toastQueue";

import { X } from "lucide-react";
import { memo, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import {
  Text,
  UNSTABLE_Toast as AriaToast,
  UNSTABLE_ToastContent as AriaToastContent,
  UNSTABLE_ToastList as AriaToastList,
  UNSTABLE_ToastRegion as AriaToastRegion,
} from "react-aria-components";
import { useKeyboardInset } from "~/lib/app-shell/keyboard";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import {
  dismissToast,
  exitingKey,
  finishExit,
  markShown,
  queue,
  runToastAction,
  subscribeExit,
} from "./toastQueue";
import { common } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";

/**
 * The toast region itself, loaded on demand by `ToastRegion` (Toast.tsx) so
 * React Aria's toast parts stay off the /app layout's first load. A fixed `region` landmark ("Notifications")
 * at the bottom, centred, above the tab bar while there is one and above the
 * on-screen keyboard while it's open (app.css, `[data-toast-region]`); hidden
 * in print. Each toast is a React Aria toast: its message an `alert`, never
 * taking focus; hovering or focusing it pauses its time. It fades in and out
 * on `--motion` (at once under "reduce motion"), inert while it fades out.
 * The x stays at the top right, level with the message's first line (as tall
 * as the x: its padding); the actions share that line while they fit, else
 * wrap together under the message, and a label wider than the toast wraps.
 * Its actions are primary, but for a `secondAction`: a ghost button, with no
 * ring. Its fill is the current nav item's tint, opaque, and it rings its
 * primary actions in dark so they read on it (app.css, `--toast-fill`).
 * On phones the page gets room at its end for it (`roomForToast`).
 * Over an open `Sheet` it rises above it (app.css); React Aria's top-layer
 * mark on the region keeps it from being hidden, inert or an outside press,
 * F6 goes to it, and a used toast gives its focus back to the sheet.
 * It renders nothing on the server and while no toast is queued.
 */
export const ToastRegionView = memo(function ToastRegionView() {
  const keyboard = useKeyboardInset();
  return (
    <AriaToastRegion
      queue={queue}
      ref={roomForToast}
      data-toast-region=""
      className="toast toast-center z-40 print:hidden"
      style={{ "--toast-keyboard": `${keyboard}px` } as CSSProperties}
    >
      <AriaToastList<ToastContent> className="contents">
        {({ toast }) => <ToastItem toast={toast} />}
      </AriaToastList>
    </AriaToastRegion>
  );
});

/**
 * A toast floats over the page, so while one shows on a phone the page gets
 * room at its end (app.css, from `--toast-height`) and its last control can
 * scroll clear. The region outlives a change of toast and this follows its
 * height through every resize, so a newer toast never drops the room and
 * takes it back (which would move a page scrolled to its end). For the same
 * reason a shorter toast coming after a taller one keeps the taller one's
 * room; the room goes with the last toast.
 */
function roomForToast(region: HTMLDivElement | null) {
  if (!region) return;
  const root = document.documentElement;
  let current: Element | null = null;
  let least = 0;
  let height = 0;
  const fit = () => {
    const shown = region.querySelector("[data-toast]");
    if (shown !== current) {
      current = shown;
      least = height;
    }
    height = Math.max(least, region.getBoundingClientRect().height);
    root.style.setProperty("--toast-height", `${height}px`);
  };
  fit();
  const observer = new ResizeObserver(fit);
  observer.observe(region);
  const cameFrom = ({ relatedTarget }: FocusEvent) => {
    if (!region.contains(relatedTarget as Node | null)) focusedBefore = relatedTarget;
  };
  region.addEventListener("focusin", cameFrom);
  return () => {
    observer.disconnect();
    region.removeEventListener("focusin", cameFrom);
    focusedBefore = null;
    root.style.removeProperty("--toast-height");
  };
}

/** What had focus before it moved into the region. */
let focusedBefore: EventTarget | null = null;

/**
 * A toast with focus, about to go inert, over an open sheet: focus goes back
 * to what had it in the sheet. Going inert first, the toast would lose it and
 * the sheet take it on its dialog, so typing wouldn't go on in the field. When
 * what had it can't take it, the dialog is where it goes.
 */
function focusSheet(toast: Element) {
  if (!(focusedBefore instanceof HTMLElement) || !toast.contains(document.activeElement)) return;
  if (focusedBefore.closest('[data-sheet="panel"]')) focusedBefore.focus({ preventScroll: true });
}

function ToastItem({ toast }: { toast: QueuedToast<ToastContent> }) {
  const t = useText(common);
  const ref = useRef<HTMLDivElement>(null);
  const exiting = useSyncExternalStore(subscribeExit, exitingKey, () => null) === toast.key;
  const { message, actions, data } = toast.content;

  useLayoutEffect(() => {
    markShown(toast.key, true);
    return () => {
      markShown(toast.key, false);
      finishExit(toast.key);
    };
  }, [toast.key]);

  // Close for good once the fade out has finished (none under reduced motion).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!exiting || !el) return;
    focusSheet(el);
    el.inert = true;
    const animations = el.getAnimations?.() ?? [];
    if (animations.length === 0) {
      finishExit(toast.key);
      return;
    }
    let live = true;
    void Promise.all(animations.map((a) => a.finished))
      .catch(() => undefined)
      .then(() => live && finishExit(toast.key));
    return () => {
      live = false;
    };
  }, [exiting, toast.key]);

  return (
    <AriaToast
      toast={toast}
      ref={ref}
      {...data}
      data-toast=""
      data-exiting={exiting || undefined}
      className="alert text-base-content border-(--toast-edge) bg-(--toast-fill) flex items-start gap-2 py-2 pr-2 shadow-lg outline-offset-2"
    >
      <div className="flex min-w-0 grow flex-wrap items-center gap-x-2">
        <AriaToastContent className="min-w-0 grow py-1.5 wrap-anywhere">
          <Text slot="title">{message}</Text>
        </AriaToastContent>
        {actions.length > 0 && (
          <div className="flex max-w-full flex-wrap gap-2">
            {actions.map((action) => (
              <span
                key={action.label}
                data-toast-action=""
                className={`rounded-field inline-flex max-w-full ${action.second ? "" : "ring ring-(--toast-ring)"}`}
              >
                <Button
                  variant={action.second ? "ghost" : "primary"}
                  size="sm"
                  className="h-auto min-h-(--size) min-w-0 shrink py-1 wrap-anywhere"
                  onClick={() => runToastAction(toast, action)}
                >
                  {action.label}
                </Button>
              </span>
            ))}
          </div>
        )}
      </div>
      <IconButton icon={X} label={t("kit.dismiss")} onPress={() => dismissToast(toast.key)} />
    </AriaToast>
  );
}
