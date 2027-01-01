import type { WeeklySheet } from "~/components/print/weekly";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { medicationPrint } from "@caretook/data/i18n";
import { moveWeek, parseWeekStart } from "~/components/print/weekly";
import { Button, Field } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";

/** On a phone a chevron alone, a thumb wide, its words still its name: with them, Spanish broke the row in two. */
const STEP = "max-sm:size-11 max-sm:px-0";

/**
 * Which week the sheet is: the week before or after, this week, or a start
 * day of your own. Each replaces the URL, so Back still leaves the sheet.
 * A move counts from the week last asked for, not the one shown: a navigation
 * takes a moment to show its week, and a tap made meanwhile would otherwise
 * ask for that same week again.
 */
export function WeekPicker({ groupId, sheet }: { groupId: string; sheet: WeeklySheet }) {
  const t = useText(medicationPrint);
  const navigate = useNavigate();
  const [asked, setAsked] = useState<string | null>(null);
  if (asked === sheet.start) setAsked(null); // it's shown: follow the URL again
  const week = asked ?? sheet.start;
  const isThisWeek = sheet.start === sheet.thisWeekStart;
  const show = (start: string) => {
    setAsked(start);
    void navigate(appUrls.medicationsPrintWeek(groupId, start), { replace: true, preventScrollReset: true });
  };

  return (
    <nav
      aria-label={t("week.picker.label")}
      className="flex flex-wrap items-end gap-x-2 gap-y-1 print:hidden"
      data-week-picker
    >
      <Button
        onClick={() => show(moveWeek(week, -1))}
        variant="ghost"
        size="sm"
        icon={ChevronLeft}
        className={STEP}
        data-week-previous=""
      >
        <span className="max-sm:sr-only">{t("week.picker.previous")}</span>
      </Button>
      <Button
        onClick={() => show(sheet.thisWeekStart)}
        variant="ghost"
        size="sm"
        className="max-sm:h-11"
        aria-current={isThisWeek ? "true" : undefined}
        data-week-this=""
      >
        {t("week.picker.thisWeek")}
      </Button>
      <Button
        onClick={() => show(moveWeek(week, 1))}
        variant="ghost"
        size="sm"
        className={STEP}
        data-week-next=""
      >
        <span className="max-sm:sr-only">{t("week.picker.next")}</span>
        <ChevronRight className="size-4" aria-hidden="true" />
      </Button>
      <Field label={t("week.picker.startsOn")} className="ms-auto">
        {(control) => (
          <input
            {...control}
            type="date"
            className="input input-sm"
            value={week}
            onChange={(e) => {
              const start = parseWeekStart(e.currentTarget.value);
              if (start) show(start);
            }}
            data-week-start
          />
        )}
      </Field>
    </nav>
  );
}
