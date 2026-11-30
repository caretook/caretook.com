import { entries } from "@caretook/data/i18n";
import { Repeat } from "lucide-react";
import { useText } from "~/lib/i18n/useText";

/**
 * The mark on a repeating series' visit, beside its time
 * in rows, cards and the Today card: a lucide `Repeat`, named "Repeats" for
 * screen readers. Nothing for a one-off.
 */
export function RepeatMark({ seriesId, className = "" }: { seriesId: string | null; className?: string }) {
  const name = useText(entries)("row.repeats");
  if (!seriesId) return null;
  return (
    <span className={`inline-flex items-center align-[-0.125em] ${className}`} title={name} data-repeat-mark>
      <Repeat className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="sr-only">{name}</span>
    </span>
  );
}
