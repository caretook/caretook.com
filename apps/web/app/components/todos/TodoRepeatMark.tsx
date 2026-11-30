import { todos as todoText } from "@caretook/data/i18n";
import { Repeat } from "lucide-react";
import { useText } from "~/lib/i18n/useText";

/**
 * The mark on a repeating todo, beside its due line in rows and
 * cards: a lucide `Repeat`, named "Repeats" for screen readers, as the
 * appointments' `RepeatMark`. Nothing for a todo that doesn't repeat.
 */
export function TodoRepeatMark({
  todo,
  className = "",
}: {
  todo: { repeatRule: string | null };
  className?: string;
}) {
  const t = useText(todoText);
  if (!todo.repeatRule) return null;
  return (
    <span
      className={`inline-flex items-center align-[-0.125em] ${className}`}
      title={t("row.repeats")}
      data-repeat-mark
    >
      <Repeat className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="sr-only">{t("row.repeats")}</span>
    </span>
  );
}
