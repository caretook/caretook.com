import type { FocusEvent, RefObject } from "react";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { IconButton, SURFACE } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { dismissTips, takeTipsFocus } from "~/lib/assistant/quickEntryTips";
import { QuickEntryHelpLink } from "./QuickEntryHelpLink";

/** How soon after a press on the field, or a Tab, its focus counts as the user's own. */
const GESTURE_MS = 1000;

/**
 * When the tips panel shows: from a real focus of the field (a press on it,
 * or Tab), on the user's first `TIPS_FOCUSES` of them, until focus leaves
 * the field's wrapper (the X is inside it). A focus the app makes (autofocus,
 * Add an entry, the refocus after Save, a sheet or Suggestions closing) never
 * counts. It shows only while the box is `idle` (no card or names to show),
 * so a card or the names take its place, and it's back when they go. Spread
 * `field` on the textarea and `area` on the wrapper.
 *
 * `ask` (the box's ? button, `button` its ref) opens it on request: whatever
 * was spent or dismissed, with a line typed too, until ? or its Close. It takes
 * the automatic one's place and neither counts as a focus nor touches what's
 * stored; a real focus while it's open counts as none either. None for a reader.
 */
export function useQuickEntryTips(field: RefObject<HTMLTextAreaElement | null>, idle: boolean) {
  const { userId, canLog } = useGroup();
  const [on, setOn] = useState(false);
  const [asking, setAsking] = useState(false);
  const asked = asking && canLog;
  const askedId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const pressedAt = useRef(-Infinity);
  const tabbedAt = useRef(-Infinity);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") tabbedAt.current = performance.now();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);
  return {
    visible: on && idle && !asked,
    field: {
      onPointerDown: () => {
        if (document.activeElement !== field.current) pressedAt.current = performance.now();
      },
      onFocus: () => {
        const now = performance.now();
        const real = now - pressedAt.current < GESTURE_MS || now - tabbedAt.current < GESTURE_MS;
        pressedAt.current = -Infinity;
        tabbedAt.current = -Infinity;
        if (real && idle && !on && !asked) setOn(takeTipsFocus(userId));
      },
    },
    area: {
      onBlur: (e: FocusEvent<HTMLElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOn(false);
      },
    },
    /** The X: gone for good, and focus stays in the box. */
    dismiss: () => {
      dismissTips(userId);
      field.current?.focus();
      setOn(false);
    },
    asked,
    askedId,
    button,
    /** The ? button: open it, or close it. */
    ask: () => {
      setAsking(!asked);
      setOn(false);
    },
    /** The asked-for panel's X. Focus stays where it is, or goes back to ? if it was in the panel. */
    close: () => {
      if (document.getElementById(askedId)?.contains(document.activeElement)) button.current?.focus();
      setAsking(false);
    },
  };
}

/** Where and how each showing sits: over the page, in the flow, or in the flow with a line typed. */
const PLACE = {
  auto: "absolute top-full right-0 left-0 z-20 mt-1 max-h-[50dvh]",
  asked: "relative max-h-[50dvh]",
  askedTyped: "relative max-h-40",
};

/**
 * "Why don't you try": the six example lines (`quickEntryExamples`, naming
 * the group's own provider and medication), the two shorthands and the
 * commas, floating under the field (inside its `relative` wrapper) so nothing
 * below moves; at phone width it scrolls inside itself. A press on it never
 * takes focus from the field. Its words are hidden from screen readers: the
 * box's description says the same (`quickEntryRules`). The cheat sheet's
 * link ends it, after the X, read by screen readers (the press rule leaves its
 * click alone). It fades in like the
 * kit's overlays (`motion-overlay`; none under reduced motion).
 *
 * `asked` (opened by ?): in the flow, so it covers neither ? nor the cards,
 * and short once a line is `typed`, so the first card stays in view under it.
 * Its words are read by screen readers, and its X only closes it.
 */
export function QuickEntryTips({
  examples,
  id,
  asked = false,
  typed = false,
  onClose,
}: {
  examples: readonly string[];
  id?: string;
  asked?: boolean;
  typed?: boolean;
  /** The X: for good when it showed by itself, a plain close when `asked`. */
  onClose: () => void;
}) {
  const [entering, setEntering] = useState(true);
  useEffect(() => {
    // Two frames: the hidden first style is drawn before the fade starts.
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => setEntering(false));
    });
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <div
      id={id}
      className={`${SURFACE} motion-overlay ${PLACE[!asked ? "auto" : typed ? "askedTyped" : "asked"]} overflow-y-auto p-3`}
      data-quick-tips-panel=""
      data-entering={entering ? "" : undefined}
      role="presentation"
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="flex items-start gap-2">
        <div aria-hidden={asked ? undefined : "true"} className="min-w-0 flex-1 space-y-2 text-sm">
          <p className="font-semibold">Why don’t you try</p>
          <ul className="space-y-1">
            {examples.map((line) => (
              <li key={line} className="font-mono break-words">
                {line}
              </li>
            ))}
          </ul>
          <p className="text-muted">
            <span className="font-mono">n:</span> for a note, <span className="font-mono">e:</span> for an
            event. Commas log several at once.
          </p>
        </div>
        <IconButton label={asked ? "Close" : "Hide these tips for good"} icon={X} onPress={onClose} hitArea />
      </div>
      <QuickEntryHelpLink />
    </div>
  );
}
