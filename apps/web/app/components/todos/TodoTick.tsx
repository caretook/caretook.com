import { canCompleteTodo } from "@caretook/data/domain";
import { todos as todoText } from "@caretook/data/i18n";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";

import { TickBox } from "./TickBox";

/**
 * A parent's subtask progress (`subtaskProgress`, `progressByParent`): live subtasks, how many
 * are done, and the members who have its open descendants, every level (null: no member has it).
 */
export type TodoTickProgress = { done: number; total: number; openAssignees: readonly (string | null)[] };

/** Who is ticking: their role in the group and their id (`useGroup`). */
export type TodoTickWho = { role: string | null | undefined; userId: string | null | undefined };

/**
 * Whether a tick waits on its subtasks: an open todo with an open live subtask, at any level,
 * that `who` may not tick (`canCompleteTodo`). Otherwise its tick ticks them all; writers never wait.
 */
export const waitsOnSubtasks = (done: boolean, progress: TodoTickProgress | undefined, who: TodoTickWho) =>
  !done &&
  !!progress &&
  (progress.done < progress.total || progress.openAssignees.length > 0) &&
  !progress.openAssignees.every((assigneeId) =>
    canCompleteTodo({
      role: who.role,
      userId: who.userId,
      todo: { assigneeId, assigneeName: null, contactId: null, contact: null },
    }),
  );

/**
 * A todo's tick box: checked when done. Only rendered for someone who may
 * complete the todo (`canCompleteTodo`), so viewers see it on their own
 * todos only. Its box is the shared `TickBox` (the logo's mark draws in). A big hit area for phones. Given a parent's `progress`,
 * its tick ticks its open subtasks too; an open one with an open subtask
 * this member may not tick is disabled and reads "n of m"
 * (`waitsOnSubtasks`).
 */
export function TodoTick({
  title,
  done,
  busy,
  delayMs,
  onChange,
  progress,
  showCount = true,
  large = false,
}: {
  title: string;
  done: boolean;
  /** A write is out: taps wait (`TickBox`'s `busy`). */
  busy?: boolean;
  /** Ticked with its parent: its place in the run down the tree (`TickBox`'s `delayMs`). */
  delayMs?: number;
  onChange: (done: boolean) => void;
  /** Its subtasks' progress, when it has any. */
  progress?: TodoTickProgress;
  /** Whether a waiting tick shows "n of m" beside it (a list row says it in its own mark). */
  showCount?: boolean;
  /** Easy mode's size: a much bigger box and hit area. */
  large?: boolean;
}) {
  const t = useText(todoText);
  const who = useGroup();
  const waiting = waitsOnSubtasks(done, progress, who);
  return (
    <label
      className={`flex shrink-0 items-center gap-1.5 ${waiting ? "" : "cursor-pointer"} ${large ? "-m-3 p-3" : "-m-2 p-2"}`}
    >
      <TickBox
        large={large}
        checked={done}
        busy={busy}
        delayMs={delayMs}
        disabled={waiting}
        aria-label={
          done
            ? t("tick.reopen", { title })
            : waiting
              ? t("tick.waiting", { title, done: progress?.done ?? 0, count: progress?.total ?? 0 })
              : t("tick.done", { title })
        }
        onChange={(e) => onChange(e.currentTarget.checked)}
        data-todo-tick
      />
      {waiting && showCount && (
        <span
          className="text-muted text-xs whitespace-nowrap tabular-nums"
          aria-hidden="true"
          data-tick-progress
        >
          {t("tick.progress", { done: progress?.done ?? 0, total: progress?.total ?? 0 })}
        </span>
      )}
    </label>
  );
}
