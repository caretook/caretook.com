import type { FilterSection } from "../../../../components/ui/filterModel";
import type { Words } from "@caretook/data/i18n";
import type { TodoWho } from "../../../../lib/todos/todoList";

import { labelWords } from "@caretook/data/i18n";
import { filterName, todoWho } from "@caretook/data/labels/filters";
import { activeWords } from "../../../../lib/i18n/useWords";
import { clearWho, DEFAULT_WHO, setWho, TODO_WHO, WHO_PARAM } from "../../../../lib/todos/todoList";

/**
 * The Filter menu's "Assigned to" section, the same on every list that has
 * it: Everyone (the default, no `?who=`: no count, no chip), Assigned to me
 * or Needs someone (`?who=`, so a reload keeps it). Pure (relative imports),
 * so web:unit tests it.
 */
export const whoSection = (search: string, who: TodoWho, words: Words = activeWords()): FilterSection => ({
  id: WHO_PARAM,
  title: labelWords({ filterName }, "assignee", words),
  current: who,
  defaultId: DEFAULT_WHO,
  options: TODO_WHO.map((id) => ({
    id,
    label: labelWords({ todoWho }, id, words),
    search: id === DEFAULT_WHO ? clearWho(search) : setWho(search, id),
  })),
});
