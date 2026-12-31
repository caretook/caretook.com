import type { OverBox } from "~/components/scan/ScanReview";

import { scan } from "@caretook/data/i18n";
import { useEffect, useEffectEvent, useState } from "react";
import { LINE } from "~/components/scan/reviewParts";
import { DayField, InlineCalendars } from "~/components/ui/date";
import { isDayFirst } from "~/lib/core/format";
import { useText } from "~/lib/i18n/useText";
import { withDoseDay } from "~/lib/paperwork/doseDay";

/**
 * Over a given medicine's open times, where one has no day: a day for all of those at once. It opens empty (never
 * today's date or the paper's). Set while a time is half typed, it waits, and goes on the times once the box is left
 * and each can be read.
 */
export function DoseDay({ value, typing, onValue, onLate, onBack }: OverBox) {
  const t = useText(scan);
  const dayFirst = isDayFirst();
  const [filled, setFilled] = useState<readonly string[]>([]);
  const [waiting, setWaiting] = useState<string | null>(null);
  const give = (day: string) => {
    const next = withDoseDay(value, day, filled, dayFirst);
    // Taken out again before it went on any time, it leaves nothing to do.
    const waits = !next && (!!day || filled.length > 0);
    setWaiting(waits ? day : null);
    onLate(waits ? (typed) => withDoseDay(typed, day, filled, dayFirst)?.value ?? null : null);
    if (!next) return;
    setFilled(next.filled);
    onValue(next.value);
  };
  const left = useEffectEvent(() => {
    if (waiting !== null && withDoseDay(value, waiting, filled, dayFirst)) give(waiting);
  });
  useEffect(() => {
    if (typing) return;
    const soon = setTimeout(left);
    return () => clearTimeout(soon);
  }, [typing]);
  return (
    <div className={`${LINE} items-start`} data-dose-day="">
      <span aria-hidden="true" className="text-muted pt-2.5 text-sm wrap-anywhere">
        {t("paper.doseDay")}
      </span>
      <InlineCalendars className="min-w-0">
        <div
          // An open calendar takes the key first; else it is this row's, and the review under it stays open.
          onKeyDownCapture={(e) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            e.stopPropagation();
            onBack();
          }}
        >
          <DayField
            label={t("paper.doseDay")}
            name="dose-day"
            // The row's own label stands beside it, as every box's does here.
            className="p-0 [&>:first-child]:sr-only"
            onChange={give}
          />
        </div>
      </InlineCalendars>
    </div>
  );
}
