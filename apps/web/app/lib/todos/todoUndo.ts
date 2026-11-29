// The label of a tick's Undo. `useTodoTick` records each tick in the
// recent-actions store (`lib/app-shell/recentActions.ts`), where ticks close
// together join one entry; this names it.

import { completedText } from "@caretook/data/domain";
import { clearRecentActions } from "~/lib/app-shell/recentActions";

export type TodoTicked = { todoId: string; title: string };

/** "Done: Call the pharmacy" for one todo, "Done: 3 to-dos" for several. */
export const todoUndoLabel = (ticks: readonly TodoTicked[]) =>
  ticks.length === 1 ? completedText(ticks[0]!.title) : `Done: ${ticks.length} to-dos`;

/** Forget every recorded Undo, ticks' among them (the screens' tests run it between tests). */
export const clearTodoUndo = () => clearRecentActions();
