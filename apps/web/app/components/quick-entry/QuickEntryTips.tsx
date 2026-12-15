import type { FocusEvent, RefObject } from "react";

import { common, jot } from "@caretook/data/i18n";
import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { IconButton, LINK, ScrollFade, SHEET_BLEED, SURFACE } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { dismissTips, takeTipsFocus } from "~/lib/assistant/quickEntryTips";
import { useText } from "~/lib/i18n/useText";
import { QuickEntryHelpLink } from "./QuickEntryHelpLink";
import { mark, nodesIn } from "./nodesIn";

/** The prefixes the parser reads for a note and an event (the shorthand the tips name). */
const NOTE_PREFIX = "n:";
const EVENT_PREFIX = "e:";

/** How soon after a press on the field, or a Tab, its focus counts as the user's own. */
const GESTURE_MS = 1000;

/**
 * Opening the tips on request (the ? button): whether they
 * were asked for, in the panel with this `id`. Whoever shows the ? holds it:
 * the quick entry sheet for its header, else the box. None for a reader.
 * Opening them focuses `field`, ready to type.
 */
export function useQuickEntryAsk(field: RefObject<HTMLTextAreaElement | null>) {
  const { canLog } = useGroup();
  const [asking, setAsking] = useState(false);
  const asked = asking && canLog;
  const id = useId();
  return {
    asked,
    id,
    /**
     * The ? button: open it, the field focused, or close it. The focus is in
     * the tap's own handler, for iOS's keyboard (`openQuickEntry`), and after
     * the render, so it never counts as one of the automatic tips' focuses.
     */
    toggle: () => {
      flushSync(() => setAsking(!asked));
      if (!asked) field.current?.focus();
    },
    /** The panel's X. Focus stays where it is, or goes back to ? if it was in the panel. */
    close: () => {
      // The ? is the button that names the open panel.
      if (document.getElementById(id)?.contains(document.activeElement))
        document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(id)}"]`)?.focus();
      setAsking(false);
    },
    /** Not asked for, as the sheet opens anew. */
    reset: () => setAsking(false),
  };
}
export type QuickEntryAsk = ReturnType<typeof useQuickEntryAsk>;

/**
 * When the tips panel shows by itself: from a real focus of the field (a press on it,
 * or Tab), on the user's first `TIPS_FOCUSES` of them, until focus leaves
 * the field's wrapper (the X is inside it). A focus the app makes (autofocus,
 * Add an entry, the refocus after Save, a sheet or Suggestions closing) never
 * counts. It shows only while the box is `idle` (no card or names to show),
 * so a card or the names take its place, and it's back when they go. Spread
 * `field` on the textarea and `area` on the wrapper.
 *
 * Asked for (`useQuickEntryAsk`), it shows whatever was spent or dismissed,
 * with a line typed too, until ? or its Close. It takes the automatic one's
 * place and neither counts as a focus nor touches what's stored; a real focus
 * while it's open counts as none either.
 *
 * `stays` (the sheet, where it's in the flow): losing focus leaves it. The
 * centred card would shrink as a press on its Close moved focus, and Close
 * would slide away from under the pointer.
 */
export function useQuickEntryTips(
  field: RefObject<HTMLTextAreaElement | null>,
  asked: boolean,
  idle: boolean,
  stays: boolean,
) {
  const { userId } = useGroup();
  const [on, setOn] = useState(false);
  // Asking takes its place, for good: closing the asked-for one doesn't bring it back.
  if (asked && on) setOn(false);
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
        if (!stays && !e.currentTarget.contains(e.relatedTarget)) setOn(false);
      },
    },
    /** The X: gone for good, and focus stays in the box. */
    dismiss: () => {
      dismissTips(userId);
      field.current?.focus();
      setOn(false);
    },
  };
}

/**
 * Where and how each showing sits: over the page, in the flow, or in the flow
 * with a line typed. In the flow it spans past a sheet's padding, and is no
 * taller than the sheet has room for under its title and field.
 */
const PLACE = {
  over: "absolute top-full right-0 left-0 z-20 mt-1 max-h-[50dvh]",
  flow: `relative max-h-[max(5rem,min(50dvh,calc(var(--sheet-height,100dvh)-11.5rem)))] ${SHEET_BLEED}`,
  flowTyped: `relative max-h-40 ${SHEET_BLEED}`,
};

/**
 * "Why don't you try": the six example lines (`quickEntryExamples`, naming
 * the group's own provider and medication; a tap puts one in the box; they
 * look like plain links, not Try Jot's chips, by the user's decision), the two shorthands, the
 * commas and, with `hint`, the keyboard's microphone, floating under the field (inside its `relative` wrapper) so nothing
 * below moves; where it is cut short it scrolls inside itself and shows it
 * (`ScrollFade`, B-1404), its X staying in place. A press on it never
 * takes focus from the field. Its words, but the examples, are hidden from screen readers: the
 * box's description says the same (`quickEntryRules`). The cheat sheet's
 * link ends it, after the X, read by screen readers (the press rule leaves its
 * click alone). It fades in like the
 * kit's overlays (`motion-overlay`; none under reduced motion).
 *
 * `inFlow` (always when asked for, and in the quick entry sheet): it covers
 * neither ? nor the cards, comes after the cards and Save once there are any
 * (`QuickEntryBox`), and is short once a line is `typed`.
 *
 * `asked` (opened by ?): its words are read by screen readers, and its X only closes it.
 */
export function QuickEntryTips({
  examples,
  id,
  hint,
  asked = false,
  inFlow = asked,
  typed = false,
  onPick,
  onClose,
}: {
  examples: readonly string[];
  id?: string;
  /** The line about the keyboard's microphone, where it has one and nothing beside the box says so. */
  hint?: string;
  inFlow?: boolean;
  asked?: boolean;
  typed?: boolean;
  /** An example was tapped: put it in the box, where it waits for Save. */
  onPick: (line: string) => void;
  /** The X: for good when it showed by itself, a plain close when `asked`. */
  onClose: () => void;
}) {
  const t = useText(jot);
  const c = useText(common);
  const wordsHidden = asked ? undefined : "true";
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
      className={`${SURFACE} motion-overlay ${PLACE[!inFlow ? "over" : typed ? "flowTyped" : "flow"]} flex flex-col`}
      data-quick-tips-panel=""
      data-entering={entering ? "" : undefined}
      role="presentation"
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="absolute top-2 right-2 z-10">
        <IconButton label={asked ? c("kit.close") : t("tips.hide")} icon={X} onPress={onClose} hitArea />
      </div>
      <ScrollFade className="py-3 pr-12 pl-3">
        <div className="space-y-2 text-sm">
          <p aria-hidden={wordsHidden} className="font-semibold">
            {t("tips.caption")}
          </p>
          <ul aria-label={t("tips.caption")}>
            {examples.map((line) => (
              <li key={line}>
                <button
                  type="button"
                  className={`${LINK} min-h-11 text-start font-mono wrap-anywhere`}
                  data-quick-example=""
                  onClick={() => onPick(line)}
                >
                  {line}
                </button>
              </li>
            ))}
          </ul>
          <p aria-hidden={wordsHidden} className="text-muted">
            {nodesIn(t("tips.shorthand", { note: mark("note"), event: mark("event") }), {
              note: <span className="font-mono">{NOTE_PREFIX}</span>,
              event: <span className="font-mono">{EVENT_PREFIX}</span>,
            })}
          </p>
          {hint && (
            <p aria-hidden={wordsHidden} className="text-muted">
              {hint}
            </p>
          )}
        </div>
        <QuickEntryHelpLink />
      </ScrollFade>
    </div>
  );
}
