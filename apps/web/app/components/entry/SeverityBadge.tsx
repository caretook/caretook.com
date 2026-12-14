import { TIMELINE_LIMITS } from "@caretook/data/schema";
import { Badge } from "~/components/ui";

/**
 * A symptom's severity as "7/10", colored green (0) to red (10) by `data-severity` (app.css);
 * `compact` is the number alone, for a summary line: aligned to the line's top, as it's as tall
 * as the line, so a rated line is no taller than an unrated one.
 */
export function SeverityBadge({ value, compact = false }: { value: number; compact?: boolean }) {
  return (
    <Badge fill="severity-value" data-severity={String(value)} className={compact ? "align-top" : undefined}>
      {compact ? value : `${value}/${TIMELINE_LIMITS.severityMax}`}
    </Badge>
  );
}
