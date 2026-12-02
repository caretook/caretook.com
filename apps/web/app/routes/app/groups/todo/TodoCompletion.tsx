import type { TodoTickProgress, TodoTickWho } from "~/components/todos";

import { Check, RotateCcw } from "lucide-react";
import { useId } from "react";
import { waitsOnSubtasks } from "~/components/todos";
import { Button, Message, Section } from "~/components/ui";

/**
 * The complete or reopen button, for whoever may complete the todo
 * (`canCompleteTodo`: writers, or a viewer it's assigned to), with the
 * write's error (its Undo is the shared toast's). Mark done ticks its open
 * subtasks too; with one `who` may not tick, it's disabled and reads "n of m"
 * until they're all done (`waitsOnSubtasks`).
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
  const waiting = waitsOnSubtasks(done, progress, who);
  const waitsId = useId();
  return (
    <Section title="Status" id="completion">
      {done ? (
        <Button
          size="sm"
          icon={RotateCcw}
          disabled={busy}
          aria-label={`Reopen “${title}”`}
          onClick={onReopen}
          data-todo-reopen=""
        >
          Reopen
        </Button>
      ) : (
        <Button
          variant="primary"
          size="sm"
          icon={Check}
          disabled={busy || waiting}
          aria-label={`Mark “${title}” done`}
          aria-describedby={waiting ? waitsId : undefined}
          onClick={onComplete}
          data-todo-complete=""
        >
          Mark done
        </Button>
      )}
      {waiting && (
        <p id={waitsId} className="text-muted text-sm" data-completion-progress="">
          {progress?.done} of {progress?.total} subtasks done. It's done when they are.
        </p>
      )}
      {error && <Message tone="error">{error}</Message>}
    </Section>
  );
}
