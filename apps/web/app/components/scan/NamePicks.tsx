import { Button } from "~/components/ui";

/**
 * A name that was read but is no listed one: what was read, said in words, and the nearest listed names to pick
 * from. One block for every place a scanned name is typed (the form's Name field, a review's row).
 */
export function NamePicks({
  said,
  label,
  names,
  onPick,
  className = "space-y-2",
}: {
  /** What was read, in a sentence. */
  said: string;
  /** What the list of names is, for a screen reader. */
  label: string;
  names: readonly string[];
  onPick: (name: string) => void;
  className?: string;
}) {
  return (
    <div className={className} data-name-read="">
      <p className="text-sm">{said}</p>
      {names.length > 0 && (
        <ul aria-label={label} className="flex flex-wrap gap-2">
          {names.map((near) => (
            <li key={near}>
              {/* A suggestion is a pill, as the entry's are (`PeriodSuggestionChip`). */}
              <Button
                variant="ghost"
                size="sm"
                shape="pill"
                className="bg-primary/10 text-primary-ink"
                onClick={() => onPick(near)}
              >
                {near}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
