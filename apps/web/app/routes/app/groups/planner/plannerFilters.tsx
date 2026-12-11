import type { FilterMenuProps, SearchFilterBarProps } from "~/components/ui";
import type { UpcomingShow } from "./upcomingFilters";
import type { TagsTabKind } from "./tags/tagsTabFilters";
import type { TodoView } from "~/lib/todos/todoView";
import type { TodoWho } from "~/lib/todos/todoList";
import type { Words } from "@caretook/data/i18n";

import { common, labelWords, planner } from "@caretook/data/i18n";
import { filterName } from "@caretook/data/labels/filters";
import { MemberAvatar } from "~/components/members";
import { activeWords } from "~/lib/i18n/useWords";
import { NO_FILTERS } from "~/components/ui/filterModel";
import { AUTHOR_PARAM, clearAuthor, setQuery } from "~/lib/timeline/timelineFilters";
import { setTagFilter } from "~/lib/tags/tagFilter";
import { clearWho } from "~/lib/todos/todoList";
import { setTodoView } from "~/lib/todos/todoView";
import { pastBySpec, pastTagChip, setShow, upcomingFilterSections } from "./upcomingFilters";
import { setTagsTabQuery, TAGS_KIND_SPEC, tagsKindSheetSection, tagsKindState } from "./tags/tagsTabFilters";

// The Planner tabs' search and filter bars (the header puts each under the
// tabs; it acts on the open tab only): the search box (`?q=`, which the tab
// links never carry), and each tab's own Filter menu. Upcoming: Show, Assigned to
// (`?who=`), Tag (when the group has tags) and Subtasks (`?subtasks=own`), and the author as an extra chip (set from
// a card's initials). Past: the filter sheet's By (the authors), and the tags
// carried from Upcoming as a chip. Tags: the filter sheet's Show (the kind of record). Todos: its own (`todos/TodoFilters`).

type Named = { id: string; name: string };

export type PlannerAuthor = { userId: string; name: string; image: string | null };

/** What every Planner tab's bar takes from its route: the box's text and its URL. */
type BarText = { value: string; urlQuery: string; onChange: (value: string) => void };

const barOf = (
  text: BarText,
  filters: (search: string) => FilterMenuProps,
  words: Words,
  withQuery: SearchFilterBarProps["withQuery"] = setQuery,
): SearchFilterBarProps => ({
  searchLabel: words.of(planner)("filters.search"),
  ...text,
  withQuery,
  filters,
});

/** Upcoming's bar: its sections, and the author's chip ("By <name>", not counted). Clear filters drops the view and who too. */
export const upcomingFilterBar = (
  text: BarText,
  show: UpcomingShow,
  author: PlannerAuthor | null,
  tags: readonly Named[] = [],
  view: TodoView = "tree",
  who: TodoWho = "everyone",
  words: Words = activeWords(),
): SearchFilterBarProps =>
  barOf(
    text,
    (search) => ({
      label: words.of(planner)("filters.upcoming"),
      clear: setTodoView(setTagFilter(clearWho(setShow(search, "all")), null), "tree"),
      sections: upcomingFilterSections(search, show, tags, view, who, words),
      chips: author
        ? [
            {
              id: "author",
              label: words.of(planner)("filters.by", { name: author.name }),
              name: words.of(common)("kit.clearFilter", {
                label: words.of(planner)("filters.by", { name: author.name }),
              }),
              search: clearAuthor(search),
              leading: (
                <MemberAvatar
                  userId={author.userId}
                  name={author.name}
                  image={author.image}
                  size="xs"
                  className="-ml-1.5"
                />
              ),
            },
          ]
        : [],
    }),
    words,
  );

/**
 * Past's bar: the filter sheet with one any-of section of people, By (the
 * members, `?author=`, and an author who has left while chosen), its result
 * line `count` (every past event matching). The tags carried from Upcoming
 * are one extra chip. Its box keeps every `?author=` and `?tag=`.
 */
export const pastFilterBar = (
  text: BarText,
  members: readonly PlannerAuthor[],
  authors: readonly PlannerAuthor[],
  tags: readonly Named[],
  count: number,
  words: Words = activeWords(),
): SearchFilterBarProps => {
  const t = words.of(planner);
  const choices = [...members, ...authors.filter((a) => !members.some((m) => m.userId === a.userId))];
  const option = (m: PlannerAuthor) => ({
    id: m.userId.toLowerCase(),
    label: m.name,
    person: { id: m.userId, name: m.name, image: m.image },
  });
  const ids = choices.map((m) => m.userId.toLowerCase());
  return {
    searchLabel: t("filters.search"),
    ...text,
    withQuery: setTagsTabQuery,
    sheet: {
      title: t("filters.past"),
      sections: [
        {
          id: AUTHOR_PARAM,
          title: labelWords({ filterName }, "author", words),
          pick: "any",
          people: true,
          options: choices.map(option),
        },
      ],
      specs: [pastBySpec(ids)],
      state: authors.length
        ? { chosen: { [AUTHOR_PARAM]: authors.map((a) => a.userId.toLowerCase()) } }
        : NO_FILTERS,
      count,
      extra: pastTagChip(tags, words),
    },
  };
};

/**
 * The Tags tab's bar: the filter sheet with one pick-one section, Show
 * (`?kind=`; nothing chosen is All), its result line `count` (the rows
 * listed). Its box keeps `?kind=` (the timeline's setter reads `?kind=` as
 * an entry kind and drops a record kind).
 */
export const tagsFilterBar = (
  text: BarText,
  kind: TagsTabKind,
  count: number,
  words: Words = activeWords(),
): SearchFilterBarProps => ({
  searchLabel: words.of(planner)("filters.search"),
  ...text,
  withQuery: setTagsTabQuery,
  sheet: {
    title: words.of(planner)("filters.tags"),
    sections: [tagsKindSheetSection(words)],
    specs: [TAGS_KIND_SPEC],
    state: tagsKindState(kind),
    count,
  },
});
