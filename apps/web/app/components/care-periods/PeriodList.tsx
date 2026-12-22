import type { LocalCarePeriod } from "~/lib/care-periods/carePeriods.sync";
import type { LocalProvider } from "~/lib/providers/providers.sync";
import type { PeriodSpan } from "@caretook/data/domain";

import { LIST_BOX } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { carePeriods } from "@caretook/data/i18n";
import { PeriodRow } from "./PeriodRow";

/** Every period on the track (`PeriodRow`), newest first. */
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
  const newestFirst = [...spans].reverse();
  return (
    <ol className={LIST_BOX} aria-label={t("list.label")} data-period-list>
      {newestFirst.map((span) => (
        <PeriodRow
          key={span.period.id}
          groupId={groupId}
          span={span}
          place={places.get(span.period.placeProviderId ?? "")}
          timeZone={timeZone}
          now={now}
        />
      ))}
    </ol>
  );
}
