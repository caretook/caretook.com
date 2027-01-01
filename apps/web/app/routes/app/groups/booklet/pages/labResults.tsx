import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { LabHistoryRow } from "~/lib/timeline/labHistory.sync";

import { booklet } from "@caretook/data/i18n";
import { labFlagWord, labRange, labValue } from "@caretook/data/schema";
import { useId, useMemo } from "react";
import { LabResultItem } from "~/components/entry";
import { collatorOf } from "~/components/print/collator";
import { SheetFlow } from "~/components/print/SheetFlow";
import { useGroup } from "~/lib/app-shell/group";
import { describedPage } from "~/lib/booklet/booklet";
import { bandsLoad } from "~/lib/booklet/sheetFlow";
import { headHeight, itemOf, lineOf, SHEET_MM, typeStep } from "~/lib/booklet/typeStep";
import { formatDate } from "~/lib/core/format";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";
import { datedLabResults, labHistoryQuery, loadLabHistoryRows } from "~/lib/timeline/labHistory.sync";
import { latestYearByName } from "~/lib/timeline/latestLabResults";
import { BookletArticle } from "../BookletArticle";
import { BookletPageHeader, useSheetOwner } from "../BookletPageHeader";

// The booklet's lab results: each test's latest result from the past 12
// months, by name, with its day, the report's range and the flag. Read only,
// for every member, live.

function LabResultsSheet({ groupId, initial, now }: BookletSheetProps<LabHistoryRow[]>) {
  const headingId = useId();
  const { name: whose } = useSheetOwner(now);
  const t = useText(booklet);
  const language = useLanguage();
  const timeZone = useGroup().recipient?.timeZone || "UTC";
  const query = labHistoryQuery(groupId);
  const rows = useLiveQuery<LabHistoryRow>(query.sql, query.params, initial);
  const words = useWords();
  const collator = collatorOf(words);
  const results = useMemo(
    () => latestYearByName(datedLabResults(rows), now, collator),
    [rows, now, collator],
  );
  const days = results.map((one) => ({
    ...one,
    // An all-day report's day is its own zone's date.
    day: formatDate(one.occurredAt, "monthDayYear", one.allDay ? one.timeZone : timeZone, language),
  }));
  const bands = [
    {
      key: "results",
      width: SHEET_MM.width,
      columns: 3,
      items: days.map(({ result, day }) =>
        itemOf([
          lineOf(
            [result.name, labValue(result, words), labFlagWord(result, words)].filter(Boolean).join("  "),
          ),
          lineOf(`${labRange(result, words) ?? ""}  ${day}`, 9),
        ]),
      ),
      screen: "space-y-2",
      render: (from: number, to: number) => (
        <ul className="space-y-2 print:space-y-0">
          {days.slice(from, to).map(({ entryId, result, day }) => (
            <LabResultItem
              key={`${entryId}:${result.name}`}
              result={result}
              day={day}
              data-lab-result={entryId}
            />
          ))}
        </ul>
      ),
    },
  ];
  const step = typeStep([[bandsLoad(bands)]]);

  return (
    <BookletArticle
      headingId={headingId}
      step={step}
      className="space-y-4 print:space-y-[4mm]"
      data-booklet-lab-results=""
    >
      <BookletPageHeader title={t("pages.labResults.title")} headingId={headingId} now={now} />
      {results.length === 0 ? (
        <p className="text-base-content/70" data-lab-results-empty="">
          {t("labResults.none")}
        </p>
      ) : (
        <SheetFlow
          sides={[bands]}
          step={step}
          top={headHeight(step)}
          title={t("pages.labResults.title")}
          whose={whose}
        />
      )}
    </BookletArticle>
  );
}

export const page: BookletPage<LabHistoryRow[]> = {
  id: "lab-results",
  order: 45,
  ...describedPage((words) => {
    const t = words.of(booklet);
    return { title: t("pages.labResults.title"), purpose: t("pages.labResults.purpose"), marks: null };
  }),
  visible: () => true,
  load: loadLabHistoryRows,
  Sheet: LabResultsSheet,
};
