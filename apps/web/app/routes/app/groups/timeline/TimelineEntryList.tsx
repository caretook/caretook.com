import type { TimelineData } from "./useTimelineData";
import type {
  DaySummaryMode,
  TimelineEntryKind,
  TimelineView,
  UnitChoices,
  VitalType,
} from "@caretook/data/schema";
import type { TimelineEntry } from "~/lib/core/rpc";
import type { TimelineSearchState } from "./timelineSearch";
import type { SectionAccent } from "~/lib/app-shell/sectionAccents";
import type { FilterState } from "~/components/ui";
import type { RowActions } from "./TimelineRowItem";

import { timeline } from "@caretook/data/i18n";
import { canHaveNoteDocument } from "@caretook/data/schema";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import {
  CancelEventDialog,
  OlderEntries,
  useEventCancel,
  useEntryRemoval,
  useEventReschedule,
  useOpenTodoCounts,
  useRemindMe,
  useSeriesScope,
  useEntryFileCounts,
} from "~/components/entry";
import { EmptyState, Message, NO_FILTERS, Notice } from "~/components/ui";
import { upcomingTitle } from "~/lib/appointments/upcomingLabels";
import { ONLY_THIS_VISIT_STATE } from "~/lib/appointments/seriesScope";
import { localTimeZone } from "~/lib/core/format";
import { useGroup } from "~/lib/app-shell/group";
import { useFormat } from "~/lib/i18n/useFormat";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { sectionAccent } from "~/lib/app-shell/sectionAccents";
import { useSymptomFilterTypes } from "~/lib/timeline/symptomFilter.sync";
import { clearSymptoms } from "~/lib/timeline/timelineFilters";
import { emptyTimelineText } from "~/lib/timeline/entryLabels";
import { sinceHeading } from "~/lib/timeline/entrySince";
import { searchAnnouncement, searchEndText, searchStateText } from "./timelineSearch";
import { sheetlessSearch } from "~/lib/timeline/urls";
import { listOpenerState } from "~/lib/timeline/entryOrigin";
import { appUrls } from "~/lib/app-shell/appUrls";
import { BackToToday } from "./BackToToday";
import { DayHeader } from "./DayHeader";
import { TimelineRowItem } from "./TimelineRowItem";
import { foldPassLogs } from "./dayItems";
import { NewerEntries } from "./NewerEntries";
import { PassLogItem } from "./PassLogItem";
import { PeriodMarkerItem } from "./PeriodMarkerItem";
import { ROWS_BOX } from "./layout";
import { offscreenRowsClass, ROW_SIZE, settledDays } from "./offscreenRows";
import { summariesByDay } from "./daySummary";
import { DayNutritionLine, DaySummaryLine } from "./DaySummaryLine";
import { SHEET_LINK_STATE } from "./sheet";
import { dayKeyIn, shortDayLabel, withMarkers } from "~/lib/timeline/timelineDays";
import { QuickAddPrefetch } from "./QuickAddMenu";
import { usePassLogRemoval } from "./usePassLogRemoval";
import { useJumpLanding } from "./useJumpLanding";
import { useReturnAnchor } from "./useReturnAnchor";
import { useGroupRecordTags } from "~/components/tags";

import { canChangeEntry, parseSearch } from "@caretook/data/domain";

const NO_SEARCH = { q: "", state: "none" } as const;

/** The empty Today's line (a writer's unfiltered full view with nothing logged today). */
export const EMPTY_TODAY_TEXT = timeline.text.empty.today;

/** Easy mode's larger list: everything in it, text, icons and taps alike, a quarter bigger. */
/** Easy mode shows no care period markers. */
const NO_MARKERS: never[] = [];
/** No day skips its rows (a restored window's first frames). */
const NO_SETTLED = new Set<string>();

const LIST_CLASS: Record<TimelineView, string> = {
  rows: `mt-2 divide-base-300 divide-y ${ROWS_BOX}`,
  // One column at every width: side-by-side cards are hard to read in time order.
  cards: "mt-2 space-y-2",
};

/** The filters and search a list shows (the URL's), as `TimelineEntryList` takes them. */
const NO_SYMPTOMS: readonly string[] = [];

/** Whether any filter choice is on. */
const anyChosen = (choices: FilterState) => Object.values(choices.chosen).some((ids) => ids.length > 0);

export type TimelineEntryListFilters = {
  kind: TimelineEntryKind | null;
  author: string | null;
  vital?: VitalType | null;
  symptoms?: readonly string[];
  tag?: { id: string; name: string } | null;
  /** Every filter choice on (`readChoices`). */
  choices?: FilterState;
  search?: { q: string; state: TimelineSearchState };
};

/**
 * The entries, a section per day under a sticky heading (with the care
 * period that covers the day: `DayHeader`), each entry a `TimelineEntryRow`
 * in the view's look (cards: Full; rows: Condensed),
 * with the care periods' boundary markers at their moments (filters on or
 * off; a day with only a marker gets its own section), each day's summary
 * line in its sticky header while no filter or search is on (filtered to Nutrition
 * alone, its food and drink, whatever `summaryMode` says), then `OlderEntries`,
 * which loads older pages as the end comes near. Writers get each entry's ⋯ menu (an Easy
 * helper, those of the entries they made; Delete acts at once, with its toast's Undo), and each day heading's + menu; a writer's list
 * always has a Today heading, so today's + is always there. With no filter or
 * search on and nothing logged today, that heading says so and offers "Add an
 * entry" (`onAddEntry`), in place of the empty timeline's line. An empty
 * list under the symptom-type filter names the chosen types and offers "Show
 * all symptoms" (`clearSymptoms`).
 *
 * `easy` is easy mode's list: rows only, at the full timeline's type
 * scale (no zoom), with no filter links, no + menus, no care periods (markers or the day headers'
 * Change) and no author or tags on a row or round; the ⋯ menus and sheets are the full timeline's.
 */
export function TimelineEntryList({
  data,
  view,
  units,
  groupId,
  canWrite,
  kind,
  author,
  vital = null,
  symptoms = NO_SYMPTOMS,
  tag = null,
  choices = NO_FILTERS,
  search: searching = NO_SEARCH,
  easy = false,
  summaryMode = "off",
  authorAvatars = true,
  onAddEntry,
}: {
  data: Pick<
    TimelineData,
    | "days"
    | "hasOlder"
    | "loadingOlder"
    | "loadOlder"
    | "liveLabelOf"
    | "nameOf"
    | "providersOf"
    | "peopleLineOf"
    | "passPeopleLineOf"
    | "richTextOf"
    | "imageOf"
    | "passNameOf"
    | "markers"
    | "periods"
    | "summaryEntries"
    | "summaryScope"
    | "restored"
    | "returning"
    | "jump"
    | "newer"
  >;
  view: TimelineView;
  units: UnitChoices;
  groupId: string;
  canWrite: boolean;
  kind: TimelineEntryKind | null;
  /** The author filter's user id, when it's on (the empty list names them). */
  author: string | null;
  /** The vital-type filter (`?vital=`), when it's on (the empty list names it). */
  vital?: VitalType | null;
  /** The symptom-type filter's catalog ids (`?symptom=`), when it's on. */
  symptoms?: readonly string[];
  /** The tag filter (`?tag=`), when it's on (the empty list names it). */
  tag?: { id: string; name: string } | null;
  /** Every filter choice on (`readChoices`): any on, or a change, counts as filtering. */
  choices?: FilterState;
  /** The search (`?q=`) and what it's doing (`timelineSearch`). */
  search?: { q: string; state: TimelineSearchState };
  /** Easy mode's list (above). */
  easy?: boolean;
  /** The day summaries' setting: off (the default) or on (`highlights`). */
  summaryMode?: DaySummaryMode;
  /** Whether the rows show their authors' avatars (the full timeline's `useAuthorAvatars`), pass logs too. */
  authorAvatars?: boolean;
  /** The empty Today's "Add an entry" (the full view brings the quick-entry field up). */
  onAddEntry?: () => void;
}) {
  const { search: located } = useLocation();
  // What rows' sheet links carry: the same string while a sheet opens and closes over the list.
  const search = sheetlessSearch(located);
  // The rows' page links carry the timeline, with its filters, as their opener, so the entry page's Back
  // steps back to it. One object while the filters stay (the rows don't render again for it); its history
  // index is kept at this one's, so a tap carries the index current then.
  const opener = useMemo(() => listOpenerState(appUrls.timeline(groupId, search)), [groupId, search]);
  useLayoutEffect(() => {
    const idx: unknown = (window.history.state as { idx?: unknown } | null)?.idx;
    opener.setIdx(typeof idx === "number" ? idx : null);
  });
  const t = useText(timeline);
  const language = useLanguage();
  const words = useWords();
  const format = useFormat();
  const navigate = useNavigate();
  const removal = useEntryRemoval();
  const roundRemoval = usePassLogRemoval(groupId);
  const cancelling = useEventCancel();
  const rescheduling = useEventReschedule(groupId, canWrite);
  const remind = useRemindMe(groupId);
  // A series visit's Edit, Reschedule, Cancel and Delete ask Only this visit or This and later first.
  const scope = useSeriesScope(canWrite);
  // What the rows' ⋯ menus and taps do: one set of functions for every row, reading the hooks'
  // latest (`TimelineRowItem`), so a list render hands the rows nothing new.
  const handlers = { navigate, removal, cancelling, rescheduling, remind, scope, groupId };
  const latest = useRef(handlers);
  useLayoutEffect(() => {
    latest.current = handlers;
  });
  const actions = useMemo<RowActions>(
    () => ({
      openSheet: (to) =>
        void latest.current.navigate(to, { state: SHEET_LINK_STATE, preventScrollReset: true }),
      editSeries: (entry) => {
        const { scope, navigate, groupId } = latest.current;
        scope.ask(entry, "edit", {
          only: () => void navigate(appUrls.entry(groupId, entry.id), { state: ONLY_THIS_VISIT_STATE }),
        });
      },
      remove: (entry) => {
        const { scope, removal } = latest.current;
        scope.ask(entry, "delete", { only: () => void removal.remove(entry) });
      },
      // Writers reschedule or cancel an event (or undo the cancel) from its ⋯ menu.
      cancel: (entry) => {
        const { scope, cancelling } = latest.current;
        scope.ask(entry, "cancel", { only: () => cancelling.ask(entry.id) });
      },
      uncancel: (entry) => latest.current.cancelling.undo(entry.id),
      reschedule: (entry) => {
        const { scope, rescheduling } = latest.current;
        scope.ask(entry, "reschedule", { only: () => rescheduling.ask(entry) });
      },
      remind: (entry) => latest.current.remind.ask({ id: entry.id, title: upcomingTitle(entry) }),
    }),
    [],
  );
  // One display in both views: Full spaces the entries apart, Condensed sits them close (B-1015).
  const look = view === "cards" ? "full" : "condensed";
  const group = useGroup();
  // The open-todo marks: one live query for the group (none in easy mode).
  const openTodos = useOpenTodoCounts(groupId, !easy);
  // The symptoms', vitals', doses' and papers' file marks: one live query for the group, easy mode included.
  const fileCounts = useEntryFileCounts(groupId);
  // Edit and Delete: writers on every row, an Easy helper on the rows they made (`canChangeEntry`).
  const mayChange = (createdBy: string | null) =>
    canWrite || canChangeEntry({ role: group.role, userId: group.userId, entry: { createdBy } });
  // Tags: one live query for every row's quick tags (`RowTags`; no Tags in ⋯).
  const entryTags = useGroupRecordTags(groupId, "entry");
  // The markers, placed among the entries by moment in the viewer's days; their times are the recipient's.
  const recipientZone = group.recipient?.timeZone ?? "UTC";
  const now = new Date();
  const timeZone = localTimeZone();
  const days = withMarkers(data.days, easy ? NO_MARKERS : data.markers, timeZone, now, language);
  const todayKey = dayKeyIn(now.toISOString(), timeZone);
  const adding = canWrite && !easy;
  // Nothing logged today, with no filter or search on: the Today heading says so (`EmptyToday`).
  const unfiltered = !anyChosen(choices) && !searching.q;
  // A jump's window that stops short of today has no Today heading or prompt.
  const reachesToday = !data.jump?.bounded;
  const emptyToday = adding && unfiltered && reachesToday && data.days[0]?.key !== todayKey;
  // No entries at all, with nothing filtering them: the section's icon above the line. Easy mode stays neutral.
  const emptyMark =
    unfiltered && data.days.length === 0
      ? sectionAccent("timeline", { easy: easy || group.easyRole })
      : undefined;
  // Today keeps its own label: a condition added this month is dated at today's midnight.
  const since = (day: (typeof days)[number]) =>
    day.key === todayKey
      ? null
      : sinceHeading(
          day.entries.map((it) => (it.type === "entry" ? it.entry : null)),
          words,
        );
  const sections =
    adding && reachesToday && days[0]?.key !== todayKey
      ? [
          {
            key: todayKey,
            label: format.dayLabel(now.toISOString(), timeZone, now),
            short: shortDayLabel(todayKey, timeZone, now, language),
            entries: [],
          },
          ...days,
        ]
      : days;
  // Days before the newest page (and before Today) skip drawing their rows while off screen
  // (`offscreenRows`; never on WebKit, B-1046).
  // A restored window's rows (Back to it, `timelinePaging.ts`) are new elements with no
  // remembered size, so its first frames draw them all: the page is as tall as the one left
  // when the scroll position comes back, and each row remembers its size before it skips again.
  const [drawAll, setDrawAll] = useState(data.restored);
  useEffect(() => {
    if (!drawAll) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setDrawAll(false));
    });
    return () => cancelAnimationFrame(frame);
  }, [drawAll]);
  // So are days added above a jump's window: drawn once, so no estimated height moves the page.
  const windowBound = data.jump?.before ?? null;
  const [drawnBound, setDrawnBound] = useState(windowBound);
  if (drawnBound !== windowBound) {
    setDrawnBound(windowBound);
    setDrawAll(true);
  }
  const settled = drawAll ? NO_SETTLED : settledDays(sections, todayKey);
  // Each day's summary line: none when they're off or `summaryEntries` is null (a filter or search is on).
  // Filtered to Nutrition alone, the day's food and drink show whatever the setting.
  const nutritionLines = data.summaryScope === "nutrition";
  const SummaryLine = nutritionLines ? DayNutritionLine : DaySummaryLine;
  const summaries =
    (nutritionLines || summaryMode !== "off") &&
    data.summaryEntries &&
    summariesByDay(
      data.summaryEntries,
      sections.map((d) => d.key),
      timeZone,
      { units, nameOf: data.nameOf, words, today: todayKey },
    );

  // A new filter starts again from the newest entry: when the list's top is
  // above the screen (a kind icon or author tapped far down), bring it back,
  // before the end of a shorter list could load another page.
  const list = useRef<HTMLElement>(null);
  const filterKey = JSON.stringify([choices, searching.q]);
  const lastFilter = useRef(filterKey);
  useLayoutEffect(() => {
    if (lastFilter.current === filterKey) return;
    lastFilter.current = filterKey;
    const el = list.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start" });
  }, [filterKey]);
  // A jump lands on its day (only a jump: sheets and Back keep the scroll).
  const landed = useJumpLanding(list, !!data.jump, data.returning);
  // Back puts the row that was at the screen's top there again, as the rows above it settle.
  useReturnAnchor(list, { userId: group.userId, groupId, returning: data.returning });

  // The symptom-type filter's names, for the empty list ("No pain or nausea …"), with a way back to every symptom.
  const symptomTypes = useSymptomFilterTypes(groupId);
  const symptomNames = symptoms.flatMap((id) => symptomTypes.find((t) => t.id === id)?.name ?? []);
  const emptyText = emptyTimelineText(
    kind,
    author && data.nameOf(author),
    searching.q,
    vital,
    symptomNames,
    tag?.name,
    language,
  );
  const clearSymptomsAction =
    kind === "symptom" && symptoms.length > 0
      ? { label: t("symptomsShowAll"), to: { search: clearSymptoms(located) } }
      : undefined;
  const announcement = searchAnnouncement({
    q: searching.q,
    state: searching.state,
    shown: data.days.reduce((n, day) => n + day.entries.length, 0),
    hasOlder: data.hasOlder,
    emptyText,
    words,
  });

  // Matches are marked in the history's rows and cards (the Upcoming block stays as it is).
  const parsed = useMemo(() => (searching.q ? parseSearch(searching.q) : undefined), [searching.q]);
  const item = (entry: TimelineEntry) => (
    <TimelineRowItem
      key={entry.id}
      look={look}
      entry={entry}
      units={units}
      groupId={groupId}
      search={search}
      opener={opener.state}
      canWrite={canWrite}
      mayChange={mayChange(entry.createdBy)}
      authorName={data.nameOf(entry.createdBy)}
      authorImage={data.imageOf(entry.createdBy)}
      removing={removal.isRemoving(entry.id)}
      liveLabel={data.liveLabelOf(entry.id)}
      providers={data.providersOf(entry.id)}
      people={data.peopleLineOf(entry)}
      richText={look === "full" && canHaveNoteDocument(entry.kind) ? data.richTextOf(entry.id) : undefined}
      marks={parsed}
      easy={easy}
      // Easy mode: no author or tags on a row, so the entry itself is all it says.
      authorHidden={easy || !authorAvatars}
      openTodos={canHaveNoteDocument(entry.kind) ? openTodos.get(entry.id) : undefined}
      fileCount={fileCounts.get(entry.id)}
      tags={easy ? undefined : entryTags.get(entry.id)}
      actions={actions}
    />
  );

  // Beside the day it's about, so newer days loaded above don't come between them.
  const jumpNotice = data.jump?.notice && (
    <Notice tone="info" role="status" data-jump-notice="">
      {data.jump.notice}
    </Notice>
  );

  return (
    <>
      <section
        ref={list}
        aria-labelledby="timeline-heading"
        className={`space-y-4 ${data.jump ? "pb-16" : ""} ${data.jump?.bounded ? "[overflow-anchor:none]" : ""}`}
        data-easy-list={easy ? "" : undefined}
      >
        <h2 id="timeline-heading" className="sr-only">
          {t("title")}
        </h2>
        {(removal.error || roundRemoval.error || cancelling.error || scope.error) && (
          <Message tone="error">
            {removal.error ?? roundRemoval.error ?? cancelling.error ?? scope.error}
          </Message>
        )}
        {/* Always there, so a search's first result is announced too. */}
        <p role="status" className="sr-only" data-search-status>
          {announcement}
        </p>
        {data.jump && (
          <NewerEntries newer={data.newer} armed={landed} empty={data.days.length === 0} list={list} />
        )}
        {!sections.some((day) => day.key === data.jump?.noticeDay) && jumpNotice}
        {sections.map((day) => (
          <section key={day.key} aria-labelledby={`day-${day.key}`}>
            {day.key === data.jump?.noticeDay && <div className="mb-4">{jumpNotice}</div>}
            <DayHeader
              dayKey={day.key}
              label={since(day) ?? day.label}
              short={since(day) ?? day.short}
              newestAt={day.entries[0]?.occurredAt}
              groupId={groupId}
              periods={data.periods}
              easy={easy}
              summary={summaries && <SummaryLine summary={summaries.get(day.key)} />}
            />
            {day.entries.length > 0 && (
              <ol
                className={`${LIST_CLASS[view]} ${ROW_SIZE[view]} ${settled.has(day.key) ? offscreenRowsClass() : ""}`}
                data-view={view}
              >
                {/* Doses logged in one round fold into one pass log; care period markers keep their moments. */}
                {foldPassLogs(day.entries).map((it) =>
                  it.type === "entry" ? (
                    item(it.entry)
                  ) : it.type === "marker" ? (
                    <PeriodMarkerItem
                      key={it.key}
                      marker={it.marker}
                      groupId={groupId}
                      timeZone={recipientZone}
                      view={view}
                    />
                  ) : (
                    <PassLogItem
                      key={it.id}
                      view={view}
                      passLogId={it.id}
                      passName={data.passNameOf(it.passId)}
                      doses={it.entries}
                      people={data.passPeopleLineOf(it.entries)}
                      occurredAt={it.occurredAt}
                      authorName={data.nameOf(it.entries[0]!.createdBy)}
                      authorImage={data.imageOf(it.entries[0]!.createdBy)}
                      authorHidden={easy || !authorAvatars}
                      filesOf={(id) => {
                        const count = fileCounts.get(id);
                        return count
                          ? { count, to: appUrls.timelineFiles(groupId, id, { search }) }
                          : undefined;
                      }}
                      sheetTo={
                        it.entries.every((e) => mayChange(e.createdBy))
                          ? appUrls.passSheet(groupId, it.id, { search })
                          : undefined
                      }
                      onDelete={
                        it.entries.every((e) => mayChange(e.createdBy))
                          ? () => void roundRemoval.remove(it.id, data.passNameOf(it.passId))
                          : undefined
                      }
                    />
                  ),
                )}
              </ol>
            )}
            {emptyToday && day.key === todayKey && <EmptyToday onAddEntry={onAddEntry} mark={emptyMark} />}
          </section>
        ))}
        {/* After the headings, so a writer's empty timeline starts with Today's +. */}
        {data.days.length === 0 &&
          !emptyToday &&
          !data.jump?.notice &&
          (emptyMark ? (
            <EmptyState {...emptyMark} data-empty="">
              {emptyText}
            </EmptyState>
          ) : (
            <EmptyState data-empty="" action={clearSymptomsAction}>
              {searchStateText(searching.state, words) ?? emptyText}
            </EmptyState>
          ))}
        {adding && <QuickAddPrefetch groupId={groupId} />}

        <OlderEntries
          hasOlder={data.hasOlder}
          loading={data.loadingOlder}
          empty={data.days.length === 0}
          onLoadOlder={data.loadOlder}
          endText={searching.q ? searchEndText(words) : undefined}
        />
      </section>
      {data.jump && <BackToToday groupId={groupId} />}

      <CancelEventDialog open={cancelling.asking} onConfirm={cancelling.confirm} onClose={cancelling.close} />
      {rescheduling.sheet}
      {remind.sheet}
      {scope.element}
    </>
  );
}

/**
 * Under an empty Today: a muted line and "Add an entry" (when there's a
 * quick-entry box to go to). `mark`: the timeline has no entries at all, so
 * the section's icon sits above the line.
 */
function EmptyToday({ onAddEntry, mark }: { onAddEntry?: () => void; mark?: SectionAccent }) {
  const t = useText(timeline);
  return (
    <div className={`mt-2 px-3 py-3 ${ROWS_BOX}`} data-empty-today>
      <EmptyState {...mark} action={onAddEntry ? { label: t("empty.add"), onAction: onAddEntry } : undefined}>
        {t("empty.today")}
      </EmptyState>
    </div>
  );
}
