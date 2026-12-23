import type { TimelineEntry } from "~/lib/core/rpc";
import { planner } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";
import type { NoteDocRow } from "~/lib/live-notes/notes.sync";
import type { EntryRow, LocalQuery, MemberRow } from "~/lib/timeline/timeline.sync";
import type { EntryPeopleRead } from "@caretook/data/domain";
import type { EntryMemberRow } from "~/lib/timeline/entryMembers.sync";
import type { WindowNeedRow } from "~/lib/timeline/entryNeeds.sync";
import type { GroupRoleRow } from "~/lib/timeline/groupRoles.sync";
import type { RoleNames } from "~/lib/timeline/entryMembersText";
import type { LinkedContact } from "./upcomingContact";
import type { UpcomingSection } from "~/lib/appointments/upcomingDays";
import type { RecipientRow } from "~/lib/medications/medications.sync";
import type { WithTrees } from "~/lib/todos/plannerTodos";
import type { LocalTodo, SubtaskProgressRow, TodoRow } from "~/lib/todos/todos.sync";
import type { TodoTickProgress } from "~/components/todos";
import type { PastRows, UpcomingRows } from "./loadUpcoming";
import type { ContactRow, PastTextRow, RescheduledTargetRow } from "~/lib/appointments/upcomingQueries.sync";
import type { GroupTagRow, TagRow } from "~/lib/tags/tags.sync";
import type { TodoTreeNode } from "~/lib/todos/todoTreeView";
import type { UpcomingFilters, UpcomingShow } from "./upcomingFilters";

import { holderIdOf, readEntryPeople } from "@caretook/data/domain";
import { activeTag } from "@caretook/data/schema";
import { useMemo, useState } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { useGroupRecordTags, useGroupTags } from "~/components/tags";
import { matchesText, textTokens } from "~/lib/core/textFilter";
import { localTimeZone } from "~/lib/core/format";
import { isLiveEntryKind } from "~/lib/live-notes/liveEntry";
import { nextLimit, PAGE_SIZE, pageWindow } from "~/lib/core/paging";
import { useLiveQuery } from "~/lib/sync";
import { recipientQuery } from "~/lib/medications/medications.sync";
import { useNow } from "~/lib/live-notes/editors.sync";
import {
  dueTodosThrough,
  progressByParent,
  subtaskProgressQuery,
  todosQuery,
  todoTreesQuery,
  toTodos,
} from "~/lib/todos/todos.sync";
import { tagIdsOn } from "~/lib/tags/tagFilter";
import { listedMatches, splitTrees, todoDayOf, todoTrees } from "~/lib/todos/todoTreeView";
import { toPreviews } from "~/lib/live-notes/notes.sync";
import {
  fromLocalTimestamp,
  membersQuery,
  toMember,
  toTimelineEntries,
  UPCOMING_HORIZON_DAYS,
} from "~/lib/timeline/timeline.sync";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { toEntryMemberLink } from "~/lib/timeline/entryMembers.sync";
import { roleNamesOf } from "~/lib/timeline/groupRoles.sync";
import { isUpcoming } from "~/lib/appointments/upcoming";
import { showsTodo } from "~/lib/todos/todoList";
import { plannerEntryFilters, showsEntry, upcomingEntryFilters } from "./upcomingFilters";
import { useCurrentRows } from "./useCurrentRows";
import { contactsByEntry } from "./upcomingContact";
import { pastSections, upcomingSections } from "~/lib/appointments/upcomingDays";
import {
  isPlannerDay,
  isPlannerTree,
  pastDoneTrees,
  plannerDayTrees,
  showsTodos,
  withDueTodos,
  withPastTodos,
} from "~/lib/todos/plannerTodos";
import {
  inUpcomingHorizon,
  pastAuthors,
  pastDocumentsQuery,
  pastQueries,
  pastTextCondition,
  pastTextCount,
  pastTextQuery,
  rescheduledTargetsQuery,
  upcomingQueries,
} from "~/lib/appointments/upcomingQueries.sync";

// Upcoming's and the Past tab's data, live: the loaders read the first
// render's rows (`loadUpcoming`, `loadPast`), and live queries here take
// over, so other members' changes appear as they sync, and a clock moves
// items from Upcoming to the Past as their time passes.

/** The name of the member who has a todo, or null. */
const holderName = (todo: LocalTodo, nameOf: (userId: string) => string) => {
  const userId = holderIdOf(todo);
  return userId ? nameOf(userId) : null;
};

/** How often the clock ticks: an item leaves Upcoming within this long of its end. */
export const UPCOMING_TICK_MS = 30_000;

/** An entry, or a day's todo tree (on Past, a done one). */
export type UpcomingListItem = WithTrees<TimelineEntry, LocalTodo>;

export type UpcomingListData = {
  sections: UpcomingSection<UpcomingListItem>[];
  /** A rescheduled event's new one (for "Rescheduled to …"), while it's on the device and not deleted. */
  rescheduledOf: (entry: TimelineEntry) => RescheduledTarget | undefined;
  /** The clock the sections were cut with. */
  now: Date;
  nameOf: (userId: string) => string;
  imageOf: (userId: string) => string | null;
  /** The group's members, for the author filter. */
  members: { userId: string; name: string }[];
  /** An entry's linked providers, in link order, with how to reach them. */
  contactsOf: (entryId: string) => LinkedContact[] | undefined;
  /** The people on an entry and the roles it still needs (Upcoming only). */
  peopleOf?: (entry: TimelineEntry) => EntryPeopleRead;
  /** The names of the group's own roles, which the people's roles read as (Upcoming only). */
  roleNames?: RoleNames;
  /** The group's members' rows, for the people's names and avatars. */
  memberRows: MemberRow[];
  /** The recipient's zone, which todos' due days and times are in. */
  todoZone?: string;
  /** The group's tags, A to Z (the Filter menu's Tag section). */
  tags: TagRow[];
  /** A listed event's or todo's tags, for its chips. */
  tagsOf: (target: "entry" | "todo", id: string) => GroupTagRow[] | undefined;
  /** A parent todo's subtask progress (the list's one progress query). */
  progressOf?: (todoId: string) => TodoTickProgress | undefined;
  /** With subtasks on their own (Upcoming only): a subtask's parent among the rows read, for "Part of". */
  parentOf?: (parentId: string) => LocalTodo | undefined;
};

type TagRows = { tagRows: TagRow[]; entryTagRows: GroupTagRow[]; todoTagRows: GroupTagRow[] };

/**
 * The group's tags and each listed record's, live (one query per type),
 * and the filter's tags (`asked`, from `?tag=`) the group has, in the
 * order written: a deleted tag stops filtering.
 */
function useListTags(groupId: string, initial: TagRows, asked: readonly string[]) {
  const tags = useGroupTags(groupId, initial.tagRows);
  const entryTags = useGroupRecordTags(groupId, "entry", initial.entryTagRows);
  const todoTags = useGroupRecordTags(groupId, "todo", initial.todoTagRows);
  return {
    tags,
    chosen: asked.flatMap((id) => activeTag(id, tags) ?? []),
    entryTags,
    todoTags,
    tagsOf: (target: "entry" | "todo", id: string) => (target === "todo" ? todoTags : entryTags).get(id),
  };
}

/** The group's subtask progress, live, in one query: a parent's "n of m done". */
function useSubtaskProgress(groupId: string, initial: SubtaskProgressRow[]) {
  const query = subtaskProgressQuery(groupId);
  const rows = useLiveQuery<SubtaskProgressRow>(query.sql, query.params, initial);
  const progress = useMemo(() => progressByParent(rows), [rows]);
  return { progressOf: (todoId: string) => progress.get(todoId) };
}

/** Where a cancelled event was rescheduled to. */
export type RescheduledTarget = { id: string; occurredAt: string };
/** The list's documents' text, live, by id (a note's or event's document has its entry's id). */
function useDocumentPreviews(documentsSql: LocalQuery, initial: NoteDocRow[]) {
  const documentRows = useLiveQuery<NoteDocRow>(documentsSql.sql, documentsSql.params, initial);
  return useMemo(() => toPreviews(documentRows), [documentRows]);
}

/** Members, previews, contacts and reschedules: what both lists need besides their entries. */
function useListSupport(
  groupId: string,
  initial: { memberRows: MemberRow[]; targetRows: RescheduledTargetRow[] },
  contactRows: ContactRow[],
  previews: ReadonlyMap<string, string>,
) {
  const former = useText(planner)("names.former");
  const membersSql = membersQuery(groupId);
  const memberResult = useLiveRows<MemberRow>(membersSql.sql, membersSql.params, initial.memberRows);
  const membersKnown = useCurrentRows(membersSql, initial.memberRows, memberResult);
  const memberRows = memberResult.rows;
  const contacts = useMemo(() => contactsByEntry(contactRows, fromLocalTimestamp), [contactRows]);
  const members = memberRows.map(toMember);
  const targetsSql = rescheduledTargetsQuery(groupId);
  const targetRows = useLiveQuery<RescheduledTargetRow>(
    targetsSql.sql,
    targetsSql.params,
    initial.targetRows,
  );
  const targets = useMemo(
    () =>
      new Map(
        targetRows.flatMap((row) =>
          row.occurred_at
            ? [[row.id, { id: row.id, occurredAt: fromLocalTimestamp(row.occurred_at) }] as const]
            : [],
        ),
      ),
    [targetRows],
  );
  return {
    // A note's or event's text is its live document: its preview is the body.
    withPreview: (entries: TimelineEntry[]) =>
      entries.map((entry) =>
        isLiveEntryKind(entry.kind) ? { ...entry, body: previews.get(entry.id) || null } : entry,
      ),
    memberRows,
    membersKnown,
    members: members.map((m) => ({ userId: m.userId, name: m.name ?? former })),
    nameOf: (id: string) => members.find((m) => m.userId === id)?.name ?? former,
    imageOf: (id: string) => members.find((m) => m.userId === id)?.image ?? null,
    contactsOf: (id: string) => contacts.get(id),
    rescheduledOf: (entry: TimelineEntry) =>
      entry.rescheduledTo ? targets.get(entry.rescheduledTo) : undefined,
  };
}

/** Rows by the entry they're on, in their order. */
const byEntry = <T extends { entry_id: string | null }>(rows: readonly T[]) => {
  const found = new Map<string, T[]>();
  for (const row of rows) {
    if (!row.entry_id) continue;
    const there = found.get(row.entry_id);
    if (there) there.push(row);
    else found.set(row.entry_id, [row]);
  }
  return found;
};

/**
 * The people on each listed entry and the roles it still needs, live, in one
 * query each. No one until the members are known, and nothing needed until
 * the people, the needs and the members are all current (a filled role never
 * flashes as open), nor once the entry is past or cancelled.
 */
function useListPeople(
  queries: { people: LocalQuery; needs: LocalQuery },
  initial: { peopleRows: EntryMemberRow[]; needRows: WindowNeedRow[] },
  { memberRows, membersKnown }: { memberRows: MemberRow[]; membersKnown: boolean },
  at: Date,
) {
  const { people, needs } = queries;
  const links = useLiveRows<EntryMemberRow>(people.sql, people.params, initial.peopleRows);
  const needed = useLiveRows<WindowNeedRow>(needs.sql, needs.params, initial.needRows);
  const linksCurrent = useCurrentRows(people, initial.peopleRows, links);
  const needsCurrent = useCurrentRows(needs, initial.needRows, needed);
  const known = membersKnown && linksCurrent && needsCurrent;
  const linksOf = useMemo(() => byEntry(links.rows), [links.rows]);
  const needsOf = useMemo(() => byEntry(needed.rows), [needed.rows]);
  const memberIds = useMemo(
    () => (membersKnown ? new Set(memberRows.map((m) => m.user_id)) : undefined),
    [memberRows, membersKnown],
  );
  return (entry: TimelineEntry): EntryPeopleRead => {
    const read = readEntryPeople({
      entry,
      links: (linksOf.get(entry.id) ?? []).map(toEntryMemberLink),
      needs: needsOf.get(entry.id) ?? [],
      memberIds,
      canNeed: known && entry.kind === "event" && !entry.cancelledAt && isUpcoming(entry, at),
    });
    return membersKnown ? read : { ...read, roles: [] };
  };
}

/** How many events and todos the sections list: each todo shown (not dimmed) once, whichever days it's under. */
const countListed = (sections: readonly UpcomingSection<UpcomingListItem>[]) => {
  let entries = 0;
  const todoIds = new Set<string>();
  const visit = (node: TodoTreeNode<LocalTodo>) => {
    if (!node.context) todoIds.add(node.todo.id);
    node.children.forEach(visit);
  };
  for (const section of sections)
    for (const item of section.items) {
      if (isPlannerTree(item)) visit(item.tree);
      else entries += 1;
    }
  return entries + todoIds.size;
};

/**
 * Everything Upcoming shows, live. `q` (the search box) keeps the entries
 * whose title, place or text and the todos whose title or assignee has every
 * word typed; Upcoming isn't paged, so it filters what it has. `authors` and
 * `tags` (`?author=`, `?tag=`) are each any of: the authors in the events'
 * queries (`upcomingEntryFilters`, as `loadUpcoming` reads them), the tags the
 * group has here, on events and todos alike; an author hides the todos, as Events (`show`) does,
 * and Todos hides the events. `who` (`?who=`) narrows both by who is on them
 * or assigned (`showsEntry`, `showsTodo`). `view` (`?subtasks=`) `own` lists
 * each dated todo on its own (`splitTrees`), placed by its own due, with a
 * `parentOf` for its "Part of" from the tree rows. `count` is the events and
 * todos listed (the result line's), `availableTags` the tags the open sheet offers.
 */
export function useUpcomingData({
  groupId,
  show = "all",
  authors = [],
  tags = [],
  view = "tree",
  who = "everyone",
  q = "",
  initial,
}: Partial<UpcomingFilters> & {
  groupId: string;
  q?: string;
  initial: UpcomingRows;
}): UpcomingListData & {
  /** The tag filters in effect: the group's tags among `?tag=`, in the order written. */
  chosenTags: TagRow[];
  count: number;
  /**
   * The tags that would show an event or a todo, given the other filters and the text (not the tags
   * chosen): those on a listed event, or on a todo that places a day's tree. Only the open sheet calls it.
   */
  availableTags: () => Set<string>;
} {
  const { userId } = useGroup();
  const now = useNow(UPCOMING_TICK_MS);
  const tagging = useListTags(groupId, initial, tags);
  const { chosen, entryTags, todoTags } = tagging;
  const chosenIds = new Set(chosen.map((t) => t.id));
  /** Whether a record with these tags passes the tag filter: any chosen tag, or none chosen. */
  const tagged = (on: readonly GroupTagRow[] | undefined) =>
    !chosen.length || !!on?.some((l) => chosenIds.has(l.id));
  const filters = upcomingEntryFilters({ show, authors });
  const queries = upcomingQueries(groupId, filters, now);
  const entryRows = useLiveQuery<EntryRow>(queries.entries.sql, queries.entries.params, initial.entryRows);
  const contactRows = useLiveQuery<ContactRow>(
    queries.contacts.sql,
    queries.contacts.params,
    initial.contactRows,
  );
  const previews = useDocumentPreviews(queries.documents, initial.documentRows);
  const support = useListSupport(groupId, initial, contactRows, previews);
  const tokens = textTokens(q);
  // The recipient's zone, which todos' due days and times are in.
  const recipientSql = recipientQuery(groupId);
  const recipient = useLiveQuery<RecipientRow>(recipientSql.sql, recipientSql.params, initial.recipientRows);
  const todoZone = recipient[0]?.time_zone || "UTC";
  const at = new Date(now);
  const peopleOf = useListPeople(queries, initial, support, at);
  // The group's own roles: one query for the list, whatever its rows.
  const roleRows = useLiveQuery<GroupRoleRow>(queries.roles.sql, queries.roles.params, initial.roleRows);
  const roleNames = useMemo(() => roleNamesOf(roleRows), [roleRows]);
  const zone = localTimeZone();
  // The events before the tag test: the list and the tag choices both start from them.
  const anyTag =
    show === "todos"
      ? []
      : support
          .withPreview(toTimelineEntries(entryRows))
          .filter(
            (e) =>
              inUpcomingHorizon(e, at) &&
              matchesText(tokens, e.title, e.place, e.body) &&
              showsEntry(who, peopleOf(e), userId),
          );
  const sections = upcomingSections(
    anyTag.filter((e) => tagged(entryTags.get(e.id))),
    at,
    zone,
  );
  // The trees: the trees' one query, cut per day through
  // Upcoming's last day (`plannerDayTrees`), live: completing a todo drops it out.
  const treesSql = todoTreesQuery(groupId);
  const treeRows = useLiveQuery<TodoRow>(treesSql.sql, treesSql.params, initial.todoRows);
  const treeTodos = useMemo(() => toTodos(treeRows), [treeRows]);
  // Who, the tags and the text pick todos; a match keeps its subtree and its ancestors as context.
  const whoAndTextMatch = (t: LocalTodo) =>
    showsTodo(who, t, userId) &&
    matchesText(tokens, t.title, t.assigneeName ?? t.contact?.name, holderName(t, support.nameOf));
  const matches =
    who !== "everyone" || chosen.length || tokens.length
      ? (t: LocalTodo) => tagged(todoTags.get(t.id)) && whoAndTextMatch(t)
      : undefined;
  const own = view === "own";
  const treesOf = (matching?: (t: LocalTodo) => boolean) =>
    (own ? splitTrees : todoTrees)(treeTodos, { now: at, timeZone: todoZone, matches: matching });
  const through = dueTodosThrough(at, todoZone, UPCOMING_HORIZON_DAYS);
  // Any author hides the todos (an author is who wrote an entry).
  const withTodos = showsTodos({ kind: filters.kind, author: authors[0] ?? null });
  const todos = withTodos ? plannerDayTrees(treesOf(matches), at, todoZone, { through }) : [];
  const availableTags = () => {
    const events = upcomingSections(anyTag, at, zone).flatMap((section) => section.items);
    const placed = withTodos
      ? listedMatches(treesOf(whoAndTextMatch), whoAndTextMatch, (t) =>
          isPlannerDay(todoDayOf(t, at, todoZone), through),
        )
      : [];
    return new Set([
      ...tagIdsOn(
        events.map((e) => e.id),
        entryTags,
      ),
      ...tagIdsOn(
        placed.map((t) => t.id),
        todoTags,
      ),
    ]);
  };
  // On their own, a subtask's "Part of" (and its quick add's chain): its parent among the tree rows.
  const byId = useMemo(() => (own ? new Map(treeTodos.map((t) => [t.id, t])) : null), [own, treeTodos]);
  const tree = useSubtaskProgress(groupId, initial.progressRows);
  const listed = withDueTodos(sections, todos, at, zone, todoZone);
  return {
    sections: listed,
    rescheduledOf: support.rescheduledOf,
    now: at,
    nameOf: support.nameOf,
    imageOf: support.imageOf,
    members: support.members,
    contactsOf: support.contactsOf,
    peopleOf,
    roleNames,
    memberRows: support.memberRows,
    todoZone,
    tags: tagging.tags,
    chosenTags: chosen,
    count: countListed(listed),
    availableTags,
    tagsOf: tagging.tagsOf,
    progressOf: tree.progressOf,
    parentOf: byId ? (parentId: string) => byId.get(parentId) : undefined,
  };
}

export type PastData = UpcomingListData & {
  /** The carried tags (`?tag=`) the group has, in the order written. */
  pastTags: TagRow[];
  /** How many past events and done todos match, every page (the result line's count). */
  count: number;
  /**
   * Who logged a past event the tab would list, given the text and the carried tags (not the people
   * chosen), as lower-cased ids. Only the open sheet calls it.
   */
  availableAuthors: () => Set<string>;
  hasOlder: boolean;
  loadingOlder: boolean;
  loadOlder: () => void;
};

/**
 * The Past tab's events, live, paged like the timeline: scrolling near the
 * end grows the window by a page, and new authors, tags or text start from
 * one page. `authors` and `tags` (`?author=`, `?tag=`) are each any of
 * (`plannerEntryFilters`, as `loadPast` reads them). `q` (the search box) is
 * matched over every past event's text (`pastTextCondition`), and the
 * matching ids go into the paged local query, so an event older than the
 * loaded page is found too; `count` is every match the list shows. The text
 * is read for every author, and the authors narrow only the paged query and the count.
 * The done todos (`pastDoneTrees`: done trees on the day they were completed) go among
 * the events as far back as the events' pages reach (all of them once there is nothing
 * older, or under Todos); the tags and the text pick them as on Upcoming, and an author
 * hides them. `show` (Upcoming's Show) lists both, events only or todos only.
 */
export function usePastEvents({
  groupId,
  show = "all",
  authors,
  tags,
  q = "",
  initial,
}: {
  groupId: string;
  show?: UpcomingShow;
  authors: readonly string[];
  tags: readonly string[];
  q?: string;
  initial: PastRows;
}): PastData {
  const now = useNow(UPCOMING_TICK_MS);
  const tagging = useListTags(groupId, initial, tags);
  const pastTags = tagging.chosen;
  const filtersBy = (people: readonly string[]) =>
    plannerEntryFilters(
      people,
      tags,
      tagging.tags.map((t) => t.id),
    );
  const anyAuthor = filtersBy([]);
  const filterKey = `${authors.join(",")}\n${pastTags.map((t) => t.id).join(",")}\n${q.trim()}`;
  const [paging, setPaging] = useState({ filterKey, limit: PAGE_SIZE });
  const requested = paging.filterKey === filterKey ? paging.limit : PAGE_SIZE;

  const previews = useDocumentPreviews(
    pastDocumentsQuery(groupId, anyAuthor, initial.cutoff),
    initial.documentRows,
  );
  const textSql = pastTextQuery(groupId, anyAuthor, initial.cutoff);
  const textRows = useLiveQuery<PastTextRow>(textSql.sql, textSql.params, initial.textRows);
  const match = useMemo(() => pastTextCondition(textRows, previews, q), [textRows, previews, q]);
  const count = useMemo(
    () => pastTextCount(textRows, previews, q, new Date(now), authors),
    [textRows, previews, q, now, authors],
  );

  const queries = pastQueries(groupId, { ...filtersBy(authors), match }, requested, initial.cutoff);
  const entries = useLiveRows<EntryRow>(queries.entries.sql, queries.entries.params, initial.entryRows);
  const contacts = useLiveRows<ContactRow>(
    queries.contacts.sql,
    queries.contacts.params,
    initial.contactRows,
  );
  const support = useListSupport(groupId, initial, contacts.rows, previews);
  const page = pageWindow({
    rowCount: entries.rows.length,
    requested,
    fresh: entries.fresh && contacts.fresh,
  });

  const at = new Date(now);
  const zone = localTimeZone();
  const withEvents = show !== "todos";
  const shown = withEvents ? support.withPreview(toTimelineEntries(entries.rows.slice(0, page.limit))) : [];
  const events = pastSections(shown, at, zone);
  const hasOlder = withEvents && page.hasOlder;

  // The done trees: one live query of the done todos the tab lists, built and placed here.
  const doneSql = todosQuery(groupId, { done: true, doneListed: true });
  const doneRows = useLiveQuery<TodoRow>(doneSql.sql, doneSql.params, initial.doneRows);
  const doneTodos = useMemo(() => toTodos(doneRows), [doneRows]);
  const recipientSql = recipientQuery(groupId);
  const recipient = useLiveQuery<RecipientRow>(recipientSql.sql, recipientSql.params, initial.recipientRows);
  const todoZone = recipient[0]?.time_zone || "UTC";
  const tree = useSubtaskProgress(groupId, initial.progressRows);
  const tokens = textTokens(q);
  const chosenIds = new Set(pastTags.map((t) => t.id));
  const todoMatch =
    pastTags.length || tokens.length
      ? (t: LocalTodo) =>
          (!pastTags.length || !!tagging.todoTags.get(t.id)?.some((l) => chosenIds.has(l.id))) &&
          matchesText(tokens, t.title, t.assigneeName ?? t.contact?.name, holderName(t, support.nameOf))
      : undefined;
  const withTodos = show !== "event" && showsTodos({ author: authors[0] ?? null });
  const doneTrees = withTodos ? pastDoneTrees(doneTodos, at, todoZone, zone, todoMatch) : [];
  // As far back as the events reach: an older tree comes with the page that reaches its day.
  const since = hasOlder ? events.at(-1)?.key : undefined;
  const listed = withPastTodos(events, doneTrees, at, zone, since);
  const todoCount = countListed([{ key: "", label: "", items: doneTrees }]);
  return {
    sections: listed,
    rescheduledOf: support.rescheduledOf,
    now: at,
    nameOf: support.nameOf,
    imageOf: support.imageOf,
    members: support.members,
    contactsOf: support.contactsOf,
    memberRows: support.memberRows,
    todoZone,
    tags: tagging.tags,
    pastTags,
    count: (withEvents ? count : 0) + todoCount,
    availableAuthors: () => pastAuthors(textRows, previews, q, at),
    tagsOf: tagging.tagsOf,
    progressOf: tree.progressOf,
    hasOlder,
    loadingOlder: page.loading,
    loadOlder: () => {
      if (page.loading || !page.hasOlder) return;
      setPaging({ filterKey, limit: nextLimit(page.limit) });
    },
  };
}
