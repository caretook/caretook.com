import type { OpenNeed } from "@caretook/data/domain";
import type { Words } from "@caretook/data/i18n";
import type { FilterSheetSection, FilterState, ListChoiceSpec } from "../../../../components/ui/filterModel";
import type { ListExtraChip } from "../../../../components/ui/SheetFilterBar";
import type { EntryFilters } from "../../../../lib/timeline/timeline.sync";
import type { TodoWho } from "../../../../lib/todos/todoList";
import type { TodoView } from "../../../../lib/todos/todoView";

import { common, labelWords, planner } from "@caretook/data/i18n";
import { filterName } from "@caretook/data/labels/filters";
import { TAG_PARAM } from "@caretook/data/schema";
import { readListChoices } from "../../../../components/ui/filterModel";
import { tagIdsOf } from "../../../../lib/tags/tagFilter";
import { formatOrList } from "../../../../lib/core/format";
import { activeWords } from "../../../../lib/i18n/useWords";
import { choicesCondition, NO_CHOICES } from "../../../../lib/timeline/timelineFilterQuery.sync";
import {
  AUTHOR_PARAM,
  isRowId,
  KIND_PARAM,
  normalizeQuery,
  QUERY_PARAM,
} from "../../../../lib/timeline/timelineFilters";
import { DEFAULT_WHO, WHO_PARAM, whoOf } from "../../../../lib/todos/todoList";
import { SUBTASKS_PARAM, todoViewOf } from "../../../../lib/todos/todoView";
import { todoSheetSections, todoSheetSpecs, todoSheetState } from "../todos/TodoFilters";

// Upcoming's and Past's filters, each read here from the URL: what Upcoming
// shows (`?kind=event`, events only; `?show=todos`, todos only), the authors
// (`?author=`, repeated for several: set from a row's avatar on Upcoming,
// Past's sheet's By), the tags (`?tag=`, repeated: a section on Upcoming, a
// chip carried to Past), who it's assigned to (`?who=`, the Todos tab's)
// and the todo view (`?subtasks=own`): sections on Upcoming, carried to Past
// and back, though Past ignores them. Past has Upcoming's Show too, and its own By.
// Pure, so web:unit tests it.

/** What Upcoming lists: everything (nothing chosen), events only, or todos only. */
export const UPCOMING_SHOWS = ["all", "event", "todos"] as const;
export type UpcomingShow = (typeof UPCOMING_SHOWS)[number];

/**
 * Todos only is not a timeline kind, so it has its own parameter:
 * `?show=todos`. Events are the timeline's `?kind=event`. The two exclude
 * each other (`?show=todos` wins if both are written).
 */
export const SHOW_PARAM = "show";

/**
 * Upcoming's Show section in the URL: one section in two parameters, each
 * holding its one choice. `?show=todos` is read last, so it wins over `?kind=event`.
 */
export const UPCOMING_SHOW_SPECS: readonly ListChoiceSpec[] = [
  { section: SHOW_PARAM, param: KIND_PARAM, pick: "one", values: ["event"] },
  { section: SHOW_PARAM, param: SHOW_PARAM, pick: "one", values: ["todos"] },
];

/** Every distinct row id `param` holds (lower-cased), in the order written; anything else is dropped. */
const idsOf = (params: URLSearchParams, param: string) => [
  ...new Set(params.getAll(param).flatMap((v) => (isRowId(v.trim()) ? [v.trim().toLowerCase()] : []))),
];

/**
 * The Past tab's filters other than Show (past events and done todos): who
 * logged them (`?author=`, user ids) and the tags (`?tag=`, carried from
 * Upcoming), each repeated for several. One value reads as it always has.
 */
export const parsePastFilters = (search: string): { authors: string[]; tags: string[] } => {
  const params = new URLSearchParams(search);
  return { authors: idsOf(params, AUTHOR_PARAM), tags: tagIdsOf(params) };
};

/** Upcoming's filters, as the URL holds them. */
export type UpcomingFilters = {
  show: UpcomingShow;
  /** Every `?author=` (user ids, lower-cased, once each). */
  authors: string[];
  /** Every `?tag=` as written: which the group has is the screen's to check. */
  tags: string[];
  /** The todos in their tree, or on their own (`todoViewOf`). */
  view: TodoView;
  /** `?who=`, the Todos tab's: an unknown one reads as everyone. */
  who: TodoWho;
};

/**
 * Upcoming's filters from `search`. A kind Upcoming doesn't list
 * (`?kind=vital`, `?kind=note`) reads as all; one value of each reads as it always has.
 */
export const parseUpcomingFilters = (search: string): UpcomingFilters => {
  const show = readListChoices(search, UPCOMING_SHOW_SPECS).chosen[SHOW_PARAM]?.[0];
  return {
    show: show === "event" || show === "todos" ? show : "all",
    ...parsePastFilters(search),
    view: todoViewOf(search),
    who: whoOf(search),
  };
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

/**
 * Upcoming's entry filters: any of the authors, and events only when it shows
 * only events. Never the tags: the screen keeps the events with a chosen tag
 * itself (`useUpcomingData`), so a tag doesn't change the window's query.
 */
export const upcomingEntryFilters = ({
  show,
  authors,
}: Pick<UpcomingFilters, "show" | "authors">): EntryFilters => ({
  ...plannerEntryFilters(authors, [], []),
  kind: show === "event" ? "event" : null,
});

type Named = { id: string; name: string };

/** The Show section, Upcoming's and Past's: pick one, Events or Todos; nothing chosen is both. */
export const showSheetSection = (words: Words = activeWords()): FilterSheetSection => ({
  id: SHOW_PARAM,
  title: labelWords({ filterName }, "show", words),
  pick: "one",
  options: (["event", "todos"] as const).map((id) => ({ id, label: words.of(planner)(`show.${id}`) })),
});

/**
 * Upcoming's filter sheet: Show (`showSheetSection`), then the Todos tab's
 * sections (`todoSheetSections`): Assigned to, Tag (when the group has tags), Subtasks.
 */
export const upcomingSheetSections = (
  tags: readonly Named[],
  words: Words = activeWords(),
): FilterSheetSection[] => [showSheetSection(words), ...todoSheetSections(tags, words)];

/** Where each of Upcoming's sections lives in the URL. */
export const upcomingSheetSpecs = (tags: readonly { id: string }[]): ListChoiceSpec[] => [
  ...UPCOMING_SHOW_SPECS,
  ...todoSheetSpecs(tags),
];

/** What Upcoming has chosen: `chosenTags` are the group's tags among `?tag=`. */
export const upcomingSheetState = (
  { show, who, view }: Pick<UpcomingFilters, "show" | "who" | "view">,
  chosenTags: readonly { id: string }[],
): FilterState => ({
  chosen: {
    ...(show === "all" ? {} : { [SHOW_PARAM]: [show] }),
    ...todoSheetState(who, chosenTags, view).chosen,
  },
});

/** `search` with `param` holding exactly `values`, where it stood or else at the end; the rest kept. */
export const withValues = (search: string, param: string, values: readonly string[]) => {
  const out = new URLSearchParams();
  let written = false;
  const put = () => {
    if (!written) for (const value of values) out.append(param, value);
    written = true;
  };
  for (const [key, value] of new URLSearchParams(search)) {
    if (key === param) put();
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
      remove: (search) => withValues(search, TAG_PARAM, []),
      restore: (search) =>
        withValues(
          search,
          TAG_PARAM,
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
 * The search a link carries to the Planner tab or to Past, the same both
 * ways: what it shows (Show is on both), every author, who, every tag and the
 * todo view (Past ignores the last two, but going back to Upcoming keeps
 * them), never anything else.
 */
export const tabSearch = (search: string) => {
  const { show, authors, tags, view, who } = parseUpcomingFilters(search);
  const out = new URLSearchParams();
  if (show !== "all") out.set(show === "event" ? KIND_PARAM : SHOW_PARAM, show);
  for (const id of authors) out.append(AUTHOR_PARAM, id);
  if (who !== DEFAULT_WHO) out.set(WHO_PARAM, who);
  for (const id of tags) out.append(TAG_PARAM, id);
  if (view === "own") out.set(SUBTASKS_PARAM, "own");
  return out;
};

/**
 * Where Upcoming's row links lead (`ShowOnlyContext`): a kind icon to
 * events only, an avatar to that one person (in place of any others); every
 * other filter stays. Where you are, when that already shows.
 */
export const upcomingShowOnly = {
  kind: (search: string, kind: string) =>
    kind !== "event" || parseUpcomingFilters(search).show === "event" ? search : setShow(search, "event"),
  author: (search: string, userId: string) => {
    const id = userId.trim().toLowerCase();
    const { authors } = parseUpcomingFilters(search);
    if (!isRowId(id) || (authors.length === 1 && authors[0] === id)) return search;
    return withValues(search, AUTHOR_PARAM, [id]);
  },
};

/**
 * Where Past's row links lead (`ShowOnlyContext`): as Upcoming's, a kind icon
 * to events only, an avatar to that one person (in place of any others).
 * Every `?tag=` and other filter stays.
 */
export const pastShowOnly = upcomingShowOnly;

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

/** What an empty Past tab says, by what Show is on (All: past events and done todos), naming what else is on. */
export const emptyPastText = (
  authorName?: string | null,
  q = "",
  tagName?: string | null,
  show: UpcomingShow = "all",
  words: Words = activeWords(),
) => {
  const author = authorName ?? "";
  const tag = tagName ?? "";
  const text = q.trim();
  return words.of(planner)(`emptyPast.${show}.${emptyVariant(author, tag, text)}`, { author, tag, text });
};

/** The search box's text from the URL (`?q=`, the timeline's parameter), normalized. */
export const plannerQueryOf = (search: string) =>
  normalizeQuery(new URLSearchParams(search).get(QUERY_PARAM));

/** The Past tab's end, once there's nothing older, by what Show is on. */
export const pastEndText = (show: UpcomingShow = "all", words: Words = activeWords()) =>
  words.of(planner)(`pastEnd.${show}`);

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
