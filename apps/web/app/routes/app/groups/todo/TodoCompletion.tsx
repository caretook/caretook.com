import type { TodoTickProgress, TodoTickWho } from "~/components/todos";

import { Check, RotateCcw } from "lucide-react";
import { todoPages, todos } from "@caretook/data/i18n";
import { useId } from "react";
import { waitsOnSubtasks } from "~/components/todos";
import { Button, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * The complete or reopen button, for whoever may complete the todo
 * (`canCompleteTodo`: writers, or a viewer it's assigned to), with the
 * write's error (its Undo is the shared toast's). Mark done ticks its open
 * subtasks too; with one `who` may not tick, it's disabled and reads "n of m"
 * until they're all done (`waitsOnSubtasks`). A row of the Details list
 * (`TodoDetails`'s `status`), not a section of its own (B-2471).
 */
export function TodoCompletion({
  title,
  done,
  busy,
  error,
  progress,
  who,
  onComplete,
  onReopen,
}: {
  title: string;
  done: boolean;
  busy: boolean;
  error: string | null;
  /** Its subtasks' progress, when it has any. */
  progress?: TodoTickProgress;
  /** Who is ticking (`useGroup`). */
  who: TodoTickWho;
  onComplete: () => void;
  onReopen: () => void;
}) {
  const t = useText(todoPages);
  const tt = useText(todos);
  const waiting = waitsOnSubtasks(done, progress, who);
  const waitsId = useId();
  return (
    <>
      <dt className="text-muted self-center">{t("page.status.title")}</dt>
      <dd className="space-y-1" id="completion" data-todo-status="">
        {done ? (
          <Button
            size="sm"
            icon={RotateCcw}
            disabled={busy}
            aria-label={tt("tick.reopen", { title })}
            onClick={onReopen}
            data-todo-reopen=""
          >
            {tt("menu.reopen")}
          </Button>
        ) : (
          <Button
            variant="primary"
            size="sm"
            icon={Check}
            disabled={busy || waiting}
            aria-label={tt("tick.done", { title })}
            aria-describedby={waiting ? waitsId : undefined}
            onClick={onComplete}
            data-todo-complete=""
          >
            {tt("tick.markDone")}
          </Button>
        )}
        {waiting && (
          <p id={waitsId} className="text-muted text-sm" data-completion-progress="">
            {t("page.status.waiting", { done: progress?.done ?? 0, count: progress?.total ?? 0 })}
          </p>
        )}
        {error && <Message tone="error">{error}</Message>}
      </dd>
    </>
  );
}
