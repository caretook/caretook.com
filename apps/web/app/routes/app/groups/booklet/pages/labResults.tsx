import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { DatedLabResult, LabHistoryRow } from "~/lib/timeline/labHistory.sync";

import { booklet } from "@caretook/data/i18n";
import { useId, useMemo } from "react";
import { LabResultItem } from "~/components/entry";
import { useGroup } from "~/lib/app-shell/group";
import { describedPage } from "~/lib/booklet/booklet";
import { formatDate } from "~/lib/core/format";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { datedLabResults, labHistoryQuery, loadLabHistoryRows } from "~/lib/timeline/labHistory.sync";
import { latestLabResults } from "~/lib/timeline/latestLabResults";
import { BookletPageHeader } from "../BookletPageHeader";

// The booklet's lab results: each test's latest result from the past 12
// months, by name, with its day, the report's range and the flag. Read only,
// for every member, live.

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** Each test's latest result in the 12 months to `now`, by name. */
const labSheet = (dated: readonly DatedLabResult[], now: Date) => {
  const from = new Date(now);
  from.setUTCFullYear(from.getUTCFullYear() - 1);
  return latestLabResults(dated, { from: from.toISOString(), to: now.toISOString() })
    .map(({ latest }) => latest)
    .sort((a, b) => collator.compare(a.result.name, b.result.name));
};

function LabResultsSheet({ groupId, initial, now }: BookletSheetProps<LabHistoryRow[]>) {
  const headingId = useId();
  const t = useText(booklet);
  const language = useLanguage();
  const timeZone = useGroup().recipient?.timeZone || "UTC";
  const query = labHistoryQuery(groupId);
  const rows = useLiveQuery<LabHistoryRow>(query.sql, query.params, initial);
  const results = useMemo(() => labSheet(datedLabResults(rows), now), [rows, now]);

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
