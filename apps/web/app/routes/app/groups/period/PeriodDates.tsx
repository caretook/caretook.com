import type { LocalCarePeriod } from "~/lib/care-periods/carePeriods.sync";

import { Fact, Facts } from "~/components/facts";
import { Section } from "~/components/ui";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { carePeriods } from "@caretook/data/i18n";
import { dayText, lengthText, startText } from "~/lib/care-periods/periodDisplay";
import type { PeriodSpan } from "@caretook/data/domain";
import { periodDay, periodLengthDays } from "@caretook/data/domain";

/**
 * When the period started, until when (the next period's start, as that one
 * shows it; "Now · day N" for the current one), and how long it lasted, all
 * in the recipient's zone.
 */
export function PeriodDates({
  span,
  next,
  timeZone,
  now,
}: {
  span: PeriodSpan<LocalCarePeriod>;
  next: PeriodSpan<LocalCarePeriod> | null;
  timeZone: string;
  now: Date;
}) {
  const t = useText(carePeriods);
  const language = useLanguage();
  return (
    <Section title={t("page.dates")} id="dates">
      <Facts data-period-details="">
        <Fact label={t("page.started")}>
          <span data-period-start="">
            {startText(span.startsAt, span.period.dateOnly, timeZone, now, language)}
          </span>
        </Fact>
        <Fact label={t("page.until")}>
          <span data-period-end="">
            {span.endsAt
              ? startText(span.endsAt, !!next?.period.dateOnly, timeZone, now, language)
              : `${t("now")} · ${dayText(periodDay(span.startsAt, now, timeZone), language)}`}
          </span>
        </Fact>
        {span.endsAt && (
          <Fact label={t("page.length")}>
            <span data-period-length="">{lengthText(periodLengthDays(span, now, timeZone), language)}</span>
          </Fact>
        )}
      </Facts>
    </Section>
  );
}
