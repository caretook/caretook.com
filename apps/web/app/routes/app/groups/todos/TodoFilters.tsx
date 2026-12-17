import type { ListChoiceSpec, SearchFilterBarProps } from "~/components/ui";
import type { ListFilterSheet } from "~/components/ui/SheetFilterBar";
import type {
  AvailableChoices,
  FilterSheetSection,
  FilterState,
} from "../../../../components/ui/filterModel";
import type { TodoWho } from "~/lib/todos/todoList";
import type { TodoStatus, TodoView } from "~/lib/todos/todoView";
import type { Words } from "@caretook/data/i18n";

import { labelWords, todoPages } from "@caretook/data/i18n";
import { filterName, todoView, todoWho } from "@caretook/data/labels/filters";
import { TAG_PARAM } from "@caretook/data/schema";
import { activeWords } from "../../../../lib/i18n/useWords";
import { DEFAULT_WHO, setTodoQuery, TODO_WHO, WHO_PARAM } from "../../../../lib/todos/todoList";
import { STATUS_PARAM, SUBTASKS_PARAM } from "../../../../lib/todos/todoView";

/**
 * The Todos tab's search and filter bar (the Planner's header puts it under
 * the tabs): the search box, and the filter sheet: "Status" (Done:
 * `?status=done`, the done todos only; the tab's own, not Upcoming's);
 * "Assigned to" (pick one: `?who=`); then, when the group has tags, "Tag"
 * (any of: repeated `?tag=`); then "Subtasks" (On their own:
 * `?subtasks=own`). Nothing chosen is everyone's open todos in their trees,
 * Done below. Pure (relative imports), so web:unit tests it.
 */
export const todoFilterBar = ({
  status = "open",
  who,
  view,
  tags,
  chosenTags,
  count,
  available,
  optionIcon,
  value,
  urlQuery,
  onChange,
  words = activeWords(),
}: {
  status?: TodoStatus;
  who: TodoWho;
  view: TodoView;
  /** The group's tags. */
  tags: readonly { id: string; name: string }[];
  /** The tags the list is narrowed to (`tagsFilterOf`). */
  chosenTags: readonly { id: string }[];
  /** How many todos the list shows: the result line. */
  count: number;
  /** The choices that would show something; the open sheet calls it. */
  available?: () => AvailableChoices;
  /** The sheet's chip marks: the Tag section's swatches (`tagOptionMark`, which the route passes). */
  optionIcon?: ListFilterSheet["optionIcon"];
  value: string;
  urlQuery: string;
  onChange: (value: string) => void;
  words?: Words;
}): SearchFilterBarProps => ({
  searchLabel: words.of(todoPages)("filters.search"),
  placeholder: words.of(todoPages)("filters.placeholder"),
  value,
  urlQuery,
  onChange,
  withQuery: setTodoQuery,
  sheet: {
    title: words.of(todoPages)("filters.label"),
    sections: [todoStatusSection(words), ...todoSheetSections(tags, words)],
    specs: [TODO_STATUS_SPEC, ...todoSheetSpecs(tags)],
    state: {
      chosen: {
        ...(status === "done" ? { [STATUS_PARAM]: ["done"] } : {}),
        ...todoSheetState(who, chosenTags, view).chosen,
      },
    },
    count,
    noun: "todos",
    available,
    optionIcon,
  },
});

/** The Todos tab's Status section: Done (the done todos only); nothing chosen is the open ones, then Done. */
export const todoStatusSection = (words: Words = activeWords()): FilterSheetSection => ({
  id: STATUS_PARAM,
  title: labelWords({ filterName }, "status", words),
  pick: "one",
  options: [{ id: "done", label: words.of(todoPages)("list.done") }],
});

/** Where the Status section lives in the URL: `?status=done`. */
export const TODO_STATUS_SPEC: ListChoiceSpec = {
  section: STATUS_PARAM,
  param: STATUS_PARAM,
  pick: "one",
  values: ["done"],
};

/** The sheet's sections (Upcoming's too): Assigned to, Tag (when the group has tags), Subtasks. */
export const todoSheetSections = (
  tags: readonly { id: string; name: string }[],
  words: Words = activeWords(),
): FilterSheetSection[] => [
  {
    id: WHO_PARAM,
    title: labelWords({ filterName }, "assignee", words),
    pick: "one",
    options: TODO_WHO.filter((id) => id !== DEFAULT_WHO).map((id) => ({
      id,
      label: labelWords({ todoWho }, id, words),
    })),
  },
  ...(tags.length
    ? [
        {
          id: TAG_PARAM,
          title: labelWords({ filterName }, "tag", words),
          pick: "any" as const,
          options: tags.map((t) => ({ id: t.id, label: t.name })),
        },
      ]
    : []),
  {
    id: SUBTASKS_PARAM,
    title: labelWords({ filterName }, "subtasks", words),
    pick: "one",
    options: [{ id: "own", label: labelWords({ todoView }, "own", words) }],
  },
];

/** Where each section lives in the URL: `?who=`, repeated `?tag=`, `?subtasks=`. */
export const todoSheetSpecs = (tags: readonly { id: string }[]): ListChoiceSpec[] => [
  {
    section: WHO_PARAM,
    param: WHO_PARAM,
    pick: "one",
    values: TODO_WHO.filter((id) => id !== DEFAULT_WHO),
  },
  { section: TAG_PARAM, param: TAG_PARAM, pick: "any", values: tags.map((t) => t.id) },
  { section: SUBTASKS_PARAM, param: SUBTASKS_PARAM, pick: "one", values: ["own"] },
];

/** What the list has chosen: everyone and the trees are nothing chosen. */
export const todoSheetState = (
  who: TodoWho,
  chosenTags: readonly { id: string }[],
  view: TodoView,
): FilterState => ({
  chosen: {
    ...(who === DEFAULT_WHO ? {} : { [WHO_PARAM]: [who] }),
    ...(chosenTags.length ? { [TAG_PARAM]: chosenTags.map((t) => t.id) } : {}),
    ...(view === "own" ? { [SUBTASKS_PARAM]: ["own"] } : {}),
  },
});
