import { TIMELINE_LIMITS } from "@caretook/data/schema";
import { Badge } from "~/components/ui";

/**
 * A symptom's severity as "7/10", colored green (0) to red (10) by `data-severity` (app.css);
 * `compact` is the number alone, for a summary line.
 */
export function SeverityBadge({ value, compact = false }: { value: number; compact?: boolean }) {
  return (
    <Badge fill="severity-value" data-severity={String(value)}>
      {compact ? value : `${value}/${TIMELINE_LIMITS.severityMax}`}
    </Badge>
  );
}
