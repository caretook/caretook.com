import type { PeriodWords } from "../../../../lib/care-periods/periodDisplay";

import { carePeriods } from "@caretook/data/i18n";
import { dateText, periodName, startText } from "../../../../lib/care-periods/periodDisplay";
import { activeLanguage } from "../../../../lib/i18n/text";
import { activeWords } from "../../../../lib/i18n/useWords";
import type { PeriodSpan } from "@caretook/data/domain";

// A care period's page, its pure parts: how the previous and next periods
// read. The wording builds on `lib/care-periods/periodDisplay`. No React or
// database; web:unit tests it (so imports stay relative).

type Span = PeriodSpan<{
  id: string;
  startedAt: string;
  createdAt: string;
  deletedAt: string | null;
  type: string;
  label: string | null;
  dateOnly: boolean;
}>;

/** A neighbour's dates: "Nov 2 – Nov 12", or "Nov 12, 14:20 – now" for the current one. */
export const spanDatesText = (span: Span, timeZone: string, now: Date, language = activeLanguage()) => {
  const t = activeWords(language).of(carePeriods);
  const from = startText(span.startsAt, span.period.dateOnly, timeZone, now, language);
  return span.endsAt
    ? t("range", { from, to: dateText(span.endsAt, timeZone, now, language) })
    : t("rangeNow", { from });
};

/** How a neighbour's link reads to a screen reader: "Previous period: Rehab, Nov 2 – Nov 12". */
export const neighbourLabel = (
  which: "previous" | "next",
  span: Span & { period: PeriodWords },
  timeZone: string,
  now: Date,
  language = activeLanguage(),
) =>
  activeWords(language).of(carePeriods)(`page.${which}`, {
    period: periodName(span.period, language),
    dates: spanDatesText(span, timeZone, now, language),
  });
