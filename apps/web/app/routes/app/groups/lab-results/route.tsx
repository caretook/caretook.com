import type { Route } from "./+types/route";
import type { DatedLabResult } from "~/lib/timeline/labHistory.sync";

import { entryPage, entrySections } from "@caretook/data/i18n";
import { labFlagWord, labTestKey, labValue } from "@caretook/data/schema";
import { LabResultNote } from "~/components/entry";
import { PageBack } from "~/components/shell";
import { EmptyState, List, ListRow, Page, PageHeader } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { sessionContext } from "~/lib/auth/session";
import { formatTime, localTimeZone } from "~/lib/core/format";
import { textOf } from "~/lib/i18n/text";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { rowDayLabel } from "~/lib/timeline/entryLabels";
import { labGraphs } from "~/lib/timeline/labGraph";
import { labHistoryOf, loadLabHistoryRows, useLabHistory } from "~/lib/timeline/labHistory.sync";
import { LAB_TEST_PARAM } from "~/lib/timeline/urls";
import { LabGraph } from "./LabGraph";

// Shared by web + native. One lab test's values (`?test=`, any of its names in
// any case): its numbers on a graph per unit, then every value, newest first, each
// as its report gave it, with its name where that isn't the title, and linking to it. Read from the device and live, so it works offline.

/** The test's name as its newest report writes it, else as it was asked for. */
const nameOf = (history: DatedLabResult[], test: string) => history[0]?.result.name ?? test.trim();

export const meta = ({ loaderData }: Route.MetaArgs) => [
  {
    title: pageTitle(
      (loaderData && nameOf(labHistoryOf(loaderData.rows, loaderData.test), loaderData.test)) ||
        textOf(entrySections)("labResults.title"),
    ),
  },
];

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  getGroup(context);
  const { db } = context.get(sessionContext);
  return {
    test: new URL(request.url).searchParams.get(LAB_TEST_PARAM) ?? "",
    rows: await loadLabHistoryRows(db, params.groupId),
  };
}

export default function LabHistory({ loaderData, params }: Route.ComponentProps) {
  const { groupId } = params;
  const t = useText(entrySections);
  const page = useText(entryPage);
  const history = useLabHistory(groupId, loaderData.test, loaderData.rows);
  const name = nameOf(history, loaderData.test);
  const graphs = labGraphs(history);
  return (
    <Page width="frame" data-lab-history="">
      <PageBack to={appUrls.timeline(groupId)} label={page("back.timeline")} />
      <PageHeader title={name || t("labResults.title")} />
      {graphs.map((graph) => (
        <LabGraph key={graph.unit ?? ""} test={name} graph={graph} titled={graphs.length > 1} />
      ))}
      {graphs.length > 0 && history.some(({ result }) => result.value == null) && (
        <p className="text-muted text-sm print:hidden" data-graph-words="">
          {t("labResults.graph.words")}
        </p>
      )}
      {history.length === 0 ? (
        <EmptyState data-lab-history-none="">{t("labResults.none")}</EmptyState>
      ) : (
        <List>
          {history.map((dated) => (
            <LabHistoryRow
              key={`${dated.entryId}:${dated.result.name}`}
              groupId={groupId}
              dated={dated}
              title={name}
            />
          ))}
        </List>
      )}
    </Page>
  );
}

/** A value with its flag word, range and its own name where the page's title is another, and when it was taken; the row opens its report. */
function LabHistoryRow({ groupId, dated, title }: { groupId: string; dated: DatedLabResult; title: string }) {
  const words = useWords();
  const language = useLanguage();
  const { entryId, occurredAt, timeZone, allDay, result } = dated;
  const flag = labFlagWord(result, words);
  // An all-day report's day is its own zone's date, not the device's.
  const day = rowDayLabel(occurredAt, allDay ? timeZone : localTimeZone(), new Date(), language);
  return (
    <ListRow to={appUrls.entry(groupId, entryId)} data-lab-value={entryId}>
      <span className="flex items-baseline justify-between gap-3">
        <span className="flex min-w-0 flex-wrap gap-x-2">
          <span className="font-medium" data-value="">
            {labValue(result, words)}
          </span>
          {flag && (
            <span className="font-semibold" data-flag="">
              {flag}
            </span>
          )}
        </span>
        <time dateTime={occurredAt} className="text-muted shrink-0 text-right text-sm tabular-nums">
          <span className="block" data-day="">
            {day}
          </span>
          {!allDay && <span data-time="">{formatTime(occurredAt, language)}</span>}
        </time>
      </span>
      <LabResultNote result={result} savedAs={labTestKey(result.name) !== labTestKey(title)} />
    </ListRow>
  );
}
