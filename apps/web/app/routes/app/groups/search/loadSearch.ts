import type { SearchItemType } from "@caretook/data/schema";
import type { LinkedProviderName } from "~/lib/providers/entryProviders";
import type { WithMedication } from "~/lib/medications/medicationEntries";
import type { TimelineEntry } from "~/lib/core/rpc";
import type { ResultSection, SearchPageQuery } from "~/lib/search/searchResults";
import type { SyncDb } from "~/lib/sync";
import type { SearchIndexStatus } from "~/lib/search/search.sync";
import type { LocalMedication } from "~/lib/medications/medications.sync";
import type { LocalProvider } from "~/lib/providers/providers.sync";
import type { LocalTodo } from "~/lib/todos/todos.sync";
import type { LocalCondition } from "~/lib/profiles/conditions.sync";
import type { ProviderResultRow, SearchTodoRow } from "~/lib/search/searchPage.sync";
import type { TagRow } from "~/lib/tags/tags.sync";

import { activeTag } from "@caretook/data/schema";
import { groupLinksByEntry } from "~/lib/providers/entryProviders";
import { isLiveEntryKind } from "~/lib/live-notes/liveEntry";
import { medicationIdOf, withMedication } from "~/lib/medications/medicationEntries";
import { searchSections, sectionLimits, treeHits, withoutLinked } from "~/lib/search/searchResults";
import { loadSchedulePasses, toPasses } from "~/lib/medications/medicationPasses.sync";
import { toEntryMedication } from "~/lib/medications/medicationTimeline.sync";
import { toMedication } from "~/lib/medications/medications.sync";
import { previewText } from "~/lib/live-notes/notes.sync";
import { joinPlaceNames } from "~/lib/providers/providerPlaces";
import { parsePlaceList } from "~/lib/providers/providerPlaces.sync";
import { toProvider } from "~/lib/providers/providers.sync";
import { toTodo } from "~/lib/todos/todos.sync";
import { toConditions } from "~/lib/profiles/conditions.sync";
import { rangeUntilNow } from "~/lib/care-periods/periodSearch";
import { loadSearchPeriods, searchPeriodRange } from "~/lib/care-periods/periodSearch.sync";
import { matchingTagIds, searchGroup, searchIndexStatus, taggedItems } from "~/lib/search/search.sync";
import {
  readLinkedContactIds,
  readSearchConditions,
  readSearchEntries,
  readSearchEntryLinks,
  readSearchEntryMedications,
  readSearchMedications,
  readSearchNotes,
  readSearchProviders,
  readSearchTagLinks,
  readSearchTodos,
  readTodoRoots,
  searchTodoTreesQuery,
} from "~/lib/search/searchPage.sync";
import { tagsQuery } from "~/lib/tags/tags.sync";
import { fromLocalTimestamp, readRows, toTimelineEntry } from "~/lib/timeline/timeline.sync";
import { isEmptySearch, parseSearch } from "@caretook/data/domain";

// The search page's reads: the index's matches for one group, arranged into
// sections (`lib/search/searchResults`), then the rows they show, read locally in
// one query per type (never one per result: `lib/search/searchPage.sync`). Used by the loader (so Back
// shows the same results at once) and by `useSearchPage` (as the text and
// the index change).

/** An entry as a result shows it: with its medication and linked providers (its author is named by the members). */
export type EntryResult = TimelineEntry & WithMedication & { providers: LinkedProviderName[] };
export type ProviderResult = LocalProvider & { placeNames: string | null };

export type SearchPageData = SearchPageQuery & {
  /** The index's state when this was read ("preparing": results may be missing). */
  status: SearchIndexStatus;
  /** The text has no word to search for (empty, or only exclusions). */
  empty: boolean;
  /** The tag filter's name, while `tag` is one of the group's tags (else both are null). */
  tagName: string | null;
  sections: ResultSection[];
  entries: Record<string, EntryResult>;
  providers: Record<string, ProviderResult>;
  medications: Record<string, LocalMedication>;
  /** The shown todos' whole trees, as rows, and the ids of those that matched. */
  todos: { rows: SearchTodoRow[]; matched: string[] };
  conditions: Record<string, LocalCondition>;
  /** The matching saved people who are members of the group (by the contact's id): each shows as that member. */
  linked: string[];
  /** The notes' text of the providers, medications and matched todos shown (by their id), for snippets. */
  notes: Record<string, string>;
  /** The tags the text names (`matchingTagIds`) that each result shown carries, by its id, A to Z. */
  namedTags: Record<string, NamedTag[]>;
};

/** A tag the search's text names, as a result's chip shows it. */
export type NamedTag = Pick<TagRow, "id" | "name" | "color">;

const byId = <T extends { id: string }>(rows: T[]) => Object.fromEntries(rows.map((r) => [r.id, r]));

const idsOf = (sections: ResultSection[]): ResultIds =>
  Object.fromEntries(sections.map((s) => [s.type, s.hits.map((h) => h.id)]));

/**
 * The text of the documents with these ids (an entry's, provider's or
 * medication's document has its owner's id), pending typing included.
 */
const readNotes = async (db: SyncDb, groupId: string, ids: string): Promise<Map<string, string>> => {
  const rows = await readSearchNotes(db, groupId, ids);
  return new Map(rows.map((row) => [row.id, previewText(row)]));
};

const readEntries = async (db: SyncDb, groupId: string, ids: string) => {
  const rows = await readSearchEntries(db, groupId, ids);
  const entries = rows.flatMap((row) => toTimelineEntry(row) ?? []);
  const medicationIds = JSON.stringify(entries.flatMap((e) => medicationIdOf(e) ?? []));
  const liveIds = JSON.stringify(entries.filter((e) => isLiveEntryKind(e.kind)).map((e) => e.id));
  const [medications, linkRows, notes, passRows] = await Promise.all([
    readSearchEntryMedications(db, groupId, medicationIds),
    readSearchEntryLinks(db, ids),
    readNotes(db, groupId, liveIds),
    loadSchedulePasses(db, groupId),
  ]);
  const passes = toPasses(passRows);
  const medicationById = new Map(medications.map((m) => [m.id, toEntryMedication(m)]));
  const providersByEntry = groupLinksByEntry(linkRows, fromLocalTimestamp);
  return byId(
    entries.map((entry): EntryResult => ({
      // A note's or event's text is its document (as on the timeline).
      ...withMedication(
        isLiveEntryKind(entry.kind) ? { ...entry, body: notes.get(entry.id) || null } : entry,
        (id) => medicationById.get(id) ?? null,
        passes,
      ),
      providers: providersByEntry.get(entry.id) ?? [],
    })),
  );
};

/** The result for a row, or null when it isn't one (unreadable, or deleted). */
export const toProviderResult = (row: ProviderResultRow): ProviderResult | null => {
  const provider = row.deleted_at ? null : toProvider(row);
  return provider && { ...provider, placeNames: joinPlaceNames(parsePlaceList(row.place_names)) };
};

const readProviders = async (db: SyncDb, groupId: string, ids: string) => {
  const rows = await readSearchProviders(db, groupId, ids);
  return byId(rows.flatMap((row) => toProviderResult(row) ?? []));
};

const readMedications = async (db: SyncDb, groupId: string, ids: string) => {
  const rows = await readSearchMedications(db, groupId, ids);
  return byId(rows.flatMap((row) => toMedication(row) ?? []));
};

const readTodos = async (db: SyncDb, groupId: string, ids: string) => {
  const rows = await readSearchTodos(db, groupId, ids);
  return byId(rows.flatMap((row) => toTodo(row) ?? []));
};

const readConditions = async (db: SyncDb, groupId: string, ids: string) => {
  const rows = await readSearchConditions(db, groupId, ids);
  return byId(toConditions(rows));
};

/** The ids of the rows to read, by type (a type left out reads none). */
export type ResultIds = Partial<Record<SearchItemType, readonly string[]>>;

/** The rows `readResultRows` read, by type and id: what search's result items show. */
export type ResultRows = {
  entries: Record<string, EntryResult>;
  providers: Record<string, ProviderResult>;
  medications: Record<string, LocalMedication>;
  todos: Record<string, LocalTodo>;
  conditions: Record<string, LocalCondition>;
};

/**
 * The live rows with these ids, as search's result items show them (entries
 * with their medication and linked providers; providers with their practice), one query per type, never one per row. A deleted or missing row
 * is left out.
 */
export const readResultRows = async (db: SyncDb, groupId: string, ids: ResultIds): Promise<ResultRows> => {
  const of = (type: SearchItemType) => JSON.stringify(ids[type] ?? []);
  const [entries, providers, medications, todos, conditions] = await Promise.all([
    readEntries(db, groupId, of("entry")),
    readProviders(db, groupId, of("provider")),
    readMedications(db, groupId, of("medication")),
    readTodos(db, groupId, of("todo")),
    readConditions(db, groupId, of("condition")),
  ]);
  return { entries, providers, medications, todos, conditions };
};

/** Which of `tags` (named by the text) each of the results (`ids`) carries, in one query. */
const readNamedTags = async (db: SyncDb, groupId: string, tags: readonly TagRow[], ids: string) => {
  if (!tags.length) return {};
  const links = await readSearchTagLinks(db, groupId, JSON.stringify(tags.map((t) => t.id)), ids);
  const carried = new Set(links.map((l) => `${l.record_id} ${l.tag_id}`));
  const shown = JSON.parse(ids) as string[];
  return Object.fromEntries(
    shown.flatMap((id) => {
      const on = tags.filter((t) => carried.has(`${id} ${t.id}`));
      return on.length ? [[id, on.map(({ id, name, color }): NamedTag => ({ id, name, color }))]] : [];
    }),
  );
};

/**
 * The range a search is narrowed to: the period's dates (the current one's
 * up to now), or null for any time. A period that isn't on the track (deleted
 * since, another group's) narrows nothing.
 */
const periodSearchRange = async (db: SyncDb, groupId: string, periodId: string | null) => {
  if (!periodId) return null;
  const range = searchPeriodRange(await loadSearchPeriods(db, groupId), periodId);
  return range && rangeUntilNow(range, new Date());
};

/**
 * The search page for `query` in one group (within its care period's dates,
 * when it names one: entries only; with a tag, only the items carrying it,
 * and with a tag and no text, every live one of them, conditions left out:
 * `taggedItems`). An unknown or deleted tag is no filter. While the index is being
 * prepared (a first open, a new format) it may find nothing yet; the page
 * says so and searches again when it's ready.
 */
export const loadSearch = async (
  db: SyncDb,
  groupId: string,
  query: SearchPageQuery,
): Promise<SearchPageData> => {
  const status = searchIndexStatus();
  const parsed = parseSearch(query.q);
  // A tag the text names finds the items carrying it, so the tags are read for any text.
  const groupTags = query.tag || query.q.trim() ? await readRows<TagRow>(db, tagsQuery(groupId)) : [];
  const tag = query.tag ? activeTag(query.tag, groupTags) : null;
  const named = new Set(matchingTagIds(groupTags, parsed));
  const namedTags = groupTags.filter((t) => named.has(t.id));
  const none: SearchPageData = {
    ...query,
    tag: tag?.id ?? null,
    tagName: tag?.name ?? null,
    status,
    empty: isEmptySearch(parsed),
    sections: [],
    entries: {},
    providers: {},
    medications: {},
    todos: { rows: [], matched: [] },
    conditions: {},
    linked: [],
    notes: {},
    namedTags: {},
  };
  // A tag with no text lists what carries it, without the index.
  const listing = !!tag && !query.q.trim();
  if (!listing && (none.empty || status === "unavailable")) return none;
  let sections: ResultSection[];
  let linked: string[];
  let matchedIn: ReadonlyMap<string, readonly string[]>;
  try {
    const limits = sectionLimits(query.all);
    const results = listing
      ? await taggedItems(db, groupId, tag.id, limits)
      : await searchGroup(
          db,
          groupId,
          parsed,
          limits,
          await periodSearchRange(db, groupId, query.period),
          tag?.id ?? null,
          namedTags.map((t) => t.id),
        );
    // A found todo or step shows in its whole tree, each tree once.
    const todoHits = results.todo.hits;
    const roots = todoHits.length
      ? await readTodoRoots(db, groupId, JSON.stringify(todoHits.map((h) => h.id)))
      : [];
    const trees = treeHits(todoHits, new Map(roots.map((r) => [r.id, r.root])));
    matchedIn = trees.matched;
    // A saved person who is a member shows as that member, once.
    const isLinked = results.provider.hits.length ? await readLinkedContactIds(db, groupId) : [];
    const provider = withoutLinked(results.provider, new Set(isLinked));
    linked = provider.matched;
    sections = searchSections({ ...results, provider, todo: trees }, query);
  } catch (e) {
    // The index's tables are being created (or rebuilt): nothing to show yet.
    if (status === "preparing") return none;
    throw e;
  }
  const { todo: roots = [], ...ids } = idsOf(sections);
  const matched = roots.flatMap((root) => matchedIn.get(root) ?? []);
  const owners = [
    ...(ids.provider ?? []),
    ...(ids.medication ?? []),
    ...(ids.condition ?? []),
    ...matched,
    ...linked,
  ];
  const ownerIds = JSON.stringify(owners);
  const hitIds = JSON.stringify([...owners, ...(ids.entry ?? [])]);
  const [{ entries, providers, medications, conditions }, todoRows, notes, carried] = await Promise.all([
    readResultRows(db, groupId, ids),
    roots.length ? readRows<SearchTodoRow>(db, searchTodoTreesQuery(groupId, roots)) : [],
    readNotes(db, groupId, ownerIds),
    readNamedTags(db, groupId, namedTags, hitIds),
  ]);
  // An item deleted since it was indexed drops out (the index catches up in a moment).
  const shown = {
    entry: entries,
    provider: providers,
    medication: medications,
    todo: byId(todoRows),
    condition: conditions,
  };
  return {
    ...none,
    sections: sections.map((s) => ({ ...s, hits: s.hits.filter((h) => h.id in shown[s.type]) })),
    entries,
    providers,
    medications,
    todos: { rows: todoRows, matched },
    conditions,
    linked,
    notes: Object.fromEntries(notes),
    namedTags: carried,
  };
};
