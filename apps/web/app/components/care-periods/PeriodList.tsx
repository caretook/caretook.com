import type { LocalCarePeriod } from "~/lib/care-periods/carePeriods.sync";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { Link } from "react-router";
import { Badge, IconChip, LIST_BOX, PRESS_BG, STATUS_TONE } from "~/components/ui";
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
import type { PeriodSpan } from "@caretook/data/domain";
import { periodDay, periodLengthDays } from "@caretook/data/domain";

/**
 * Every period on the track, newest first: its type's icon, its name and
 * label, the place (greyed "Removed place" once deleted from the directory), when
 * it started and until when ("now" for the current one), and how long. Each
 * opens the period's page.
 */
export function PeriodList({
  groupId,
  spans,
  places,
  timeZone,
  now,
}: {
  groupId: string;
  /** The track, oldest first (as `periodSpans` gives it). */
  spans: readonly PeriodSpan<LocalCarePeriod>[];
  places: ReadonlyMap<string, LocalProvider>;
  timeZone: string;
  now: Date;
}) {
  const t = useText(carePeriods);
  const language = useLanguage();
  const newestFirst = [...spans].reverse();
  return (
    <ol className={LIST_BOX} aria-label={t("list.label")} data-period-list>
      {newestFirst.map((span) => {
        const { period } = span;
        const meta = periodTypeMeta(period.type);
        const place = period.placeProviderId ? places.get(period.placeProviderId) : null;
        const current = span.endsAt === null;
        const length = current
          ? dayText(periodDay(span.startsAt, now, timeZone), language)
          : lengthText(periodLengthDays(span, now, timeZone), language);
        return (
          <li key={period.id} data-period={period.id} data-current={current || undefined}>
            <Link
              to={appUrls.period(groupId, period.id)}
              // The focus ring is inside the row: the box clips what sticks out.
              className={`hover:bg-base-200 ${PRESS_BG} flex items-start gap-3 px-3 py-3 focus-visible:outline-2 focus-visible:-outline-offset-2`}
            >
              <IconChip icon={meta.icon} />
              <span className="min-w-0 flex-1">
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
      })}
    </ol>
  );
}
