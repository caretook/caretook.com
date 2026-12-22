import type { ReactNode } from "react";
import type { LocalTodo } from "~/lib/todos/todos.sync";

import { isOwnTodoClaim, isTodoWriter, isUnassigned } from "@caretook/data/domain";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ClaimControl } from "~/components/members/claim";
import { FillNeed } from "~/components/members/people/FillNeed";
import { Message } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { MyAvatar } from "./MyAvatar";
import { useTodoClaim } from "./useTodoClaim";

/** "Fill it"'s picker and the members' query, loaded on the tap. */
const TodoFillPicker = lazy(() => import("./TodoFillPicker").then((m) => ({ default: m.TodoFillPicker })));

/**
 * Who has a todo, with the control to take it and give it back
 * (`ClaimControl`), for any role: "I'll take it" while it's open and nobody's,
 * the member's chip with an × while it's a claim of their own, else
 * `children`, the caller's own display of the assignee (a row's avatar, `TodoAssignee`; a writer's
 * assignment, another member, a saved person, a typed name, a done todo). Whether the × shows
 * comes from the rows, not from how a write went: a claim of a todo a writer
 * has assigned to them meanwhile is fine, and leaves no claim.
 *
 * With `fill` (the todo's page, and the todos listed on an entry's or a
 * todo's page), a todo writer (`isTodoWriter`; never an easy role) also has
 * "Fill it" beside "I'll take it" (`FillNeed`, as an event's roles have),
 * whose picker (`AssignBox`) assigns the todo to a member or a saved person, with Undo.
 * The picker takes a line of its own. Escape puts focus back on "Fill it".
 *
 * Imported from here, not `components/todos`, which the shell loads.
 */
export function TodoClaim({
  todo,
  nameOf,
  compact = false,
  fill = false,
  className = "",
  children,
}: {
  todo: Pick<
    LocalTodo,
    "id" | "title" | "assigneeId" | "assigneeName" | "contactId" | "contact" | "claimed" | "doneAt"
  >;
  /** Members' names as the screen says them ("you" for the one looking). */
  nameOf: (userId: string) => string;
  /** A list row's size. */
  compact?: boolean;
  /** Writers may assign it to someone here ("Fill it"). */
  fill?: boolean;
  /** Its spacing and alignment where it sits (a row's end right-aligns its wrapped lines). */
  className?: string;
  /** The assignee, where there's nothing to take or give back. */
  children: ReactNode;
}) {
  const group = useGroup();
  const { userId } = group;
  const { region, claim, release, fill: assign, acted, error } = useTodoClaim(todo, userId);
  const open = !todo.doneAt && isUnassigned(todo, () => !!todo.contact);
  const mine = !todo.doneAt && isOwnTodoClaim(todo, userId);
  const fills = fill && open && isTodoWriter(group.role) && !group.easyRole;
  const [picking, setPicking] = useState(false);
  // Taken meanwhile (on another device): open again, it isn't picking.
  if (picking && !fills) setPicking(false);
  // Escape puts focus back on "Fill it" once the picker has gone.
  const refocus = useRef(false);
  useEffect(() => {
    if (picking || !refocus.current) return;
    refocus.current = false;
    region.current?.querySelector<HTMLElement>("[data-fill-need]")?.focus();
  }, [picking, region]);
  return (
    <div
      ref={region}
      tabIndex={acted ? -1 : undefined}
      className={`flex max-w-full min-w-0 flex-wrap items-center gap-1.5 outline-none [&>[data-person-picker]]:basis-full ${className}`}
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
      {fills && (
        <FillNeed need="todo" roleName={todo.title} picking={picking} onOpen={() => setPicking(true)}>
          <Suspense fallback={null}>
            <TodoFillPicker
              title={todo.title}
              onPick={(person, name) => {
                setPicking(false);
                assign(person, name);
              }}
              onClose={(reason) => {
                refocus.current = reason === "escape";
                setPicking(false);
              }}
            />
          </Suspense>
        </FillNeed>
      )}
      {error && <Message tone="error">{error}</Message>}
    </div>
  );
}
