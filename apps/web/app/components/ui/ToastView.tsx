import type { CSSProperties } from "react";
import type { QueuedToast } from "react-aria-components";
import type { ToastContent } from "./toastQueue";

import { X } from "lucide-react";
import { memo, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import {
  Text,
  UNSTABLE_Toast as AriaToast,
  UNSTABLE_ToastContent as AriaToastContent,
  UNSTABLE_ToastList as AriaToastList,
  UNSTABLE_ToastRegion as AriaToastRegion,
} from "react-aria-components";
import { useViewportInsets } from "~/lib/app-shell/keyboard";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import {
  dismissToast,
  finishExit,
  isExiting,
  markShown,
  queue,
  runToastAction,
  setOnHide,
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
 * taking focus; hovering or focusing the region pauses the time of all of them.
 * Up to three stack, the newest on top, so one coming moves none under a
 * finger. A stack too tall for the screen scrolls (app.css). Each fades in and out
 * on `--motion` (at once under "reduce motion"), inert while it fades out.
 * The x stays at the top right, level with the message's first line (as tall
 * as the x: its padding); the actions share that line while they fit, else
 * wrap together under the message, and a label wider than the toast wraps.
 * Its actions are primary, but for a `secondAction`: a ghost button, with no
 * ring. Its fill is the current nav item's tint, opaque, and it rings its
 * primary actions in dark so they read on it (app.css, `--toast-fill`).
 * On phones the page gets room at its end for the stack (`stackRegion`), and a
 * centred sheet moves up out of its way (app.css).
 * Over an open `Sheet` it rises above it (app.css); React Aria's top-layer
 * mark on the region keeps it from being hidden, inert or an outside press,
 * F6 goes to it, and a used toast gives its focus back (`leaveToast`).
 * It renders nothing on the server and while no toast is queued.
 */
export const ToastRegionView = memo(function ToastRegionView() {
  const { top, bottom } = useViewportInsets();
  return (
    <AriaToastRegion
      queue={queue}
      ref={stackRegion}
      data-toast-region=""
      className="toast toast-center z-40 print:hidden"
      style={{ "--toast-keyboard": `${bottom}px`, "--toast-panned": `${top}px` } as CSSProperties}
    >
      <AriaToastList<ToastContent> className="contents">
        {({ toast }) => <ToastItem toast={toast} />}
      </AriaToastList>
    </AriaToastRegion>
  );
});

/**
 * The toasts float over the page, so while any show on a phone the page gets
 * room at its end (app.css, from `--toast-height`, the whole stack's) and its
 * last control can scroll clear. The region outlives a change of toast and
 * this follows its height through every resize, so a newer toast never drops
 * the room and takes it back (which would move a page scrolled to its end).
 */
function stackRegion(region: HTMLDivElement | null) {
  if (!region) return;
  const root = document.documentElement;
  // Later values come from the observer's own size (the content box, which leaves out the padding), so
  // no change reads style or layout. Its first callback only arrives after the next frame, though, and
  // a sheet needs its end room in the frame the toast shows: so the one read is here, as the region
  // mounts, never on a change.
  const { paddingTop, paddingBottom } = getComputedStyle(region);
  const first = region.getBoundingClientRect().height - parseFloat(paddingTop) - parseFloat(paddingBottom);
  let written = `${first}px`;
  root.style.setProperty("--toast-height", written);
  const observer = new ResizeObserver(([entry]) => {
    if (!entry) return;
    const height = entry.contentBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
    const value = `${height}px`;
    if (value === written) return;
    written = value;
    root.style.setProperty("--toast-height", value);
  });
  observer.observe(region);
  const cameFrom = ({ relatedTarget }: FocusEvent) => {
    if (!region.contains(relatedTarget as Node | null)) focusedBefore = relatedTarget;
  };
  region.addEventListener("focusin", cameFrom);
  setOnHide(leaveToast);
  return () => {
    observer.disconnect();
    region.removeEventListener("focusin", cameFrom);
    setOnHide(null);
    focusedBefore = null;
    root.style.removeProperty("--toast-height");
  };
}

/** What had focus before it moved into the region. */
let focusedBefore: EventTarget | null = null;

/**
 * A toast with focus, about to go: focus goes back to what had it before it
 * moved into the region, so typing goes on there. When that can't take it, a
 * keyboard user goes on to the next toast; else focus leaves, so the other
 * toasts' time runs on. Over an open sheet only what's in the sheet gets it
 * back; otherwise the sheet takes it on its dialog.
 */
function leaveToast(toast: Element) {
  const at = document.activeElement;
  if (!(at instanceof HTMLElement) || !toast.contains(at)) return;
  const sheet = document.querySelector('[data-sheet="panel"]');
  if (focusedBefore instanceof HTMLElement && (!sheet || focusedBefore.closest('[data-sheet="panel"]'))) {
    focusedBefore.focus({ preventScroll: true });
    if (document.activeElement !== at) return;
  }
  const next =
    !sheet && at.matches(":focus-visible")
      ? [...document.querySelectorAll<HTMLElement>("[data-toast]:not([inert], [data-exiting])")].find(
          (el) => el !== toast,
        )
      : undefined;
  if (next) next.focus({ preventScroll: true });
  else at.blur();
}

/** How long past its fade's length a closing toast waits for the fade to say it has ended. */
const FADE_SLACK_MS = 100;

function ToastItem({ toast }: { toast: QueuedToast<ToastContent> }) {
  const t = useText(common);
  const ref = useRef<HTMLDivElement>(null);
  const exiting = useSyncExternalStore(
    subscribeExit,
    () => isExiting(toast.key),
    () => false,
  );
  const { message, actions, data, nudge } = toast.content;

  useLayoutEffect(() => {
    if (ref.current) return markShown(toast.key, ref.current);
  }, [toast.key]);

  // React Aria starts its time as it appears, though the region is hovered or has focus.
  useEffect(() => {
    if (queue.paused) toast.timer?.pause();
  }, [toast.timer]);

  // Close for good once the fade out has finished (none under reduced motion),
  // or by the clock at its length: a page drawing no frames (hidden, or
  // starved) never finishes it, and the toast would stay, inert, until it did.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!exiting || !el) return;
    leaveToast(el);
    el.inert = true;
    const animations = el.getAnimations?.() ?? [];
    if (animations.length === 0) {
      finishExit(toast.key);
      return;
    }
    let live = true;
    const finish = () => live && finishExit(toast.key);
    const ends = animations.map((a) => Number(a.effect?.getComputedTiming().endTime));
    const fade = Math.max(...ends.map((end) => (Number.isFinite(end) ? end : 0)));
    const timer = window.setTimeout(finish, fade + FADE_SLACK_MS);
    void Promise.all(animations.map((a) => a.finished))
      .catch(() => undefined)
      .then(finish);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [exiting, toast.key]);

  return (
    <AriaToast
      toast={toast}
      ref={ref}
      {...data}
      data-toast=""
      data-exiting={exiting || undefined}
      className={`alert text-base-content border-(--toast-edge) bg-(--toast-fill) flex items-start gap-2 pr-2 shadow-lg outline-offset-2 ${nudge ? "py-1 text-sm" : "py-2"}`}
    >
      <div className="flex min-w-0 grow flex-wrap items-center gap-x-2">
        <AriaToastContent className={`min-w-0 grow wrap-anywhere ${nudge ? "py-1" : "py-1.5"}`}>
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
