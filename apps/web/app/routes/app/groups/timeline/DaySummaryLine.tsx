import type { DaySummaryMode } from "@caretook/data/schema";
import type { DaySummary, SummaryPart } from "./daySummary";

import { timeline } from "@caretook/data/i18n";
import { Fragment, useId, useState } from "react";
import { SeverityBadge } from "~/components/entry/SeverityBadge";
import { Chevron, Collapse } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { ARROW, summaryLabel } from "./daySummary";

/** A part's text, with its score drawn as the compact severity badge when it has one. */
function PartLabel({ part }: { part: SummaryPart }) {
  const { rating, text } = part;
  if (!rating) return <>{text}</>;
  const end = rating.start + String(rating.value).length;
  return (
    <>
      {text.slice(0, rating.start)}
      <SeverityBadge value={rating.value} compact />
      {text.slice(end)}
    </>
  );
}

/** A part's text, its arrow shown but read in words ("higher than last week"). */
function PartText({ part }: { part: SummaryPart }) {
  return (
    <>
      <PartLabel part={part} />
      {part.direction && (
        <>
          {" "}
          <span aria-hidden="true" className="font-semibold">
            {ARROW[part.direction]}
          </span>
          <span className="sr-only">({part.directionLabel})</span>
        </>
      )}
    </>
  );
}

/**
 * One day's summary, inside its sticky header under the date (`DayHeader`'s
 * `summary`), so it stays pinned while the day scrolls by: one line, clipped
 * when it's too long, that is also a disclosure button (named by
 * `summaryLabel`, so the whole summary is read, arrows in words); tapped (or
 * Enter/Space), the summary's lines slide open below it (`Collapse`, the
 * chevron turning), one per kind of thing.
 * Parts are bare text inside their line (no element per part), so an
 * event's title never matches on its own; a symptom's score is the exception,
 * drawn as the compact severity badge. The expanded state isn't
 * remembered. `mode` (the viewer's setting) picks the line: `highlights`
 * shows only what stands out, `full` everything; the expanded lines are
 * always the full breakdown. Nothing for a day with nothing to show in the
 * mode (the caller renders nothing at all when it's `off`).
 */
export function DaySummaryLine({
  summary,
  mode = "highlights",
}: {
  summary: DaySummary | undefined;
  mode?: Exclude<DaySummaryMode, "off">;
}) {
  const t = useText(timeline);
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const parts = mode === "full" ? summary?.parts : summary?.highlights;
  if (!summary || !parts?.length) return null;

  return (
    <div className="pt-0.5" data-day-summary>
      <button
        type="button"
        className="text-muted hover:text-base-content motion-colors flex w-full min-w-0 cursor-pointer items-center gap-1 rounded text-left text-sm"
        aria-expanded={expanded}
        aria-controls={id}
        aria-label={t("day.summary", { summary: summaryLabel(parts) })}
        onClick={() => setExpanded((e) => !e)}
      >
        <Chevron open={expanded} />
        <span className="min-w-0 flex-1 truncate">
          {parts.map((part, i) => (
            <Fragment key={i}>
              {i > 0 && " · "}
              <PartLabel part={part} />
              {part.direction && ` ${ARROW[part.direction]}`}
            </Fragment>
          ))}
        </span>
      </button>
      <Collapse open={expanded} id={id}>
        <ul className="text-muted mt-1 space-y-0.5 pl-5 text-sm">
          {summary.lines.map((line) => (
            <li key={line.parts[0]?.kind}>
              <span className="text-faint">{line.label}:</span>{" "}
              {line.parts.map((part, i) => (
                <Fragment key={i}>
                  {i > 0 && ", "}
                  <PartText part={part} />
                </Fragment>
              ))}
            </li>
          ))}
        </ul>
      </Collapse>
    </div>
  );
}
