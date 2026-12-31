import type { OverBox } from "~/components/scan/ScanReview";

import { scan } from "@caretook/data/i18n";
import { useState } from "react";
import { LINE } from "~/components/scan/reviewParts";
import { DayField, InlineCalendars } from "~/components/ui/date";
import { isDayFirst } from "~/lib/core/format";
import { useText } from "~/lib/i18n/useText";
import { lacksDay, withDoseDay } from "~/lib/paperwork/doseDay";

/**
 * Over a given medicine's open times, where one has no day: a day for all of those at once. It opens empty (never
 * today's date or the paper's), and stays until the row closes, so the day can be put right or taken out.
 */
export function DoseDay({ value, onValue, onBack }: OverBox) {
  const t = useText(scan);
  const dayFirst = isDayFirst();
  const [offered] = useState(() => lacksDay(value, dayFirst));
  const [filled, setFilled] = useState<readonly string[]>([]);
  if (!offered) return null;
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
            onChange={(day) => {
              const next = withDoseDay(value, day, filled, dayFirst);
              if (!next) return;
              setFilled(next.filled);
              onValue(next.value);
            }}
          />
        </div>
      </InlineCalendars>
    </div>
  );
}
