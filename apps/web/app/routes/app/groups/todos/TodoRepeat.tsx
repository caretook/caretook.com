import type { TodoRepeatDraft } from "./todoFormData";

import { Repeat } from "lucide-react";
import { todoPages } from "@caretook/data/i18n";
import { lazy, Suspense, useId, useState } from "react";
import { Button } from "~/components/ui";
import { FIELD_HELP, FIELD_LABEL } from "~/components/ui/styles";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { defaultChoice } from "~/lib/appointments/repeatChoice";
import { FIELD } from "./todoFormData";
import { todoRepeatLine } from "@caretook/data/domain";

// The sheet's preview needs rrule: its folder loads only when Repeat opens.
const RepeatSheet = lazy(() => import("~/components/repeat").then((m) => ({ default: m.RepeatSheet })));

/**
 * How a todo repeats, under its due day: a button saying the
 * repeat ("Doesn't repeat", "Repeats weekly on Monday") that opens the
 * repeat sheet, with the same choices as appointments. Off until there's a
 * due day (the repeat starts there). Posts the rule as `repeatRule` (empty:
 * none). The caller holds the draft, so clearing the day clears it.
 */
export function TodoRepeat({
  day,
  dueTime,
  draft,
  onChange,
  error,
}: {
  /** The due day ("YYYY-MM-DD"), or "" for none. */
  day: string;
  /** "HH:MM", or "" for all day. */
  dueTime: string;
  draft: TodoRepeatDraft;
  onChange: (draft: TodoRepeatDraft) => void;
  error?: string;
}) {
  const t = useText(todoPages);
  const words = useWords();
  const { recipient } = useGroup();
  const [open, setOpen] = useState(false);
  const helpId = useId();
  const label = draft
    ? (todoRepeatLine({ repeatRule: draft.rule, repeatStartsOn: day }, words) ?? t("repeat.some"))
    : t("repeat.none");
  const help = error ?? (day ? null : t("repeat.needsDay"));

  return (
    <div className="fieldset" data-todo-repeat>
      <span className={FIELD_LABEL}>{t("repeat.legend")}</span>
      <Button
        variant="ghost"
        size="sm"
        icon={Repeat}
        className="border-base-300 justify-start gap-2 font-normal [&>svg]:shrink-0"
        aria-label={t("repeat.button", { label })}
        aria-describedby={help ? helpId : undefined}
        disabled={!day}
        onClick={() => setOpen(true)}
        data-todo-repeat-button=""
      >
        <span>{label}</span>
      </Button>
      {help && (
        <p id={helpId} className={error ? "label whitespace-normal text-error-ink" : FIELD_HELP}>
          {help}
        </p>
      )}
      <input type="hidden" name={FIELD.repeatRule} value={draft?.rule ?? ""} />
      {open && day && (
        <Suspense fallback={null}>
          <RepeatSheet
            initial={draft?.choice ?? defaultChoice(day)}
            timing={{
              startsOn: day,
              startTime: dueTime || null,
              allDay: !dueTime,
              timeZone: recipient?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
              durationMinutes: null,
            }}
            kind="todo"
            onClose={() => setOpen(false)}
            onDone={(choice, rule) => {
              setOpen(false);
              onChange(rule ? { choice, rule, day } : null);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
