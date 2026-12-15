import type { ReactNode } from "react";
import type { LocalTodo } from "~/lib/todos/todos.sync";

import { assigneeOf, isOwnTodoClaim } from "@caretook/data/domain";
import { ClaimControl } from "~/components/members/claim";
import { Message } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { MyAvatar } from "./MyAvatar";
import { useTodoClaim } from "./useTodoClaim";

/**
 * Who has a todo, with the control to take it and give it back
 * (`ClaimControl`), for any role: "I'll take it" while it's open and nobody's,
 * the member's chip with an × while it's a claim of their own, else
 * `children`, the caller's own display of the assignee (a row's avatar, `TodoAssignee`; a writer's
 * assignment, another member, a typed name, a done todo). Whether the × shows
 * comes from the rows, not from how a write went: a claim of a todo a writer
 * has assigned to them meanwhile is fine, and leaves no claim.
 *
 * Imported from here, not `components/todos`, which the shell loads.
 */
export function TodoClaim({
  todo,
  nameOf,
  compact = false,
  className = "",
  children,
}: {
  todo: Pick<LocalTodo, "id" | "title" | "assigneeId" | "assigneeName" | "claimed" | "doneAt">;
  /** Members' names as the screen says them ("you" for the one looking). */
  nameOf: (userId: string) => string;
  /** A list row's size. */
  compact?: boolean;
  /** Its spacing and alignment where it sits (a row's end right-aligns its wrapped lines). */
  className?: string;
  /** The assignee, where there's nothing to take or give back. */
  children: ReactNode;
}) {
  const { userId } = useGroup();
  const { region, claim, release, acted, error } = useTodoClaim(todo, userId);
  const open = !todo.doneAt && assigneeOf(todo).type === "none";
  const mine = !todo.doneAt && isOwnTodoClaim(todo, userId);
  return (
    <div
      ref={region}
      tabIndex={acted ? -1 : undefined}
      className={`flex max-w-full min-w-0 flex-wrap items-center gap-1.5 outline-none ${className}`}
      data-todo-claim=""
    >
      {open || mine ? (
        <ClaimControl
          label={todo.title}
          open={open}
          mine={mine ? { id: userId, label: nameOf(userId), to: null, leading: <MyAvatar /> } : null}
          compact={compact}
          onClaim={claim}
          onRelease={release}
        />
      ) : (
        children
      )}
      {error && <Message tone="error">{error}</Message>}
    </div>
  );
}
