import { TIMELINE_LIMITS } from "@caretook/data/schema";
import { Badge } from "~/components/ui";

export function SeverityBadge({ value, compact = false }: { value: number; compact?: boolean }) {
  return (
    <Badge fill="severity-value" data-severity={value}>
      {compact ? value : `${value}/${TIMELINE_LIMITS.severityMax}`}
    </Badge>
  );
}
