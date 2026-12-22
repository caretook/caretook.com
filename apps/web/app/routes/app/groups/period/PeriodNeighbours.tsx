import type { LocalCarePeriod } from "~/lib/care-periods/carePeriods.sync";
import type { LocalProvider } from "~/lib/providers/providers.sync";
import type { PeriodSpan } from "@caretook/data/domain";

import { PeriodRow } from "~/components/care-periods";
import { LIST_BOX, Section } from "~/components/ui";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { carePeriods } from "@caretook/data/i18n";
import { neighbourLabel } from "./periodPage";

type Span = PeriodSpan<LocalCarePeriod>;

/** The periods before and after this one on the track, as rows, to step through the history. */
export function PeriodNeighbours({
  groupId,
  previous,
  next,
  places,
  timeZone,
  now,
}: {
  groupId: string;
  previous: Span | null;
  next: Span | null;
  /** The group's providers by id, for the rows' places. */
  places: ReadonlyMap<string, LocalProvider>;
  timeZone: string;
  now: Date;
}) {
  const t = useText(carePeriods);
  const language = useLanguage();
  if (!previous && !next) return null;
  const row = (which: "previous" | "next", span: Span) => (
    <PeriodRow
      groupId={groupId}
      span={span}
      place={places.get(span.period.placeProviderId ?? "")}
      label={which === "previous" ? t("page.before") : t("page.after")}
      timeZone={timeZone}
      now={now}
      aria-label={neighbourLabel(which, span, timeZone, now, language)}
      data-period-neighbour={which}
    />
  );
  return (
    <Section title={t("page.others")} id="neighbours">
      <nav aria-label={t("page.others")} data-period-neighbours>
        <ol className={LIST_BOX}>
          {previous && row("previous", previous)}
          {next && row("next", next)}
        </ol>
      </nav>
    </Section>
  );
}
