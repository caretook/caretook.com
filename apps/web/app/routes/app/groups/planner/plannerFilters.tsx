import type { SearchFilterBarProps } from "~/components/ui";
import type { AvailableChoices } from "~/components/ui/filterModel";
import type { ListExtraChip, ListFilterSheet } from "~/components/ui/SheetFilterBar";
import type { StackPerson } from "~/components/ui";
import type { UpcomingFilters } from "./upcomingFilters";
import type { TagsTabKind } from "./tags/tagsTabFilters";
import type { Words } from "@caretook/data/i18n";

import { common, labelWords, planner } from "@caretook/data/i18n";
import { filterName } from "@caretook/data/labels/filters";
import { TAG_PARAM } from "@caretook/data/schema";
import { tagOptionMark } from "~/components/tags";
import { AvatarStack } from "~/components/ui";
import { formatList } from "~/lib/core/format";
import { activeWords } from "~/lib/i18n/useWords";
import { NO_FILTERS } from "~/components/ui/filterModel";
import { AUTHOR_PARAM, setQuery } from "~/lib/timeline/timelineFilters";
import {
  pastBySpec,
  pastTagChip,
  upcomingSheetSections,
  upcomingSheetSpecs,
  upcomingSheetState,
  withValues,
} from "./upcomingFilters";
import { setTagsTabQuery, TAGS_KIND_SPEC, tagsKindSheetSection, tagsKindState } from "./tags/tagsTabFilters";

// The Planner tabs' search and filter bars (the header puts each under the
// tabs; it acts on the open tab only): the search box (`?q=`, which the tab
// links never carry), and each tab's own filter sheet. Upcoming: Show,
// Assigned to (`?who=`), Tag (when the group has tags) and Subtasks
// (`?subtasks=own`), and the authors as an extra chip (set from a card's
// avatar). Past: By (any of the authors), and the tags carried from
// Upcoming as one chip. Tags: Show (the kind of record). Todos: its own (`todos/TodoFilters`).

type Named = { id: string; name: string; color?: string | null };

export type PlannerAuthor = {
  userId: string;
  name: string;
  image: string | null;
  /** Their look in the group, where the avatar shows it. */
  look?: StackPerson["look"];
};

/** What every Planner tab's bar takes from its route: the box's text and its URL. */
type BarText = { value: string; urlQuery: string; onChange: (value: string) => void };

/** A Planner tab's bar: the search box (its label, the tab's placeholder, the route's text, `withQuery`) and the tab's sheet. */
const barOf = (
  tab: "upcoming" | "past" | "tags",
  text: BarText,
  withQuery: SearchFilterBarProps["withQuery"],
  sheet: ListFilterSheet,
  words: Words,
): SearchFilterBarProps => ({
  searchLabel: words.of(planner)("filters.search"),
  placeholder: words.of(planner)(`filters.placeholder.${tab}`),
  ...text,
  withQuery,
  sheet,
});

/**
 * The authors set from a row's avatar, as one person chip ("By: <names>",
 * their `AvatarStack`), not a section: its x drops every `?author=`, Undo puts them back.
 */
const authorsChip = (authors: readonly PlannerAuthor[], words: Words): ListExtraChip[] => {
  if (authors.length === 0) return [];
  const label = words.of(common)("kit.activeFilters.people", {
    section: labelWords({ filterName }, "author", words),
    names: formatList(
      authors.map((a) => a.name),
      words.language,
    ),
  });
  const people = authors.map((a) => ({ id: a.userId, name: a.name, image: a.image, look: a.look }));
  return [
    {
      id: AUTHOR_PARAM,
      label,
      leading: <AvatarStack label={label} people={people} size="xs" />,
      remove: (search) => withValues(search, AUTHOR_PARAM, []),
      restore: (search) =>
        withValues(
          search,
          AUTHOR_PARAM,
          authors.map((a) => a.userId.toLowerCase()),
        ),
    },
  ];
};

/**
 * Upcoming's bar: the filter sheet (Show, Assigned to, Tag, Subtasks) with
 * its result line `count` (the events and todos listed), and the authors'
 * chip (not counted). `chosenTags` are the group's tags among `?tag=`;
 * `available` (called while the sheet is open) names the tags that would show something.
 */
export const upcomingFilterBar = (
  text: BarText,
  filters: Pick<UpcomingFilters, "show" | "who" | "view">,
  authors: readonly PlannerAuthor[],
  tags: readonly Named[],
  chosenTags: readonly Named[],
  count: number,
  available?: () => AvailableChoices,
  words: Words = activeWords(),
): SearchFilterBarProps =>
  barOf(
    "upcoming",
    text,
    setQuery,
    {
      title: words.of(planner)("filters.upcoming"),
      available,
      sections: upcomingSheetSections(tags, words),
      specs: upcomingSheetSpecs(tags),
      state: upcomingSheetState(filters, chosenTags),
      count,
      noun: "items",
      extra: authorsChip(authors, words),
      optionIcon: tagOptionMark(TAG_PARAM, tags),
    },
    words,
  );

/**
 * Past's bar: the filter sheet with one any-of section of people, By
 * (`?author=`: the members, and an author who has left while chosen), its
 * result line `count` (every past event matching). `available` (called while
 * the sheet is open) names the people with an event to show. The tags carried from
 * Upcoming are one extra chip. Its box (`setQuery`) keeps every `?author=` and `?tag=`.
 */
export const pastFilterBar = (
  text: BarText,
  members: readonly PlannerAuthor[],
  authors: readonly PlannerAuthor[],
  tags: readonly Named[],
  count: number,
  available?: () => AvailableChoices,
  words: Words = activeWords(),
): SearchFilterBarProps => {
  const choices = [...members, ...authors.filter((a) => !members.some((m) => m.userId === a.userId))];
  const idOf = (m: PlannerAuthor) => m.userId.toLowerCase();
  return barOf(
    "past",
    text,
    setQuery,
    {
      title: words.of(planner)("filters.past"),
      available,
      sections: [
        {
          id: AUTHOR_PARAM,
          title: labelWords({ filterName }, "author", words),
          pick: "any",
          people: true,
          options: choices.map((m) => ({
            id: idOf(m),
            label: m.name,
            person: { id: m.userId, name: m.name, image: m.image },
          })),
        },
      ],
      specs: [pastBySpec(choices.map(idOf))],
      state: authors.length ? { chosen: { [AUTHOR_PARAM]: authors.map(idOf) } } : NO_FILTERS,
      count,
      noun: "events",
      extra: pastTagChip(tags, words),
    },
    words,
  );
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
): SearchFilterBarProps =>
  barOf(
    "tags",
    text,
    setTagsTabQuery,
    {
      title: words.of(planner)("filters.tags"),
      sections: [tagsKindSheetSection(words)],
      specs: [TAGS_KIND_SPEC],
      state: tagsKindState(kind),
      count,
      noun: "items",
    },
    words,
  );
