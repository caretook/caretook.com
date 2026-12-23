import type { AssignPick } from "~/lib/care-groups/assignOptions";
import type { ActionResult } from "~/lib/core/api";
import type { LocalTodo, TodoRow } from "~/lib/todos/todos.sync";
import type { SyncDb } from "~/lib/sync";

import { isUnassigned } from "@caretook/data/domain";
import { entryMembers as entryMembersText, todos as todoText } from "@caretook/data/i18n";
import { useState } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { useClaimMoves } from "~/components/members/claim";
import { toast } from "~/components/ui";
import { focusNearTodo } from "./focusNearTodo";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { claimTodo, releaseTodo } from "~/lib/todos/todoClaims.sync";
import { todoQuery, toTodo, updateTodo } from "~/lib/todos/todos.sync";

/** A move's key: the todo's id for taking it and giving it back, `fill:` and the id for "Fill it" and its Undo. */
const FILL = "fill:";

/**
 * Taking a todo, and giving it back: each acts at once, with a toast whose
 * Undo does the other (another write, which may be refused: `error`). `acted`
 * once either was pressed: from then on the region can hold focus, when the
 * write leaves no control to have it. `fill` (a writer's "Fill it") assigns
 * it to someone, saving a new person when asked, as the edit sheet's Assigned to does, with a toast whose
 * Undo leaves it unassigned again; focus goes to "Fill it" once it's back.
 * That Undo does nothing once the todo is someone else's (another device
 * reassigned it meanwhile), as an event's Fill it Undo leaves a role whose
 * row it made is gone.
 */
export function useTodoClaim(
  todo: Pick<LocalTodo, "id" | "title" | "assigneeId" | "assigneeName" | "contactId" | "contact" | "doneAt">,
  userId: string,
) {
  const t = useText(entryMembersText);
  const tTodo = useText(todoText);
  const [acted, setActed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { id, title } = todo;
  const { id: groupId } = useGroup();
  const isMine = todo.assigneeId === userId;
  const isOpen = !todo.doneAt && isUnassigned(todo, () => !!todo.contact);
  const { region, move } = useClaimMoves({
    // Giving back a done one changes nothing: a done todo shows it already.
    shows: (key, claimed) =>
      key.startsWith(FILL) ? claimed !== isOpen : claimed ? isMine : !isMine || !!todo.doneAt,
    targets: (key) =>
      key.startsWith(FILL) ? ["[data-fill-need]", "[data-claim]"] : ["[data-chip] button", "[data-claim]"],
    onGone: (row) => focusNearTodo(row, id),
  });

  /** A refusal shows by the control. An Undo may outlive it (a filter dropped the row): then in a toast. */
  const report = (refusal: string | null) => {
    setError(refusal);
    if (refusal && !region.current) toast({ message: refusal });
  };
  const reported = async (run: () => Promise<ActionResult>) => {
    try {
      const res = await run();
      report(res.ok ? null : res.error);
      return res;
    } catch (e) {
      console.error("Couldn't save the todo's assignee", e);
      report(tTodo("writeFailed"));
      return { ok: false };
    }
  };
  const guarded = (key: string, claimed: boolean, run: () => Promise<ActionResult>) =>
    move(key, claimed, () => reported(run));
  const write = (db: SyncDb, claimed: boolean) =>
    guarded(id, claimed, () => (claimed ? claimTodo : releaseTodo)(db, id));
  const run = async (claimed: boolean) => {
    const db = getSync();
    setActed(true);
    if (!(await write(db, claimed))) return;
    toast({
      message: t(claimed ? "claim.claimed" : "claim.released", { role: title }),
      undo: () => void write(db, !claimed),
      data: { [claimed ? "data-todo-claimed" : "data-todo-released"]: id },
    });
  };

  type Held = Exclude<AssignPick, { newPerson: string }>;
  /** Assigns it (`person`; null: nobody). */
  const assign = (db: SyncDb, person: Held | null) =>
    guarded(`${FILL}${id}`, person !== null, () =>
      updateTodo(db, id, {
        assigneeId: person && "userId" in person ? person.userId : null,
        contactId: person && "contactId" in person ? person.contactId : null,
        assigneeName: null,
      }),
    );
  /** Whether the todo, as this device has it now, is still assigned to `person`. */
  const holds = async (db: SyncDb, person: Held) => {
    const [row] = await readRows<TodoRow>(db, todoQuery(id));
    const now = row && toTodo(row);
    if (!now) return false;
    return "userId" in person ? now.assigneeId === person.userId : now.contactId === person.contactId;
  };
  /** Saves `name` as a new person and gives them the todo; its Undo takes back both. */
  const fillNew = async (db: SyncDb, name: string) => {
    // Loaded with the picker that offers it, not with every list.
    const { addAndAssign } = await import("~/lib/providers/assignees.sync");
    const { undoTodoPerson } = await import("~/lib/todos/todoPeople.sync");
    const key = `${FILL}${id}`;
    const saved: { person?: { id: string; name: string } } = {};
    const filled = await guarded(key, true, async () => {
      const res = await addAndAssign(db, groupId, name, (newPerson) => updateTodo(db, id, { newPerson }));
      if (res.ok) saved.person = res.person;
      return res;
    });
    const { person } = saved;
    if (!filled || !person) return;
    toast({
      message: t("assign.saved", { name: person.name }),
      undo: () => {
        const undoBoth = () => undoTodoPerson(db, id, person);
        void holds(db, { contactId: person.id, name }).then(async (still) => {
          // Given to someone else since: only the person may go, and the row stays as it is.
          await (still ? guarded(key, false, undoBoth) : reported(undoBoth));
        });
      },
      data: { "data-todo-filled": id },
    });
  };
  const fill = async (person: AssignPick, name: string) => {
    const db = getSync();
    setActed(true);
    if ("newPerson" in person) return fillNew(db, person.newPerson);
    if (!(await assign(db, person))) return;
    toast({
      message: t("sheet.needs.filled", { name, role: title }),
      undo: () => void holds(db, person).then((still) => still && assign(db, null)),
      data: { "data-todo-filled": id },
    });
  };
  return {
    region,
    acted,
    error,
    claim: () => void run(true),
    release: () => void run(false),
    fill: (person: AssignPick, name: string) => void fill(person, name),
  };
}
