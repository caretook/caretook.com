import type { SearchFilterBarProps } from "~/components/ui";
import type { AvailableChoices } from "~/components/ui/filterModel";
import type { ListFilterSheet } from "~/components/ui/SheetFilterBar";
import type { UpcomingFilters, UpcomingShow } from "./upcomingFilters";
import type { TagsTabKind } from "./tags/tagsTabFilters";
import type { StackPerson } from "~/components/ui";
import type { Words } from "@caretook/data/i18n";

import { labelWords, planner } from "@caretook/data/i18n";
import { filterName } from "@caretook/data/labels/filters";
import { TAG_PARAM } from "@caretook/data/schema";
import { tagOptionMark } from "~/components/tags";
import { activeWords } from "~/lib/i18n/useWords";
import { AUTHOR_PARAM, setQuery } from "~/lib/timeline/timelineFilters";
import {
  pastBySpec,
  pastTagChip,
  SHOW_PARAM,
  showSheetSection,
  UPCOMING_SHOW_SPECS,
  upcomingSheetSections,
  upcomingSheetSpecs,
  upcomingSheetState,
} from "./upcomingFilters";
import { setTagsTabQuery, TAGS_KIND_SPEC, tagsKindSheetSection, tagsKindState } from "./tags/tagsTabFilters";

// The Planner tabs' search and filter bars (the header puts each under the
// tabs; it acts on the open tab only): the search box (`?q=`, which the tab
// links never carry), and each tab's own filter sheet. Upcoming: Show,
// Assigned to (`?who=`), Tag (when the group has tags) and Subtasks
// (`?subtasks=own`) and By (any of the authors). Past: Show and By, and the tags carried from
// Upcoming as one chip. Tags: Show (the kind of record). Todos: its own (`todos/TodoFilters`).

type Named = { id: string; name: string; color?: string | null };

export type PlannerAuthor = {
  userId: string;
  name: string;
  image: string | null;
  /** Their look in the group, for the By chip's avatar. */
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
 * The By section, Upcoming's and Past's (`?author=`, any of): the members,
 * and an author who has left while chosen. With its URL spec and what's chosen.
 */
const bySection = (members: readonly PlannerAuthor[], authors: readonly PlannerAuthor[], words: Words) => {
  const choices = [...members, ...authors.filter((a) => !members.some((m) => m.userId === a.userId))];
  const idOf = (m: PlannerAuthor) => m.userId.toLowerCase();
  return {
    section: {
      id: AUTHOR_PARAM,
      title: labelWords({ filterName }, "author", words),
      pick: "any" as const,
      people: true,
      options: choices.map((m) => ({
        id: idOf(m),
        label: m.name,
        person: { id: m.userId, name: m.name, image: m.image, look: m.look },
      })),
    },
    spec: pastBySpec(choices.map(idOf)),
    chosen: Object.fromEntries(authors.length ? [[AUTHOR_PARAM, authors.map(idOf)]] : []),
  };
};

/**
 * Upcoming's bar: the filter sheet (Show, Assigned to, Tag, Subtasks, By)
 * with its result line `count` (the events and todos listed). `chosenTags`
 * are the group's tags among `?tag=`; `available` (called while the sheet is
 * open) names the tags that would show something. By is Past's section
 * (`bySection`): the cards show no author, so the sheet is the way in.
 */
export const upcomingFilterBar = (
  text: BarText,
  filters: Pick<UpcomingFilters, "show" | "who" | "view">,
  members: readonly PlannerAuthor[],
  authors: readonly PlannerAuthor[],
  tags: readonly Named[],
  chosenTags: readonly Named[],
  count: number,
  available?: () => AvailableChoices,
  words: Words = activeWords(),
): SearchFilterBarProps => {
  const by = bySection(members, authors, words);
  const state = upcomingSheetState(filters, chosenTags);
  return barOf(
    "upcoming",
    text,
    setQuery,
    {
      title: words.of(planner)("filters.upcoming"),
      available,
      sections: [...upcomingSheetSections(tags, words), by.section],
      specs: [...upcomingSheetSpecs(tags), by.spec],
      state: { chosen: { ...state.chosen, ...by.chosen } },
      count,
      noun: "items",
      optionIcon: tagOptionMark(TAG_PARAM, tags),
    },
    words,
  );
};

/**
 * Past's bar: the filter sheet with Upcoming's Show (`show`: pick one, Events
 * or Todos) and one any-of section of people, By
 * (`?author=`: the members, and an author who has left while chosen), its
 * result line `count` (every past event and done todo matching). `available` (called while
 * the sheet is open) names the people with an event to show. The tags carried from
 * Upcoming are one extra chip. Its box (`setQuery`) keeps every `?author=`, `?tag=` and the Show.
 */
export const pastFilterBar = (
  text: BarText,
  show: UpcomingShow,
  members: readonly PlannerAuthor[],
  authors: readonly PlannerAuthor[],
  tags: readonly Named[],
  count: number,
  available?: () => AvailableChoices,
  words: Words = activeWords(),
): SearchFilterBarProps => {
  const by = bySection(members, authors, words);
  return barOf(
    "past",
    text,
    setQuery,
    {
      title: words.of(planner)("filters.past"),
      available,
      sections: [showSheetSection(words), by.section],
      specs: [...UPCOMING_SHOW_SPECS, by.spec],
      state: { chosen: { ...(show === "all" ? {} : { [SHOW_PARAM]: [show] }), ...by.chosen } },
      count,
      // An author hides the todos (as Events does): then it counts events.
      noun: show === "event" || authors.length ? "events" : "items",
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
