import type { Words } from "@caretook/data/i18n";
import type { EntryProviderLinkRow, LinkedProviderName } from "~/lib/providers/entryProviders";
import type { LiveDocument } from "~/lib/live-notes/liveNow";
import type { LatestVital, TimelineEntry } from "~/lib/core/rpc";
import type { TimelineMedicationRow } from "~/lib/medications/medicationTimeline.sync";
import type { NoteDocRow } from "~/lib/live-notes/notes.sync";
import type { NoteBlock } from "~/lib/live-notes/noteRichText";
import type { EntryFilters, EntryRow, MemberRow, ReadingRow } from "~/lib/timeline/timeline.sync";
import type { EntryMemberLink } from "@caretook/data/domain";
import type { EntryMemberRow } from "~/lib/timeline/entryMembers.sync";
import type { GroupRoleRow } from "~/lib/timeline/groupRoles.sync";
import type { TimelineRows } from "./timelineRows";
import type { TimelineDay } from "~/lib/timeline/timelineDays";
import type { PeriodMarker } from "~/lib/care-periods/periodMarkers";
import type { LocalCarePeriod } from "~/lib/care-periods/carePeriods.sync";
import type { TimelinePeriods } from "./timelinePeriods";
import type { SummaryScope } from "~/lib/timeline/daySummary.sync";
import type { WhenRange } from "~/lib/timeline/timelineFilterQuery.sync";

import { useEffect, useMemo, useRef, useState } from "react";
import { NavigationType, useLocation, useNavigationType } from "react-router";
import { entryMembers, labelWords, timeline } from "@caretook/data/i18n";
import { entryKind } from "@caretook/data/labels/timeline";
import { isEntryKind } from "~/lib/timeline/entryDisplay";
import { groupLinksByEntry } from "~/lib/providers/entryProviders";
import { localTimeZone } from "~/lib/core/format";
import { isLiveEntryKind } from "~/lib/live-notes/liveEntry";
import { liveDotLabel } from "~/lib/live-notes/liveText";
import { entryMedication, medicationIdOf, withMedication } from "~/lib/medications/medicationEntries";
import { getSync, sameRows, useLiveQuery } from "~/lib/sync";
import { useLiveDocuments } from "~/lib/live-notes/editors.sync";
import { passLabel } from "@caretook/data/schema";
import { useSchedulePasses } from "~/lib/medications/medicationPasses.sync";
import { useTimelineMedications } from "~/lib/medications/medicationTimeline.sync";
import { cachedRichText, toPreviews, windowDocumentsQuery } from "~/lib/live-notes/notes.sync";
import { timelineLinksQuery } from "~/lib/providers/providers.sync";
import { timelineMembersQuery, toEntryMemberLink } from "~/lib/timeline/entryMembers.sync";
import { passPeopleLine, peopleLine } from "~/lib/timeline/entryMembersText";
import { groupRolesQuery, roleNamesOf } from "~/lib/timeline/groupRoles.sync";
import { useWords } from "~/lib/i18n/useWords";
import {
  fromLocalTimestamp,
  historyQuery,
  historyWindow,
  membersQuery,
  readingsQuery,
  toLatestVitals,
  toMember,
  toTimelineEntries,
  toTimelineEntry,
} from "~/lib/timeline/timeline.sync";
import { groupByDay } from "~/lib/timeline/timelineDays";
import { nextLimit, PAGE_SIZE, pageWindow } from "~/lib/core/paging";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { rowPassLogId, wholeLogsPage } from "~/lib/medications/passLogs";
import { nextUp } from "~/lib/appointments/upcoming";
import { periodMarkers } from "~/lib/care-periods/periodMarkers";
import { aheadQueries } from "./aheadQueries";
import { useTimelinePeriods } from "./timelinePeriods";
import { useHistoryCutoff } from "./useHistoryCutoff";
import { daySummaryQuery, summaryScope, summarySince } from "~/lib/timeline/daySummary.sync";
import { keepPaging, startPaging, wasKept } from "./timelinePaging";
import { isJumpState } from "~/lib/timeline/timelineJump";
import { jumpNotice } from "~/lib/timeline/timelineJumpText";
import { readNewerWindow } from "~/lib/timeline/timelineNewer.sync";

// The timeline's data, live: the loader reads the first screenful
// (`loadTimelineRows`), and live queries here take over from there, so other
// members' changes appear as they sync.

export type TimelineData = {
  /** The loaded entries, grouped by the viewer's day. Notes and events carry their document's preview as `body`. */
  days: TimelineDay<TimelineEntry>[];
  /** There are older entries than the loaded ones; `loadOlder` loads the next page. */
  hasOlder: boolean;
  /** A page is loading (the shown entries stay as they are until it's in). */
  loadingOlder: boolean;
  /** Load the next page, unless one is loading or there's nothing older. */
  loadOlder: () => void;
  /** Each vital type's newest reading (ignores the filters). */
  latestVitals: LatestVital[];
  /** Notes and events other members are writing in now, most recent first (the Live now banner). */
  liveDocuments: LiveDocument[];
  /** An entry's live dot label, when others are writing in it now. */
  liveLabelOf: (entryId: string) => string | undefined;
  /** A member's name, or "Former member". */
  nameOf: (userId: string) => string;
  /** A member's picture, when they have one (and are still a member). */
  imageOf: (userId: string) => string | null;
  /** A note's or event's formatted text (its document's blocks), decoded when asked: the cards' body. */
  richTextOf: (entryId: string) => NoteBlock[] | null;
  /** A note's or event's linked providers, in link order (the "with …" line). */
  providersOf: (entryId: string) => LinkedProviderName[] | undefined;
  /** The people on an entry, as its row's line; undefined when there's no one to name (a default Gave isn't). */
  peopleLineOf: (entry: TimelineEntry) => string | undefined;
  /** The people on a round's doses, as its row's one line; undefined when there's no one to name. */
  passPeopleLineOf: (doses: readonly TimelineEntry[]) => string | undefined;
  /** A pass's name (deleted ones too), for a pass log's row; null when it isn't on the device. */
  passNameOf: (passId: string | null) => string | null;
  /** Where the history ends (`historyCutoff`); what's ahead is worked out at this moment. */
  now: Date;
  /** The Today card's appointment: the group's first live item ahead (cancelled ones skipped), how many more, and how many of them all are today's (the viewer's day). Ignores the kind, author and tag filters, not the search. */
  next: { next: TimelineEntry | null; more: number; today: number };
  /** The care periods' track and their places' names (the current-period line). Ignores the filters. */
  periods: TimelinePeriods;
  /** The boundary markers in the loaded window, newest first (all older ones once the beginning is loaded). Ignore the filters. */
  markers: PeriodMarker<LocalCarePeriod>[];
  /** The day summaries' entries: the loaded days, whole, and the 7 days before them; null when the scope is `none`. */
  summaryEntries: TimelineEntry[] | null;
  /** What they are: every kind's, only food and drink's (filtered to Nutrition alone), or none. */
  summaryScope: SummaryScope;
  /** This mount started from a kept window, rows and all (Back to it: `timelinePaging.ts`). */
  restored: boolean;
  /** This mount came back to a history entry the timeline has already been on (even at one page). */
  returning: boolean;
  /** The day jumped to (`?day=`): whether its window stops short of today, and what the list says about it. */
  jump: {
    day: string;
    /** The rows on screen stop short of today. */
    bounded: boolean;
    /** The bound of the rows on screen (null: the ordinary history). */
    before: string | null;
    notice: string | null;
    /** The day the notice sits above: the nearest on or before the chosen one, else the oldest shown. */
    noticeDay: string | null;
  } | null;
  /** Paging newer from a jump: there's more above, a page is loading, load the next. */
  newer: { has: boolean; loading: boolean; load: () => void };
};

/** Only a medication change names the passes it touched (`withMedication`): a dose is built without them. */
const namesPasses = (row: EntryRow) => row.kind === "medicationChange";

/**
 * The timeline's entries, built from rows and kept by id: an entry is built
 * again only when its row's columns, its preview, or (a dose or change, which
 * name a medication) its medication or (a change) the passes differ
 * from last time, and the list is the same array while no entry in it changed.
 */
class EntryCache {
  private built = new Map<
    string,
    { row: EntryRow; preview: string | null; passes: unknown; entry: TimelineEntry }
  >();
  private list: TimelineEntry[] = [];

  build(
    rows: EntryRow[],
    previews: Map<string, string>,
    medicationOf: Parameters<typeof withMedication>[1],
    passes: Parameters<typeof withMedication>[2],
  ): TimelineEntry[] {
    const next: typeof this.built = new Map();
    const list: TimelineEntry[] = [];
    for (const row of rows) {
      const live = isLiveEntryKind(row.kind);
      const preview = live ? previews.get(row.id) || null : null;
      const hit = this.built.get(row.id);
      const medicationId = hit ? medicationIdOf(hit.entry) : null;
      const reuse =
        hit &&
        sameRows([hit.row], [row]) &&
        hit.preview === preview &&
        (live ||
          medicationId === null ||
          (entryMedication(hit.entry) === medicationOf(medicationId) &&
            (hit.passes === passes || !namesPasses(row))));
      let entry: TimelineEntry | undefined;
      if (reuse) entry = hit.entry;
      else {
        const base = toTimelineEntry(row);
        if (base) entry = live ? { ...base, body: preview } : withMedication(base, medicationOf, passes);
      }
      if (!entry) continue;
      next.set(row.id, { row, preview, passes, entry });
      list.push(entry);
    }
    this.built = next;
    const before = this.list;
    if (before.length === list.length && before.every((entry, i) => entry === list[i])) return before;
    this.list = list;
    return list;
  }
}

/** A live document's title: its entry's, else its kind ("Note"). */
const liveTitle = (words: Words) => (row: { kind: string; title: string | null }) =>
  row.title?.trim() ||
  (isEntryKind(row.kind) ? labelWords({ entryKind }, row.kind, words) : words.of(timeline)("liveEntry"));

/**
 * Everything the timeline shows, live. Paging is here: scrolling near the end
 * calls `loadOlder`, which grows the local query's limit by a page (it asks
 * for one extra row to know there's more), and a change to any filter (the
 * search included) starts over from one page. While a larger window loads, the previous one
 * stays on screen, entries and "with …" lines alike (`pageWindow`). Back to
 * the timeline from a page outside it (an entry's) starts from the window it
 * left, rows and all, so the scroll position has somewhere to come back to
 * (`timelinePaging.ts`).
 */
export function useTimelineData({
  groupId,
  userId,
  filters,
  day = null,
  when = null,
  nutritionOnly = false,
  initial,
}: {
  groupId: string;
  userId: string;
  /** The When choice's range (a preset, custom days or a care period): what's ahead (the Today card) keeps to it. */
  when?: WhenRange | null;
  filters: EntryFilters;
  /** Filtered to Nutrition and nothing else (the filter set's `nutritionOnly`, as the loader was given it). */
  nutritionOnly?: boolean;
  /** The day jumped to (`?day=`); the loader's `before` is its window's bound. */
  day?: string | null;
  initial: TimelineRows;
}): TimelineData {
  // The paging belongs to one set of filters (the choices and the search) and one jump: under any other, it's one page again.
  const filterKey = JSON.stringify([
    filters.kind,
    filters.author,
    filters.match ?? null,
    filters.vital ?? null,
    filters.symptoms ?? [],
    filters.tag ?? null,
    filters.narrow ?? null,
    day,
  ]);
  // Back to this history entry starts from the window kept for it; anything else from one page.
  const location = useLocation();
  const { key: locationKey } = location;
  // A new jump (the marker, not Back to one) starts from its day, even the same day again.
  const navigationType = useNavigationType();
  const jumpMark = navigationType !== NavigationType.Pop && isJumpState(location.state) ? locationKey : null;
  const [returning] = useState(() => wasKept(userId, groupId, locationKey));
  const [start] = useState(() => ({
    initial,
    ...startPaging<EntryRow, EntryProviderLinkRow, EntryRow, TimelineMedicationRow, NoteDocRow>(
      userId,
      groupId,
      {
        locationKey,
        filterKey,
      },
    ),
  }));
  // The kept rows are the restored window's: they stand in for the loader's (one page) until the
  // watches answer, so the first render is as tall as the one left. New loader data replaces them.
  const restored = start.initial === initial ? start.rows : undefined;
  const [paging, setPaging] = useState({
    filterKey,
    mark: jumpMark,
    limit: start.limit,
    before: start.before === undefined ? initial.before : start.before,
    // The bound the rows on screen were read with, while a moved window loads.
    from: undefined as string | null | undefined,
  });
  const newJump = !!jumpMark && jumpMark !== paging.mark;
  // Saved, not only ignored: a sheet link replaces the marker, and the old window mustn't return under it.
  if (newJump) {
    setPaging({ filterKey, mark: jumpMark, limit: PAGE_SIZE, before: initial.before, from: undefined });
  }
  const current = paging.filterKey === filterKey && !newJump;
  const requested = current ? paging.limit : PAGE_SIZE;
  const before = current ? paging.before : initial.before;
  const moving = current && paging.from !== undefined;

  // The history ends at a cutoff that moves on once a minute, so items cross
  // from the Today card's appointment into it without new rows.
  const cutoff = useHistoryCutoff(initial.cutoff);
  const entriesSql = historyQuery(groupId, filters, requested, cutoff, before);
  const entries = useLiveRows<EntryRow>(
    entriesSql.sql,
    entriesSql.params,
    restored?.entryRows ?? initial.entryRows,
  );
  const membersSql = membersQuery(groupId);
  const memberRows = useLiveQuery<MemberRow>(membersSql.sql, membersSql.params, initial.memberRows);
  const readingsSql = readingsQuery(groupId);
  const readingRows = useLiveQuery<ReadingRow>(readingsSql.sql, readingsSql.params, initial.readingRows);
  // Previews are rebuilt locally from the documents, so they include unsynced edits: only the
  // documents of the entries in the window (the same as the entries'), never the group's.
  const documentsSql = windowDocumentsQuery(
    groupId,
    historyWindow(groupId, filters, requested, cutoff, before),
  );
  const documents = useLiveRows<NoteDocRow>(
    documentsSql.sql,
    documentsSql.params,
    restored?.documentRows ?? initial.documentRows,
  );
  const documentRows = documents.rows;
  const previews = useMemo(() => toPreviews(documentRows), [documentRows]);
  const documentsById = useMemo(() => new Map(documentRows.map((row) => [row.id, row])), [documentRows]);
  // One query for every loaded entry's links (the same window as the entries), never one per row.
  const linksSql = timelineLinksQuery(groupId, filters, requested, cutoff, before);
  const links = useLiveRows<EntryProviderLinkRow>(
    linksSql.sql,
    linksSql.params,
    restored?.linkRows ?? initial.linkRows,
  );
  const linkRows = links.rows;
  // The people on them too.
  const peopleSql = timelineMembersQuery(groupId, filters, requested, cutoff, before);
  const people = useLiveRows<EntryMemberRow>(
    peopleSql.sql,
    peopleSql.params,
    restored?.peopleRows ?? initial.peopleRows,
  );
  const peopleRows = people.rows;
  // The group's own roles, whose names the people line reads (the group's, not the window's).
  const rolesSql = groupRolesQuery(groupId);
  const roleRows = useLiveQuery<GroupRoleRow>(rolesSql.sql, rolesSql.params, initial.roleRows);
  const roleNames = useMemo(() => roleNamesOf(roleRows), [roleRows]);
  const words = useWords();
  // What's ahead of the history: the Today card's appointment.
  const ahead = aheadQueries(groupId, filters, cutoff, when);
  const nextRows = useLiveQuery<EntryRow>(ahead.next.sql, ahead.next.params, initial.nextRows);
  const providersByEntry = useMemo(() => groupLinksByEntry(linkRows, fromLocalTimestamp), [linkRows]);
  const peopleByEntry = useMemo(() => {
    const byEntry = new Map<string | null, EntryMemberLink[]>();
    for (const row of peopleRows) {
      const links = byEntry.get(row.entry_id);
      if (links) links.push(toEntryMemberLink(row));
      else byEntry.set(row.entry_id, [toEntryMemberLink(row)]);
    }
    return byEntry;
  }, [peopleRows]);
  // The rows last read whole, which stay up while a moved window loads.
  const windowFresh = entries.fresh && links.fresh && people.fresh && documents.fresh;
  const [held, setHeld] = useState(entries.rows);
  // The window the rows on screen were fetched for: the cutoff's minute turn
  // refetches the same window, so it doesn't shrink the list while it does. A restored window
  // without its rows (past the cap) loads like any page, from the loader's one.
  const [settled, setSettled] = useState(restored ? requested : PAGE_SIZE);
  const zone = localTimeZone();
  // The day summaries read whole days, from the oldest shown day's baseline, of the scope's kinds.
  const scope = summaryScope(filters, nutritionOnly);
  const oldestHeld = held.slice(0, settled).at(-1)?.occurred_at;
  const summarySql = daySummaryQuery(
    groupId,
    summarySince(oldestHeld ? fromLocalTimestamp(oldestHeld) : null, cutoff, zone),
    cutoff,
    scope,
    before,
  );
  const summaries = useLiveRows<EntryRow>(
    summarySql.sql,
    summarySql.params,
    restored?.summaryRows ?? initial.summaryRows,
  );
  const summaryRows = summaries.rows;
  // The new page shows once its windows are in, so no "with …" or summary line appears after it.
  const fresh = windowFresh && summaries.fresh;
  if (fresh && settled !== requested) setSettled(requested);
  if (fresh && held !== entries.rows) setHeld(entries.rows);
  const page = pageWindow({ rowCount: entries.rows.length, requested, fresh, settled });
  if (moving && fresh) setPaging({ ...paging, from: undefined });
  const waiting = !fresh && (page.loading || moving);
  const windowBefore = moving && !fresh ? (paging.from ?? null) : before;
  // Doses and medication changes are named by their medication: one query over the same window.
  const medications = useTimelineMedications(
    groupId,
    filters,
    requested,
    cutoff,
    restored?.medicationRows,
    before,
  );
  const medicationOf = medications.medicationOf;
  // A schedule change names the passes it touched.
  const passes = useSchedulePasses(groupId);

  const members = useMemo(() => memberRows.map(toMember), [memberRows]);
  const reader = useMemo(
    () => ({
      members: new Map(memberRows.map((m) => [m.user_id, m.name])),
      meId: userId,
      roleNames,
    }),
    [memberRows, userId, roleNames],
  );
  const memberById = useMemo(() => new Map(members.map((m) => [m.userId, m])), [members]);
  const nameOf = useMemo(() => {
    const former = words.of(entryMembers)("person.former");
    return (id: string) => memberById.get(id)?.name ?? former;
  }, [memberById, words]);

  const liveDocuments = useLiveDocuments(groupId, userId, liveTitle(words));
  const liveLabels = useMemo(
    () =>
      new Map(
        liveDocuments.map((d) => [
          d.id,
          liveDotLabel(
            d.editors.map((e) => nameOf(e.userId)),
            words,
          ),
        ]),
      ),
    [liveDocuments, nameOf, words],
  );

  // A note's or event's text is its live document: its preview is the body.
  const [entryCache] = useState(() => new EntryCache());
  const shown = entryCache.build(
    wholeLogsPage(waiting ? held : entries.rows, page.limit, rowPassLogId),
    previews,
    medicationOf,
    passes,
  );
  // A pass log is never split across pages: one running past the page waits for the next.
  // The track, and its markers over the same window as the shown entries.
  const periods = useTimelinePeriods(groupId, initial);
  const markers = periodMarkers(periods.spans, {
    oldestLoaded: shown.at(-1)?.occurredAt ?? null,
    hasOlder: page.hasOlder,
    filtered: !!(filters.kind || filters.author || filters.tag || filters.match || filters.narrow),
    before: windowBefore,
  });
  const now = new Date(cutoff);
  // Keep the settled window for this history entry, for Back to it after a remount.
  const settledWindow = fresh && settled === requested;
  useEffect(() => {
    if (!settledWindow) return;
    keepPaging(userId, groupId, {
      locationKey,
      filterKey,
      limit: requested,
      before,
      rows: {
        entryRows: entries.rows,
        linkRows: links.rows,
        peopleRows,
        summaryRows,
        medicationRows: medications.rows,
        documentRows,
      },
    });
  }, [
    settledWindow,
    userId,
    groupId,
    locationKey,
    filterKey,
    requested,
    before,
    entries.rows,
    links.rows,
    peopleRows,
    summaryRows,
    medications.rows,
    documentRows,
  ]);

  const days = groupByDay(shown, zone, new Date(), words.language);

  // Reading where the window moves next, off the device.
  const [readingNewer, setReadingNewer] = useState(false);
  const windowId = JSON.stringify([filterKey, jumpMark, before, requested]);
  const latestWindow = useRef(windowId);
  useEffect(() => {
    latestWindow.current = windowId;
  }, [windowId]);
  const loadNewer = () => {
    if (!before || readingNewer || waiting) return;
    const from = before;
    setReadingNewer(true);
    readNewerWindow(getSync(), groupId, filters, from, cutoff, zone)
      .then((next) => {
        // Another filter or a new jump while it read: this answer is for a window that's gone.
        if (latestWindow.current !== windowId) return;
        setPaging({
          filterKey,
          mark: jumpMark ?? paging.mark,
          limit: requested + next.added,
          before: next.before,
          from,
        });
      })
      // A failed local read leaves the window as it is; the next scroll tries again.
      .catch(() => undefined)
      .finally(() => setReadingNewer(false));
  };
  // The nearest day with entries, on or before the chosen one (keys sort as dates).
  const landedDay = day ? (days.find((d) => d.key <= day)?.key ?? null) : null;

  return {
    days,
    hasOlder: page.hasOlder,
    loadingOlder: page.loading,
    loadOlder: () => {
      if (page.loading || readingNewer || !page.hasOlder) return;
      setPaging({
        filterKey,
        mark: jumpMark ?? paging.mark,
        limit: nextLimit(page.limit),
        before,
        from: undefined,
      });
    },
    latestVitals: toLatestVitals(readingRows),
    liveDocuments,
    liveLabelOf: (id) => liveLabels.get(id),
    nameOf,
    imageOf: (id) => memberById.get(id)?.image ?? null,
    richTextOf: (id) => {
      const row = documentsById.get(id);
      return row ? cachedRichText(row) : null;
    },
    providersOf: (id) => providersByEntry.get(id),
    peopleLineOf: (entry) => {
      const links = peopleByEntry.get(entry.id);
      return (links && peopleLine(entry, links, reader, words)) || undefined;
    },
    passPeopleLineOf: (doses) =>
      passPeopleLine(doses, (id) => peopleByEntry.get(id) ?? [], reader, words) || undefined,
    passNameOf: (id) => {
      const pass = id ? passes.find((p) => p.id === id) : undefined;
      return pass ? passLabel(pass, words) : null;
    },
    now,
    next: nextUp(toTimelineEntries(nextRows), now, zone),
    periods,
    markers,
    summaryEntries: scope === "none" ? null : toTimelineEntries(summaryRows),
    summaryScope: scope,
    restored: !!start.rows,
    returning,
    jump: day
      ? {
          day,
          bounded: !!windowBefore,
          before: windowBefore,
          notice: initial.before
            ? jumpNotice({
                day,
                shownDay: landedDay,
                language: words.language,
                filtered: !!(
                  filters.kind ||
                  filters.author ||
                  filters.vital ||
                  filters.tag ||
                  filters.narrow
                ),
              })
            : null,
          noticeDay: landedDay ?? days.at(-1)?.key ?? null,
        }
      : null,
    newer: { has: !!windowBefore, loading: readingNewer || waiting, load: loadNewer },
  };
}
