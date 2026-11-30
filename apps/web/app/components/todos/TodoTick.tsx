import { todos as todoText } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";

/** A parent's subtask progress (`subtaskProgress`, `progressByParent`): live subtasks, and how many are done. */
export type TodoTickProgress = { done: number; total: number };

/** Whether a tick waits on its subtasks: an open todo with an open live subtask can't be ticked by hand. */
export const waitsOnSubtasks = (done: boolean, progress: TodoTickProgress | undefined) =>
  !done && !!progress && progress.done < progress.total;

/**
 * A todo's tick box: checked when done. Only rendered for someone who may
 * complete the todo (`canCompleteTodo`), so viewers see it on their own
 * todos only. A big hit area for phones. Given a parent's `progress`,
 * an open one with open subtasks is disabled and reads
 * "n of m"; once they're all done it's ticked by hand (the last one's toast
 * offers it).
 */
export function TodoTick({
  title,
  done,
  disabled,
  onChange,
  progress,
  showCount = true,
  large = false,
}: {
  title: string;
  done: boolean;
  disabled?: boolean;
  onChange: (done: boolean) => void;
  /** Its subtasks' progress, when it has any. */
  progress?: TodoTickProgress;
  /** Whether a waiting tick shows "n of m" beside it (a list row says it in its own mark). */
  showCount?: boolean;
  /** Easy mode's size: a much bigger box and hit area. */
  large?: boolean;
}) {
  const t = useText(todoText);
  const waiting = waitsOnSubtasks(done, progress);
  return (
    <label
      className={`flex shrink-0 items-center gap-1.5 ${waiting ? "" : "cursor-pointer"} ${large ? "-m-3 p-3" : "-m-2 p-2"}`}
    >
      <input
        type="checkbox"
        className={`checkbox checkbox-primary ${large ? "checkbox-xl" : ""}`}
        checked={done}
        disabled={disabled || waiting}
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
