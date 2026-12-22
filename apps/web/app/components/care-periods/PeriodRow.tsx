import type { LocalCarePeriod } from "~/lib/care-periods/carePeriods.sync";
import type { LocalProvider } from "~/lib/providers/providers.sync";
import type { PeriodSpan } from "@caretook/data/domain";

import { Link } from "react-router";
import { Badge, IconChip, PRESS_BG, STATUS_TONE } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { carePeriods } from "@caretook/data/i18n";
import {
  dayText,
  lengthText,
  periodTitle,
  periodTypeMeta,
  startText,
  untilText,
} from "~/lib/care-periods/periodDisplay";
import { placeName } from "~/lib/care-periods/periodPlaces";
import { periodDay, periodLengthDays } from "@caretook/data/domain";

/**
 * One care period as a row (an `li` for a `LIST_BOX`), the same on the Care
 * periods page and on a period's own (the ones before and after): its type's
 * icon, `label` as a quiet line above the name ("Before"), its name with a Now
 * badge while it's current, the place (greyed "Removed place" once deleted
 * from the directory), when it started and until when, and how long. It opens
 * the period's page; `aria-label` and `data-*` go on that link.
 */
export function PeriodRow({
  groupId,
  span,
  place,
  label,
  timeZone,
  now,
  ...link
}: {
  groupId: string;
  span: PeriodSpan<LocalCarePeriod>;
  /** The provider its place names, deleted ones too. */
  place: LocalProvider | null | undefined;
  label?: string;
  timeZone: string;
  now: Date;
  "aria-label"?: string;
  [attr: `data-${string}`]: string | undefined;
}) {
  const t = useText(carePeriods);
  const language = useLanguage();
  const { period } = span;
  const current = span.endsAt === null;
  const length = current
    ? dayText(periodDay(span.startsAt, now, timeZone), language)
    : lengthText(periodLengthDays(span, now, timeZone), language);
  return (
    <li data-period={period.id} data-current={current || undefined}>
      <Link
        {...link}
        to={appUrls.period(groupId, period.id)}
        // The focus ring is inside the row: the box clips what sticks out.
        className={`hover:bg-base-200 ${PRESS_BG} flex items-start gap-3 px-3 py-3 focus-visible:outline-2 focus-visible:-outline-offset-2`}
      >
        <IconChip icon={periodTypeMeta(period.type).icon} />
        <span className="min-w-0 flex-1">
          {label && <span className="text-muted block text-xs">{label}</span>}
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-medium" data-period-title>
              {periodTitle(period, language)}
            </span>
            {current && <Badge tone={STATUS_TONE.current}>{t("now")}</Badge>}
          </span>
          {(place || period.placeDetail) && (
            <span className="text-muted block text-sm" data-period-place>
              {place && (
                <span className={place.deletedAt ? "text-faint" : undefined}>
                  {placeName(place, language)}
                </span>
              )}
              {place && period.placeDetail && ", "}
              {period.placeDetail}
            </span>
          )}
          <span className="text-muted block text-sm" data-period-dates>
            {startText(span.startsAt, period.dateOnly, timeZone, now, language)} –{" "}
            {untilText(span.endsAt, timeZone, now, language)}
            {" · "}
            {length}
          </span>
        </span>
      </Link>
    </li>
  );
}
