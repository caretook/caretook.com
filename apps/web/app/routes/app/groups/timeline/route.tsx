import type { Route } from "./+types/route";
import type { ShouldRevalidateFunctionArgs } from "react-router";
import type { TimelineOutlet } from "./sheet";
import type { TagRow } from "~/lib/tags/tags.sync";
import type { FilterState } from "~/components/ui/filterModel";
import type { WhenRange } from "~/lib/timeline/timelineFilterQuery.sync";

import { timeline } from "@caretook/data/i18n";
import { activeTag } from "@caretook/data/schema";
import { Outlet, PrefetchPageLinks, useRevalidator } from "react-router";
import { useEffect } from "react";
import { AppLoading } from "~/components/brand";
import { Page } from "~/components/ui";
import { useGroupTags } from "~/components/tags";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { loadSettings, useMySettings } from "~/lib/app-shell/me";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { textOf } from "~/lib/i18n/text";
import { sessionContext } from "~/lib/auth/session";
import { loadSearchPeriods, searchPeriodRange } from "~/lib/care-periods/periodSearch.sync";
import { filteredCountQuery, readRows } from "~/lib/timeline/timeline.sync";
import { findPeriodChoice } from "~/lib/care-periods/periodSearch";
import { tagsQuery } from "~/lib/tags/tags.sync";
import { parseFilters, readDay } from "~/lib/timeline/timelineFilters";
import {
  choicePeriod,
  LOGGED_BY_SECTION,
  queryChoices,
  readChoices,
  TAG_SECTION,
} from "~/lib/timeline/timelineFilterSet";
import { choicesCondition } from "~/lib/timeline/timelineFilterQuery.sync";
import { jumpBound } from "~/lib/timeline/timelineJump";
import { localTimeZone } from "~/lib/core/format";
import { AddedMedicationToast } from "./AddedMedicationToast";
import { LiveNowBanner } from "./LiveNowBanner";
import { onlySheetChanged } from "./sheetGuard";
import { COLUMN_CAP, TimelineEntryList } from "./TimelineEntryList";
import { FilterChips } from "./TimelineFilters";
import { TimelineHeader } from "./TimelineHeader";
import { TimelineShowOnly } from "./TimelineShowOnly";
import { TimelineViewMenu } from "./TimelineViewMenu";
import { inRounds } from "./loaderRounds";
import { loadTimelineRows } from "./timelineRows";
import { timelineSearch } from "./timelineSearch";
import { TodayCard } from "./TodayCard";
import { usePeriodSearch } from "./usePeriodSearch";
import { settledSearchIndexStatus, useSearchIndexStatus } from "./useSearchIndexStatus";
import { useTimelineData } from "./useTimelineData";
import { useTimelineView } from "./useTimelineView";
import { useDaySummaryMode } from "./useDaySummaryMode";
import { useAuthorAvatars } from "./useAuthorAvatars";
import { useEasyMode } from "~/lib/assistant/useEasyMode";
import { openQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { EasyTimeline } from "./EasyTimeline";
import { dayInZone } from "@caretook/data/domain";

// Shared by web + native. Reads and writes go to the device's local copy
// (PowerSync), so the timeline works offline and other members' changes
// appear as they sync (`useTimelineData`). It has no action: deletes are local
// writes (`useEntryRemoval`), and adding and editing are the sheets'
// (`new/route.tsx`, `edit/route.tsx`). Only settings come from the API:
// the loader answers from their cache, and `useMySettings` follows the
// background refresh.

/** No care periods read up front unless a search or a chosen one (`?period=`) needs them; the sheet's When reads them live. */
const NO_SEARCH_PERIODS: never[] = [];

/**
 * The windows' filter choices as one condition (`EntryFilters.narrow`): a
 * tag counts only while it's one of the group's tags (`isTag`), a care
 * period by its range (none while it isn't on the track), a When preset
 * back from `now`, ending at `until` (the count's live moment) or, for the
 * list, with no end: its history ends at the live cutoff itself, so an entry
 * logged since `now` still lists.
 */
const narrowFor = (
  choices: FilterState,
  now: Date,
  periodRange: WhenRange | null,
  isTag: (id: string) => boolean,
  until: Date | null = null,
) => {
  const query = queryChoices(choices, now, periodRange, until);
  return choicesCondition({ ...query, tags: query.tags.filter(isTag) });
};

/** The When choice's range, whichever kind (a preset, custom days, a care period): what's ahead keeps to it. */
const whenFor = (choices: FilterState, now: Date, periodRange: WhenRange | null) =>
  queryChoices(choices, now, periodRange).when;

export function meta({ loaderData }: Route.MetaArgs) {
  // Built here, where it is shown: the loader hands over the group's name, never words.
  return [{ title: pageTitle(loaderData?.groupName || textOf(timeline)("title")) }];
}

/**
 * The first screenful, read locally so the page renders complete: the
 * history up to now, and what's next after it (the Today card's
 * appointment). The filter choices (`readChoices`: kinds with their vital
 * and symptom types, When, Logged by, Involved, tags; a tag the group
 * doesn't have is no filter) narrow every window as one condition, and `?q=`
 * shows the entries matching a search (through the device's search index; a
 * reload waits a moment for it). The group itself comes from the group route (which
 * has already turned away a group not on the device).
 */
export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const { search: urlSearch } = new URL(request.url);
  const filters = parseFilters(urlSearch);
  const choices = readChoices(urlSearch);
  const periodId = choicePeriod(choices);
  // A jump (`?day=`) is the viewer's day; its window ends where the next day starts.
  const now = new Date();
  const zone = localTimeZone();
  const day = readDay(urlSearch, dayInZone(now, zone));
  const before = day ? jumpBound(day, zone, now) : null;
  // The tags join the first round only under `?tag=`; otherwise they're read with the entries.
  // The care periods are read for a search's picker, and for a chosen period's range.
  const {
    first: [, searchPeriods],
    tags: tagRows,
    second: [rows, settings],
  } = await inRounds({
    tagFilter: !!choices.chosen[TAG_SECTION]?.length,
    first: () =>
      Promise.all([
        filters.q ? settledSearchIndexStatus() : Promise.resolve("ready" as const),
        filters.q || periodId ? loadSearchPeriods(db, params.groupId) : NO_SEARCH_PERIODS,
      ]),
    tags: () => readRows<TagRow>(db, tagsQuery(params.groupId)),
    second: ([status, periods], tags) => {
      const { match } = timelineSearch(params.groupId, filters.q, status);
      const narrow = narrowFor(
        choices,
        now,
        searchPeriodRange(periods, periodId),
        (id) => !!tags && !!activeTag(id, tags),
      );
      return Promise.all([
        loadTimelineRows(
          db,
          params.groupId,
          { kind: null, author: null, match, narrow },
          { before, when: whenFor(choices, now, searchPeriodRange(periods, periodId)) },
        ),
        loadSettings(request, db.userId),
      ]);
    },
  });
  return {
    userId: db.userId,
    groupName: group.name,
    ...filters,
    choices,
    // The moment a When preset counts back from, kept for the page's life so its window holds still.
    choicesAt: now.toISOString(),
    day,
    searchPeriods,
    tagRows,
    ...rows,
    ...settings,
  };
}

/**
 * Live queries already reflect every write, so a sheet's submission doesn't rerun
 * the loader (that would reset the loaded pages), and neither does opening or
 * closing a sheet over the timeline. Other navigation (a new filter) does.
 */
export function shouldRevalidate({
  formMethod,
  currentUrl,
  nextUrl,
  nextParams,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (formMethod) return false;
  if (nextParams.groupId && onlySheetChanged(nextParams.groupId, currentUrl, nextUrl)) return false;
  return defaultShouldRevalidate;
}

/**
 * A sheet URL that turns into the timeline on a full page load (an unknown kind, a viewer's sheet)
 * leaves the timeline with no data: its first load is dropped with the sheet's redirect, and
 * `shouldRevalidate` skips a change of sheet. So it loads once more, showing the app's loading
 * screen meanwhile (B-3096).
 */
export default function Timeline(props: Route.ComponentProps) {
  const loaderData = props.loaderData as Route.ComponentProps["loaderData"] | null;
  if (!loaderData) return <ReloadTimeline />;
  return <TimelineScreen {...props} />;
}

function ReloadTimeline() {
  const { revalidate } = useRevalidator();
  useEffect(() => void revalidate(), [revalidate]);
  return <AppLoading />;
}

function TimelineScreen({ loaderData, params }: Route.ComponentProps) {
  const { userId, kind, author, q, vital, symptoms, day } = loaderData;
  const { groupId } = params;
  // The loader's settings come from the cache; a background refresh publishes any change.
  const settings = useMySettings(userId, loaderData);
  const { units } = settings;
  const group = useGroup();
  const { canWrite, canLog } = group;
  const mode = useEasyMode(userId, groupId, group, settings.easyMode);
  const period = usePeriodSearch(groupId, choicePeriod(loaderData.choices), loaderData.searchPeriods);
  const search = timelineSearch(groupId, q, useSearchIndexStatus());
  // The tag filter, while it's one of the group's tags (live: a deleted one is no filter).
  const tags = useGroupTags(groupId, loaderData.tagRows);
  const tag = activeTag(loaderData.tag, tags);
  const narrow = narrowFor(
    loaderData.choices,
    new Date(loaderData.choicesAt),
    period.range,
    (id) => !!activeTag(id, tags),
  );
  const filters = { kind: null, author: null, match: search.match, narrow };
  const when = whenFor(loaderData.choices, new Date(loaderData.choicesAt), period.range);
  const data = useTimelineData({ groupId, userId, filters, day, when, initial: loaderData });
  // The sheet's count: what a state of its own (ahead of the URL) shows, the search included, from
  // the list's inputs: its When presets count back from `choicesAt` up to the live cutoff, and a jump's window stops at its bound.
  const countQuery = (state: FilterState) =>
    filteredCountQuery(
      groupId,
      {
        ...filters,
        narrow: narrowFor(
          state,
          new Date(loaderData.choicesAt),
          findPeriodChoice(period.choices, choicePeriod(state))?.range ?? null,
          (id) => !!activeTag(id, tags),
          data.now,
        ),
      },
      data.now,
      data.jump?.before,
    );
  const [view, setView] = useTimelineView(userId, settings.timelineView);
  const [summaryMode, setSummaryMode] = useDaySummaryMode(userId, settings.daySummary);
  const [authorAvatars, setAuthorAvatars] = useAuthorAvatars(
    userId,
    settings.authorAvatars,
    loaderData.choices.chosen[LOGGED_BY_SECTION]?.length ?? 0,
  );

  const sheets = (
    <>
      {/* The sheets (`new/:kind`, `:entryId/edit`), over the timeline. */}
      <Outlet context={{ units, easy: mode.easy } satisfies TimelineOutlet} />
      {/* "Added Ibuprofen · Add details", once the Dose sheet's quick add closes it. */}
      <AddedMedicationToast groupId={groupId} />
      {/* The edit sheet's route module, fetched now so a row opens it offline (one link for every row). */}
      {canLog && <PrefetchPageLinks page={appUrls.editSheet(groupId, "prefetch")} />}
      {/* The pass sheet's too, so a pass log opens it offline. */}
      {canLog && <PrefetchPageLinks page={appUrls.passSheet(groupId, "prefetch")} />}
    </>
  );
  // The search, Filter button and chips: the same in both views (View options at the end in the full one).
  const chips = (
    <div className={COLUMN_CAP}>
      <FilterChips
        q={q}
        vitalTypes={data.latestVitals.map((v) => v.reading.type)}
        tags={tags}
        personOf={(id) => ({ name: data.nameOf(id), image: data.imageOf(id) })}
        period={period}
        choices={loaderData.choices}
        countQuery={countQuery}
        easy={mode.easy}
        trailing={
          !mode.easy && (
            <TimelineViewMenu
              view={view}
              onViewChange={setView}
              summaryMode={summaryMode}
              onSummaryModeChange={setSummaryMode}
              authorAvatars={authorAvatars}
              onAuthorAvatarsChange={setAuthorAvatars}
            />
          )
        }
      />
    </div>
  );
  if (mode.easy)
    return (
      <TimelineShowOnly>
        <EasyTimeline
          data={data}
          units={units}
          mode={mode}
          summaryMode={summaryMode}
          chips={chips}
          filters={{
            kind,
            author,
            vital,
            symptoms,
            tag,
            choices: loaderData.choices,
            search: { q, state: search.state },
          }}
        >
          {sheets}
        </EasyTimeline>
      </TimelineShowOnly>
    );

  return (
    <TimelineShowOnly>
      <Page className="lg:max-w-none">
        <div className={COLUMN_CAP}>
          <TimelineHeader easyMode={mode} />
        </div>
        <TodayCard
          groupId={groupId}
          canWrite={canWrite}
          latestVitals={data.latestVitals}
          next={data.next}
          now={data.now}
          units={units}
        />
        <LiveNowBanner documents={data.liveDocuments} groupId={groupId} nameOf={data.nameOf} />
        {chips}
        <TimelineEntryList
          data={data}
          view={view}
          summaryMode={summaryMode}
          authorAvatars={authorAvatars}
          units={units}
          groupId={groupId}
          canWrite={canWrite}
          kind={kind}
          author={author}
          vital={vital}
          symptoms={symptoms}
          tag={tag}
          choices={loaderData.choices}
          search={{ q, state: search.state }}
          onAddEntry={canLog ? openQuickEntry : undefined}
        />
        {sheets}
      </Page>
    </TimelineShowOnly>
  );
}
