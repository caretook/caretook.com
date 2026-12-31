import type { DaySummary, SummaryLine, SummaryPart } from "./daySummary";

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

/** What stands between two parts of an expanded line: food and drink's are phrases of their own, the rest a list. */
const separator = (part: SummaryPart) => (part.kind === "nutrition" ? " · " : ", ");

/** One expanded line in full: its label, then every part with its detail ("Food and drink: … At least 850 kcal (calories missing on 2 of 5)"). */
function LineText({ line }: { line: SummaryLine }) {
  return (
    <>
      <span className="text-faint">{line.label}:</span>{" "}
      {line.parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 && separator(part)}
          <PartText part={part} />
          {part.detail && ` (${part.detail})`}
        </Fragment>
      ))}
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
 * event's title never matches on its own, but for two: a symptom's score is
 * drawn as the compact severity badge, and a food and drink total is one
 * inline block, so a line too short for it drops it whole and never cuts its
 * number ("12…"). The expanded state isn't
 * remembered. The line shows only what stands out (`highlights`); the
 * expanded lines are always the full breakdown. Nothing for a day with
 * nothing that stands out (the caller renders nothing at all while the
 * viewer's setting is off).
 */
export function DaySummaryLine({ summary }: { summary: DaySummary | undefined }) {
  const t = useText(timeline);
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const parts = summary?.highlights;
  if (!summary || !parts?.length) return null;

  return (
    <div className="pt-2" data-day-summary>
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
              {part.kind === "nutrition" ? (
                <span className="inline-block">{part.text}</span>
              ) : (
                <PartLabel part={part} />
              )}
              {part.direction && ` ${ARROW[part.direction]}`}
            </Fragment>
          ))}
        </span>
      </button>
      <Collapse open={expanded} id={id}>
        <ul className="text-muted mt-1 space-y-0.5 pl-5 text-sm">
          {summary.lines.map((line) => (
            <li key={line.parts[0]?.kind}>
              <LineText line={line} />
            </li>
          ))}
        </ul>
      </Collapse>
    </div>
  );
}

/**
 * A day's food and drink alone, in full, where the summary would be: what the
 * timeline filtered to Nutrition shows, whatever the viewer's setting. Plain
 * text that wraps, since it is all there with nothing to open. Nothing for a
 * day without any.
 */
export function DayNutritionLine({ summary }: { summary: DaySummary | undefined }) {
  const line = summary?.lines.find((l) => l.parts[0]?.kind === "nutrition");
  if (!line) return null;
  return (
    <p className="text-muted pt-2 text-sm" data-day-summary>
      <LineText line={line} />
    </p>
  );
}
