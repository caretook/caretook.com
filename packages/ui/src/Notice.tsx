import type { LucideIcon } from "lucide-react";
import type { ReactNode, Ref } from "react";
import type { To } from "react-router";
import type { MessageTone } from "./Message";

import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from "lucide-react";
import { useContext, useEffect, useRef } from "react";
import { UNSAFE_DataRouterContext, useFetchers, useLocation } from "react-router";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { useKitText } from "./kitWords";
import { toneRole } from "./Message";

/** A notice's one action: a link, or a callback. */
export type NoticeAction =
  { label: string; to: To; onAction?: never } | { label: string; onAction: () => void; to?: never };

const TONE: Record<MessageTone, { box: string; words: string; icon: LucideIcon }> = {
  error: { box: "alert-error", words: "text-error-ink", icon: CircleAlert },
  success: { box: "alert-success", words: "text-success-ink", icon: CircleCheck },
  warning: { box: "alert-warning", words: "text-warning-ink", icon: TriangleAlert },
  info: { box: "alert-info", words: "text-info-ink", icon: Info },
};

/**
 * A notice box (offline, deleted, needs a connection, "Invite sent"): a soft
 * alert with an icon (the tone's, or `icon`), the text, an optional action and,
 * with `onDismiss`, a close button last: the action then stands under the text, which
 * two controls beside it would squeeze on a phone.
 * The words take the tone's ink, readable on the tint; the box and its icon keep the tone.
 * Its role follows the tone, as `Message`'s does.
 */
export function Notice({
  tone = "info",
  role,
  icon,
  action,
  onDismiss,
  children,
  className = "",
  ref,
  ...data
}: {
  tone?: MessageTone;
  /**
   * The live-region role, when it must differ from the tone's (a warning that
   * blocks a save); `"none"` for no role at all, inside a caller's own live region that
   * stays mounted (the offline banner).
   */
  role?: "alert" | "status" | "none";
  /** Replaces the tone's icon (decorative: the text says what it is). */
  icon?: LucideIcon;
  action?: NoticeAction;
  /** Closes it: the caller then renders it no more. */
  onDismiss?: () => void;
  children: ReactNode;
  /** Classes for the outer element (a margin), never its look. */
  className?: string;
  /** `useLostFocus`'s. */
  ref?: Ref<HTMLDivElement>;
  /** Data hooks (`data-*`). */
  [attr: `data-${string}`]: string | undefined;
}) {
  const words = useKitText();
  const Icon = icon ?? TONE[tone].icon;
  const act =
    action &&
    (action.to !== undefined ? (
      <Button to={action.to} size="sm">
        {action.label}
      </Button>
    ) : (
      <Button size="sm" onClick={action.onAction}>
        {action.label}
      </Button>
    ));
  return (
    <div
      {...data}
      ref={ref}
      role={role === "none" ? undefined : (role ?? toneRole(tone))}
      className={`alert alert-soft ${TONE[tone].box} items-start text-sm ${className}`.trim()}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className={`min-w-0 grow ${TONE[tone].words}`}>
        {children}
        {onDismiss && act && <div className="mt-2">{act}</div>}
      </div>
      {!onDismiss && act}
      {onDismiss && <IconButton icon={X} label={words.dismiss} onPress={onDismiss} />}
    </div>
  );
}

/** What holds focus while it's open, and gives it back (or drops it) as it closes. A toast isn't one. */
const OVERLAY = 'dialog[open], [role="dialog"], [role="menu"]';
/** React Aria gives focus back a frame after an overlay goes, and `Sheet`'s backstop two after. */
const RESTORE_FRAMES = 3;

/** What has focus; null for nothing: the body, or a dialog that closed with its opener gone (focus stays inside it). */
const focused = () => {
  const el = document.activeElement;
  return el && el !== document.body && el.isConnected && !el.closest("dialog:not([open])") ? el : null;
};

/**
 * For a page whose `Notice` replaces its controls when `gone` turns true (the
 * record was deleted by someone else): focus that went with them goes to the
 * notice's action. Give the notice the returned ref and an `action`.
 *
 * - The action, not the box: the box is a live region, so focusing it would
 *   read its text a second time.
 * - It waits for any dialog, menu or sheet still open to close and give focus
 *   back, and never takes focus from a control that has it.
 * - It moves nothing when the page opens already gone, when nothing has had
 *   focus since it opened, or on a page that is leaving (a navigation or a
 *   submission under way: the delete was made here).
 */
export function useLostFocus(gone: boolean) {
  const notice = useRef<HTMLDivElement>(null);
  const hadFocus = useRef(false);
  const wasGone = useRef(gone);
  const router = useContext(UNSAFE_DataRouterContext)?.router;
  const { key } = useLocation();
  const submitting = useFetchers().some((fetcher) => fetcher.state !== "idle");
  const page = useRef({ key, submitting });
  useEffect(() => {
    page.current = { key, submitting };
  });

  useEffect(() => {
    const note = () => (hadFocus.current ||= !!focused());
    note();
    document.addEventListener("focusin", note);
    return () => document.removeEventListener("focusin", note);
  }, []);

  useEffect(() => {
    if (!gone) wasGone.current = false;
    if (!gone || wasGone.current) return;
    let frame = 0;
    let quiet = 0;
    const leaving = () =>
      page.current.submitting ||
      (!!router &&
        (router.state.navigation.state !== "idle" || router.state.location.key !== page.current.key));
    const step = () => {
      frame = 0;
      // Open: looked at again when the document changes (it closes).
      if (document.querySelector(OVERLAY)) return void (quiet = 0);
      quiet = leaving() ? 0 : quiet + 1;
      if (quiet < RESTORE_FRAMES) return void (frame = requestAnimationFrame(step));
      stop();
      wasGone.current = true;
      if (hadFocus.current && !focused()) notice.current?.querySelector<HTMLElement>("a, button")?.focus();
    };
    const look = () => void (frame ||= requestAnimationFrame(step));
    const changes = new MutationObserver(look);
    const stop = () => {
      changes.disconnect();
      cancelAnimationFrame(frame);
    };
    changes.observe(document.body, { subtree: true, childList: true, attributeFilter: ["open"] });
    look();
    return stop;
  }, [gone, router]);

  return notice;
}
