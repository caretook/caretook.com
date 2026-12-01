import type { LocalTodo } from "~/lib/todos/todos.sync";
import type { SyncDb } from "~/lib/sync";

import { entryMembers as entryMembersText, todos as todoText } from "@caretook/data/i18n";
import { useState } from "react";
import { useClaimMoves } from "~/components/members/claim";
import { toast } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { claimTodo, releaseTodo } from "~/lib/todos/todoClaims.sync";

/**
 * Taking a todo, and giving it back: each acts at once, with a toast whose
 * Undo does the other (another write, which may be refused: `error`). `acted`
 * once either was pressed: from then on the region can hold focus, when the
 * write leaves no control to have it.
 */
export function useTodoClaim(
  todo: Pick<LocalTodo, "id" | "title" | "assigneeId" | "doneAt">,
  userId: string,
) {
  const t = useText(entryMembersText);
  const tTodo = useText(todoText);
  const [acted, setActed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { id, title } = todo;
  const isMine = todo.assigneeId === userId;
  const { region, move } = useClaimMoves({
    // Giving back a done one changes nothing: a done todo shows it already.
    shows: (_id, claimed) => (claimed ? isMine : !isMine || !!todo.doneAt),
    targets: () => ["[data-chip] button", "[data-claim]"],
  });

  const write = (db: SyncDb, claimed: boolean) =>
    move(id, claimed, async () => {
      try {
        const res = await (claimed ? claimTodo : releaseTodo)(db, id);
        setError(res.ok ? null : res.error);
        return res;
      } catch (e) {
        console.error("Couldn't save the todo's claim", e);
        setError(tTodo("writeFailed"));
        return { ok: false };
      }
    });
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
  return { region, acted, error, claim: () => void run(true), release: () => void run(false) };
}
