import type { FormEvent } from "react";

import { timelineFilters } from "@caretook/data/i18n";
import { CalendarDays } from "lucide-react";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { Button, CIRCLE, Field, ICON, Popover, useLatestSearch } from "~/components/ui";
import { localTimeZone } from "~/lib/core/format";
import { useText } from "~/lib/i18n/useText";
import { readDay, setDay } from "~/lib/timeline/timelineFilters";
import { JUMP_LINK_STATE } from "~/lib/timeline/timelineJump";
import { dayInZone } from "@caretook/data/domain";

/**
 * The calendar button that jumps the timeline to a day: a small popover with a
 * native date input (latest: the viewer's today) and Go. `floating` is the
 * look beside Back to today; otherwise it's the toolbar's circle (with `easy`,
 * an outlined button with the icon and the word).
 */
export function TimelineDayPicker({
  label,
  floating = false,
  easy = false,
}: {
  label: string;
  floating?: boolean;
  /** Easy mode's toolbar: the trigger holds the icon and the word "Date". */
  easy?: boolean;
}) {
  const t = useText(timelineFilters);
  return (
    <Popover
      label={easy ? t("day.word") : label}
      dialogLabel={t("day.goTo")}
      variant={floating || easy ? "outlined" : "ghost"}
      size={easy ? "md" : "sm"}
      shape={easy ? undefined : "square"}
      className={easy ? "min-h-11 text-base" : floating ? undefined : CIRCLE}
      trigger={
        easy ? (
          <>
            <CalendarDays className="size-4" aria-hidden="true" />
            {t("day.word")}
          </>
        ) : (
          <CalendarDays className={ICON} aria-hidden="true" />
        )
      }
    >
      {(close) => <DayForm close={close} />}
    </Popover>
  );
}

/** Mounted each time the popover opens, so it starts on the current jump day (else today). */
function DayForm({ close }: { close: () => void }) {
  const t = useText(timelineFilters);
  const { search } = useLocation();
  const latestSearch = useLatestSearch();
  const navigate = useNavigate();
  const [today] = useState(() => dayInZone(new Date(), localTimeZone()));
  const [value, setValue] = useState(() => readDay(search, today) ?? today);
  const future = value > today;
  const canGo = !!value && !future;

  const go = (event: FormEvent) => {
    event.preventDefault();
    if (!canGo) return;
    close();
    // Over the newest search, so a filter changed just before the jump stays changed.
    void navigate(
      { search: setDay(latestSearch(), value) },
      { state: JUMP_LINK_STATE, preventScrollReset: true },
    );
  };

  return (
    <form onSubmit={go} className="space-y-2" data-day-picker="">
      <Field label={t("day.label")} kind="input" error={future ? t("day.future") : undefined}>
        {(control) => (
          <input
            {...control}
            type="date"
            name="day"
            required
            max={today}
            value={value}
            onChange={(e) => setValue(e.currentTarget.value)}
          />
        )}
      </Field>
      <Button type="submit" variant="primary" size="sm" block disabled={!canGo}>
        {t("day.go")}
      </Button>
    </form>
  );
}
