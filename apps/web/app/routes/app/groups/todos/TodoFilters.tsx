import type { FilterMenuProps, SearchFilterBarProps } from "~/components/ui";
import type { TodoWho } from "~/lib/todos/todoList";
import type { TodoView } from "~/lib/todos/todoView";
import type { Words } from "@caretook/data/i18n";

import { todoPages } from "@caretook/data/i18n";
import { activeWords } from "../../../../lib/i18n/useWords";
import { setTagFilter, tagFilterSection } from "../../../../lib/tags/tagFilter";
import { clearWho, setTodoQuery } from "../../../../lib/todos/todoList";
import { setTodoView, todoViewOf, todoViewSection } from "../../../../lib/todos/todoView";
import { whoSection } from "./whoSection";

/**
 * The Todos tab's search and filter bar (the Planner's header puts it under
 * the tabs): the search box, and the Filter menu: "Assigned to"
 * (`whoSection`); then, when the group has tags, "Tag"
 * (Any, or one tag: `?tag=`); then "Subtasks" (In their tree,
 * or On their own: `?subtasks=own`). Pure (relative imports),
 * so web:unit tests it.
 */
export const todoFilterBar = ({
  who,
  view,
  tags,
  value,
  urlQuery,
  onChange,
  words = activeWords(),
}: {
  who: TodoWho;
  view: TodoView;
  tags: readonly { id: string; name: string }[];
  value: string;
  urlQuery: string;
  onChange: (value: string) => void;
  words?: Words;
}): SearchFilterBarProps => ({
  searchLabel: words.of(todoPages)("filters.search"),
  value,
  urlQuery,
  onChange,
  withQuery: setTodoQuery,
  filters: (search) => todoFilterMenu(search, who, tags, view, words),
});

/** The Filter menu's data for the list: its sections and where Clear filters goes. */
export const todoFilterMenu = (
  search: string,
  who: TodoWho,
  tags: readonly { id: string; name: string }[],
  view: TodoView = todoViewOf(search),
  words: Words = activeWords(),
): FilterMenuProps => {
  const tag = tagFilterSection(search, tags, words);
  return {
    label: words.of(todoPages)("filters.label"),
    clear: setTodoView(setTagFilter(clearWho(search), null), "tree"),
    sections: [whoSection(search, who, words), ...(tag ? [tag] : []), todoViewSection(search, view, words)],
  };
};
