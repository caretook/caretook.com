import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { LabHistoryRow } from "~/lib/timeline/labHistory.sync";

import { booklet } from "@caretook/data/i18n";
import { useId, useMemo } from "react";
import { LabResultItem } from "~/components/entry";
import { collatorOf } from "~/components/print/collator";
import { useGroup } from "~/lib/app-shell/group";
import { describedPage } from "~/lib/booklet/booklet";
import { formatDate } from "~/lib/core/format";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";
import { datedLabResults, labHistoryQuery, loadLabHistoryRows } from "~/lib/timeline/labHistory.sync";
import { latestYearByName } from "~/lib/timeline/latestLabResults";
import { BookletPageHeader } from "../BookletPageHeader";

// The booklet's lab results: each test's latest result from the past 12
// months, by name, with its day, the report's range and the flag. Read only,
// for every member, live.

function LabResultsSheet({ groupId, initial, now }: BookletSheetProps<LabHistoryRow[]>) {
  const headingId = useId();
  const t = useText(booklet);
  const language = useLanguage();
  const timeZone = useGroup().recipient?.timeZone || "UTC";
  const query = labHistoryQuery(groupId);
  const rows = useLiveQuery<LabHistoryRow>(query.sql, query.params, initial);
  const collator = collatorOf(useWords());
  const results = useMemo(
    () => latestYearByName(datedLabResults(rows), now, collator),
    [rows, now, collator],
  );

  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-4 border p-4 wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0"
      aria-labelledby={headingId}
      data-booklet-lab-results=""
    >
      <BookletPageHeader title={t("pages.labResults.title")} headingId={headingId} now={now} />
      {results.length === 0 ? (
        <p className="text-base-content/70" data-lab-results-empty="">
          {t("labResults.none")}
        </p>
      ) : (
        <ul className="space-y-2">
          {results.map(({ entryId, occurredAt, allDay, timeZone: ownZone, result }) => (
            <LabResultItem
              key={`${entryId}:${result.name}`}
              result={result}
              // An all-day report's day is its own zone's date.
              day={formatDate(occurredAt, "monthDayYear", allDay ? ownZone : timeZone, language)}
              data-lab-result={entryId}
            />
          ))}
        </ul>
      )}
    </article>
  );
}

export const page: BookletPage<LabHistoryRow[]> = {
  id: "lab-results",
  order: 45,
  ...describedPage((words) => {
    const t = words.of(booklet);
    return { title: t("pages.labResults.title"), purpose: t("pages.labResults.purpose"), marks: null };
  }),
  orientation: "portrait",
  visible: () => true,
  load: loadLabHistoryRows,
  Sheet: LabResultsSheet,
};
