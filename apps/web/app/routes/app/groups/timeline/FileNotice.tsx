import type { MouseEvent, ReactNode } from "react";

import { timelineForms } from "@caretook/data/i18n";
import { useId, useLayoutEffect, useRef } from "react";
import { Button, Notice } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

// The notices on a symptom's row about its files (`FailedFiles`,
// `RefusedFiles`): one look, one set of buttons, one focus rule.

type DataHooks = { [attr: `data-${string}`]: string | undefined };
type Press = (e: MouseEvent<HTMLElement>) => void;

/**
 * A notice about one of a symptom's files: what it says, Retry when offered
 * (`retry`, busy while it runs), and one more button (`other`). It is no live
 * region: a toast speaks for what changes it.
 */
export function FileNotice({
  text,
  retry,
  other,
  ...data
}: {
  text: ReactNode;
  retry?: { busy: boolean; onPress: Press };
  other: { label: string; disabled?: boolean; onPress: Press };
} & DataHooks) {
  const t = useText(timelineForms);
  const textId = useId();
  return (
    <Notice tone="error" role="none" className="relative z-10 mt-2" {...data}>
      <p id={textId} className="wrap-anywhere">
        {text}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {retry && (
          <Button
            size="sm"
            busy={retry.busy}
            busyLabel={t("actions.retryingFile")}
            aria-describedby={textId}
            onClick={retry.onPress}
          >
            {t("actions.retryFile")}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={other.disabled}
          aria-describedby={textId}
          onClick={other.onPress}
        >
          {other.label}
        </Button>
      </div>
    </Notice>
  );
}

/**
 * Focus on the row itself: its open link, never another link on it (a
 * viewer's row starts with the kind icon's filter link); with none, the row,
 * made focusable for it until it loses focus.
 */
const focusRow = (row: HTMLElement | null) => {
  const open = row?.querySelector<HTMLElement>(":scope > [data-entry-open]");
  if (open) return open.focus({ preventScroll: true });
  if (!row) return;
  if (!row.hasAttribute("tabindex")) {
    row.setAttribute("tabindex", "-1");
    row.addEventListener("blur", () => row.removeAttribute("tabindex"), { once: true });
  }
  row.focus({ preventScroll: true });
};

/**
 * Keeps focus on the row when a press takes a notice's button away: a retry
 * turns Retry off, and the notice goes once its file is attached, uploaded,
 * removed or dismissed. Focus then goes to the notice's first button if it's
 * still there, else to the row (`focusRow`); focus moved on meanwhile stays.
 * `busy`: each notice's busy by id, a new map after each change; `hook`: the
 * data attribute naming a notice's id. Returns what to call with the
 * notice's id on each press.
 */
export function usePressedFocus(busy: ReadonlyMap<string, boolean> | undefined, hook: string) {
  // `handed`: focus was given back to the notice once; found off it later, it was moved away.
  const pressed = useRef<{ id: string; row: HTMLElement | null; handed: boolean } | null>(null);
  const press = (id: string, e: MouseEvent<HTMLElement>) => {
    const had = document.activeElement === e.currentTarget;
    pressed.current = had ? { id, row: e.currentTarget.closest("li"), handed: false } : null;
  };
  useLayoutEffect(() => {
    const was = pressed.current;
    if (!was || busy?.get(was.id)) return;
    const notice = busy?.has(was.id)
      ? was.row?.querySelector(`[${hook}="${CSS.escape(was.id)}"]`)
      : undefined;
    const active = document.activeElement;
    if (active && active !== document.body) {
      // Moved on meanwhile: leave it there (still on the notice, its change hasn't come yet).
      if (!notice?.contains(active)) pressed.current = null;
      return;
    }
    if (notice) {
      // Given back before and now on the page: moved there, so it stays.
      if (was.handed) return void (pressed.current = null);
      // Still there: its first button, the press kept so that its going later still hands focus to the row.
      was.handed = true;
      return void notice.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    }
    pressed.current = null;
    focusRow(was.row);
  }, [busy, hook]);
  return press;
}
