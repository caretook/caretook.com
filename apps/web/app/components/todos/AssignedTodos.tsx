import type { TodoHolder } from "~/lib/todos/todos.sync";

import { todos as todoText } from "@caretook/data/i18n";
import { Message, Section } from "~/components/ui";
import { firstNameOf } from "~/lib/care-groups/personName";
import { useText } from "~/lib/i18n/useText";
import { OpenTodoList, useOpenTodos } from "./OpenTodoList";
import { useAssignedTodos } from "./useLinkedTodos";

/**
 * "Assigned to Dee": the open todos a saved person or a member has, soonest due first, as
 * a band of their page with the shared rows (`LinkedTodos`' own), and nothing
 * when they have none. What is about them, whoever has it, is `LinkedTodos`.
 */
export function AssignedTodos({ name, ...holder }: TodoHolder & { name: string }) {
  const t = useText(todoText);
  const open = useOpenTodos(useAssignedTodos(holder));
  if (!open.trees.length) return null;
  const title = t("linked.assigned", { name: firstNameOf(name) });
  return (
    <Section title={title} data-assigned-todos="">
      <OpenTodoList open={open} label={title} />
      {open.error && <Message tone="error">{open.error}</Message>}
    </Section>
  );
}
