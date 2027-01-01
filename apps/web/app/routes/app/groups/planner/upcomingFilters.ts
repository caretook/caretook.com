import type { OpenNeed } from "@caretook/data/domain";
import type { Words } from "@caretook/data/i18n";
import type { FilterSheetSection, FilterState, ListChoiceSpec } from "../../../../components/ui/filterModel";
import type { EntryFilters } from "../../../../lib/timeline/timeline.sync";
import type { TodoWho } from "../../../../lib/todos/todoList";
import type { TodoView } from "../../../../lib/todos/todoView";

import { labelWords, planner } from "@caretook/data/i18n";
import { filterName } from "@caretook/data/labels/filters";
import { TAG_PARAM } from "@caretook/data/schema";
import { readListChoices } from "../../../../components/ui/filterModel";
import { tagIdsOf } from "../../../../lib/tags/tagFilter";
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

// Upcoming's filters, each read here from the URL: what it shows
// (`?kind=event`, events only; `?show=todos`, todos only), the authors
// (`?author=`, repeated for several: the sheet's By), the tags (`?tag=`,
// repeated), who it's assigned to (`?who=`, the Todos tab's) and the todo
// view (`?subtasks=own`). Pure, so web:unit tests it.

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
  const params = new URLSearchParams(search);
  const show = readListChoices(search, UPCOMING_SHOW_SPECS).chosen[SHOW_PARAM]?.[0];
  return {
    show: show === "event" || show === "todos" ? show : "all",
    authors: idsOf(params, AUTHOR_PARAM),
    tags: tagIdsOf(params),
    view: todoViewOf(search),
    who: whoOf(search),
  };
};

/** The By section's place in the URL: `?author=`, any of `ids` (lower-cased user ids). */
export const bySpec = (ids: readonly string[]): ListChoiceSpec => ({
  section: AUTHOR_PARAM,
  param: AUTHOR_PARAM,
  pick: "any",
  values: ids,
});

/**
 * Upcoming's entry filters: any of the authors (one `narrow` condition, the
 * single `author` and `tag` left null), and events only when it shows only
 * events. Never the tags: the screen keeps the events with a chosen tag
 * itself (`useUpcomingData`), so a tag doesn't change the window's query.
 */
export const upcomingEntryFilters = ({
  show,
  authors,
}: Pick<UpcomingFilters, "show" | "authors">): EntryFilters => ({
  kind: show === "event" ? "event" : null,
  author: null,
  tag: null,
  narrow: choicesCondition({ ...NO_CHOICES, loggedBy: authors }),
});

type Named = { id: string; name: string };

/** The Show section: pick one, Events or Todos; nothing chosen is both. */
const showSheetSection = (words: Words = activeWords()): FilterSheetSection => ({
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
const withValues = (search: string, param: string, values: readonly string[]) => {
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
 * The search a tab's link carries to Upcoming: what it shows, every author,
 * who, every tag and the todo view, never anything else.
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

/** The search box's text from the URL (`?q=`, the timeline's parameter), normalized. */
export const plannerQueryOf = (search: string) =>
  normalizeQuery(new URLSearchParams(search).get(QUERY_PARAM));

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
