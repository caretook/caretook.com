import type { OpenNeed } from "@caretook/data/domain";
import type { Words } from "@caretook/data/i18n";
import type { TimelineEntryKind } from "@caretook/data/schema";
import type { FilterSection, ListChoiceSpec } from "../../../../components/ui/filterModel";
import type { ListExtraChip } from "../../../../components/ui/SheetFilterBar";
import type { EntryFilters } from "../../../../lib/timeline/timeline.sync";
import type { TimelineFilters } from "../../../../lib/timeline/timelineFilters";
import { SUBTASKS_PARAM, todoViewOf, todoViewSection } from "../../../../lib/todos/todoView";
import type { TodoWho } from "../../../../lib/todos/todoList";
import type { TodoView } from "../../../../lib/todos/todoView";

import { common, labelWords, planner } from "@caretook/data/i18n";
import { filterName } from "@caretook/data/labels/filters";
import { TAG_PARAM, tagFromParams } from "@caretook/data/schema";
import { formatOrList } from "../../../../lib/core/format";
import { activeWords } from "../../../../lib/i18n/useWords";
import { tagFilterSection } from "../../../../lib/tags/tagFilter";
import { choicesCondition, NO_CHOICES } from "../../../../lib/timeline/timelineFilterQuery.sync";
import {
  AUTHOR_PARAM,
  isRowId,
  KIND_PARAM,
  normalizeQuery,
  parseFilters,
  QUERY_PARAM,
} from "../../../../lib/timeline/timelineFilters";
import { DEFAULT_WHO, WHO_PARAM, whoOf } from "../../../../lib/todos/todoList";
import { whoSection } from "../todos/whoSection";

// Upcoming's and Past's filters: the timeline's `?kind=event` and `?author=`
// (Upcoming's read through `lib/timeline/timelineFilters`; Past reads every
// `?author=` itself, its sheet's By), for todos only, `?show=todos`, and the
// tag (`?tag=`, events and todos alike: a section on Upcoming, a chip carried
// to Past, which reads every one), and who it's assigned to (`?who=`, the
// Todos tab's) and the todo view (`?subtasks=own`): sections on Upcoming,
// carried to Past and back like the tag, though Past ignores both.
// Pure, so web:unit tests it.

/** What Upcoming lists: everything (default), events only, or todos only. */
export const UPCOMING_SHOWS = ["all", "event", "todos"] as const;
export type UpcomingShow = (typeof UPCOMING_SHOWS)[number];

/**
 * Todos only is not a timeline kind, so it has its own parameter:
 * `?show=todos`. Events are the timeline's `?kind=event`. The two exclude
 * each other (`?show=todos` wins if both are written).
 */
export const SHOW_PARAM = "show";

/** The timeline's author filter (the Planner has no `?upcoming=` switch). */
type UpcomingFilters = Pick<TimelineFilters, "author">;

/**
 * Upcoming's filters: what it shows, and the author. `kind` is what the
 * entry queries filter by (events, or none), `todosOnly` leaves out every
 * entry. A kind Upcoming doesn't list (`?kind=vital`, `?kind=note`) reads as All.
 * `view` is the todos' (`todoViewOf`): in their tree, or on their own.
 */
export const parseUpcomingFilters = (
  search: string,
): UpcomingFilters & {
  kind: TimelineEntryKind | null;
  show: UpcomingShow;
  todosOnly: boolean;
  /** `?tag=` as written: whether the group has it is the screen's to check (`activeTag`). */
  tag: string | null;
  view: TodoView;
  /** `?who=`, the Todos tab's: an unknown one reads as everyone. */
  who: TodoWho;
} => {
  const { kind, author } = parseFilters(search);
  const params = new URLSearchParams(search);
  const todosOnly = params.get(SHOW_PARAM) === "todos";
  const show: UpcomingShow = todosOnly ? "todos" : kind === "event" ? "event" : "all";
  return {
    kind: show === "event" ? "event" : null,
    author,
    show,
    todosOnly,
    tag: tagFromParams(params),
    view: todoViewOf(search),
    who: whoOf(search),
  };
};

/** Every distinct row id `param` holds (lower-cased), in the order written; anything else is dropped. */
const idsOf = (params: URLSearchParams, param: string) => [
  ...new Set(params.getAll(param).flatMap((v) => (isRowId(v.trim()) ? [v.trim().toLowerCase()] : []))),
];

/**
 * The Past tab's filters: past events only, so who logged them (`?author=`,
 * user ids) and the tags (`?tag=`, carried from Upcoming), each repeated for
 * several. One value reads as it always has.
 */
export const parsePastFilters = (search: string): { authors: string[]; tags: string[] } => {
  const params = new URLSearchParams(search);
  return { authors: idsOf(params, AUTHOR_PARAM), tags: idsOf(params, TAG_PARAM) };
};

/**
 * The shared entry queries' filters for the Planner's authors and tags: one
 * `narrow` condition (`choicesCondition` with Logged by and Tag only: any of
 * each, the two ANDed), the single `author` and `tag` left null. A tag the
 * group doesn't have (`groupTagIds`: deleted, or never its own) is no filter.
 */
export const plannerEntryFilters = (
  authors: readonly string[],
  tags: readonly string[],
  groupTagIds: readonly string[],
): EntryFilters => {
  const groupTags = new Map(groupTagIds.map((id) => [id.toLowerCase(), id]));
  return {
    kind: null,
    author: null,
    tag: null,
    narrow: choicesCondition({
      ...NO_CHOICES,
      loggedBy: authors,
      tags: tags.flatMap((id) => groupTags.get(id.toLowerCase()) ?? []),
    }),
  };
};

/** Past's By section's place in the URL: `?author=`, any of `ids` (lower-cased user ids). */
export const pastBySpec = (ids: readonly string[]): ListChoiceSpec => ({
  section: AUTHOR_PARAM,
  param: AUTHOR_PARAM,
  pick: "any",
  values: ids,
});

type Named = { id: string; name: string };

/**
 * Upcoming's Filter menu sections: Show (All, Events, Todos), then Assigned
 * to when `who` is given (the Todos tab's section, `whoSection`), then Tag
 * when the group has tags (`tagFilterSection`), then Subtasks (the todo
 * lists' one view section, `todoViewSection`).
 */
export const upcomingFilterSections = (
  search: string,
  show: UpcomingShow,
  tags: readonly Named[],
  view: TodoView = todoViewOf(search),
  who?: TodoWho,
  words: Words = activeWords(),
): FilterSection[] => {
  const t = words.of(planner);
  const tag = tagFilterSection(search, tags, words);
  return [
    {
      id: "show",
      title: labelWords({ filterName }, "show", words),
      current: show,
      defaultId: "all",
      options: UPCOMING_SHOWS.map((s) => ({
        id: s,
        label: t(`show.${s}`),
        search: setShow(search, s),
      })),
    },
    ...(who ? [whoSection(search, who, words)] : []),
    ...(tag ? [tag] : []),
    todoViewSection(search, view, words),
  ];
};

/** `search` with `?tag=` holding exactly `tags`, where it stood or else at the end; the rest kept. */
const withTags = (search: string, tags: readonly string[]) => {
  const out = new URLSearchParams();
  let written = false;
  const put = () => {
    if (!written) for (const id of tags) out.append(TAG_PARAM, id);
    written = true;
  };
  for (const [key, value] of new URLSearchParams(search)) {
    if (key === TAG_PARAM) put();
    else out.append(key, value);
  }
  put();
  const text = out.toString();
  return text ? `?${text}` : "";
};

/**
 * Past's tag chip (carried from Upcoming; Past has no Tag section): the
 * tags' names as one chip ("a or b": any of them); its x drops every `?tag=`, Undo puts them back.
 */
export const pastTagChip = (tags: readonly Named[], words: Words = activeWords()): ListExtraChip[] => {
  if (tags.length === 0) return [];
  const label = formatOrList(
    tags.map((t) => t.name),
    words.language,
  );
  return [
    {
      id: "tag",
      label,
      name: words.of(common)("kit.clearFilter", { label }),
      remove: (search) => withTags(search, []),
      restore: (search) =>
        withTags(
          search,
          tags.map((t) => t.id),
        ),
    },
  ];
};

/** `search` showing `show`: the other choice's parameter goes, the rest is kept. */
export const setShow = (search: string, show: UpcomingShow) => {
  const params = new URLSearchParams(search);
  params.delete(KIND_PARAM);
  params.delete(SHOW_PARAM);
  const out = new URLSearchParams();
  if (show === "event") out.set(KIND_PARAM, "event");
  if (show === "todos") out.set(SHOW_PARAM, "todos");
  for (const [key, value] of params) out.append(key, value);
  const text = out.toString();
  return text ? `?${text}` : "";
};

/**
 * The search a link carries to the Planner tab (Upcoming: what it shows,
 * every author, who, every tag and the todo view) or to Past (every author,
 * who, every tag and the view, so going back to Upcoming keeps them), never
 * anything else.
 */
export const tabSearch = (search: string, tab: "planner" | "past") => {
  const { show, who } = parseUpcomingFilters(search);
  const { authors, tags } = parsePastFilters(search);
  const out = new URLSearchParams();
  if (tab === "planner" && show !== "all") out.set(show === "event" ? KIND_PARAM : SHOW_PARAM, show);
  for (const id of authors) out.append(AUTHOR_PARAM, id);
  if (who !== DEFAULT_WHO) out.set(WHO_PARAM, who);
  for (const id of tags) out.append(TAG_PARAM, id);
  if (todoViewOf(search) === "own") out.set(SUBTASKS_PARAM, "own");
  return out;
};

/** What `showsEntry` reads of an entry's people (`readEntryPeople`'s result). */
type EntryPeopleOn = { holds: (userId: string) => boolean; open: readonly OpenNeed[] };

/**
 * Whether the Assigned to filter shows an entry. Mine: I hold any role on it
 * (a cancelled one too). Unassigned: it has an open role.
 */
export const showsEntry = (who: TodoWho, read: EntryPeopleOn, userId: string) => {
  if (who === "everyone") return true;
  return who === "mine" ? read.holds(userId) : read.open.length > 0;
};

/** The keys of an empty list's sentences by what is on: the author, the tag, the search box's text. */
const emptyVariant = (author: string, tag: string, text: string) =>
  author && tag && text
    ? "authorTagText"
    : author && tag
      ? "authorTag"
      : author && text
        ? "authorText"
        : tag && text
          ? "tagText"
          : author
            ? "author"
            : tag
              ? "tag"
              : text
                ? "text"
                : "plain";

/** What an empty Upcoming list says, naming what is on (the author, the search box's text, the tag, who). */
export const emptyUpcomingText = (
  show: UpcomingShow,
  authorName?: string | null,
  q = "",
  tagName?: string | null,
  who: TodoWho = "everyone",
  words: Words = activeWords(),
) => {
  const author = authorName ?? "";
  const tag = tagName ?? "";
  const text = q.trim();
  return words.of(planner)(`emptyUpcoming.${who}.${show}.${emptyVariant(author, tag, text)}`, {
    author,
    tag,
    text,
  });
};

/** What an empty Past tab says, naming what is on. */
export const emptyPastText = (
  authorName?: string | null,
  q = "",
  tagName?: string | null,
  words: Words = activeWords(),
) => {
  const author = authorName ?? "";
  const tag = tagName ?? "";
  const text = q.trim();
  return words.of(planner)(`emptyPast.${emptyVariant(author, tag, text)}`, { author, tag, text });
};

/** The search box's text from the URL (`?q=`, the timeline's parameter), normalized. */
export const plannerQueryOf = (search: string) =>
  normalizeQuery(new URLSearchParams(search).get(QUERY_PARAM));

/** The Past tab's end, once there's nothing older. */
export const pastEndText = (words: Words = activeWords()) => words.of(planner)("pastEnd");

/** Whether a navigation changed only the search box's text (the live queries follow it; the loader needn't run). */
export const onlyQueryChanged = (current: URL, next: URL) => {
  if (current.pathname !== next.pathname) return false;
  const rest = (url: URL) => {
    const params = new URLSearchParams(url.search);
    params.delete(QUERY_PARAM);
    params.sort();
    return params.toString();
  };
  return rest(current) === rest(next);
};
