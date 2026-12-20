import type { LabGraph as Graph, LabGraphPoint } from "~/lib/timeline/labGraph";

import { entrySections } from "@caretook/data/i18n";
import { labRange, labValue } from "@caretook/data/schema";
import { Card } from "~/components/ui";
import { formatDate, localTimeZone } from "~/lib/core/format";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";

// The plot's height, and the room over and under it for the highest and lowest number (px).
const HEIGHT = 168;
const PAD = 28;
// The first and last dot's distance from the sides (% of the width).
const SIDE = 3;

/**
 * One unit's numbers over time: a dot per result, spaced by date, straight
 * lines between them, and the normal range shaded when every report prints the
 * same one. Widths are in percent, so its text keeps its size on a phone. The
 * list under it has every value and link, so the drawing is one named image.
 */
export function LabGraph({ test, graph, titled }: { test: string; graph: Graph; titled: boolean }) {
  const t = useText(entrySections);
  const words = useWords();
  const language = useLanguage();
  const { unit, points, range } = graph;
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;

  const values = points.map(({ value }) => value);
  const ends = [...values, range?.low, range?.high].filter((v): v is number => v != null);
  const [bottom, top] = [Math.min(...ends), Math.max(...ends)];
  const x = ({ at }: LabGraphPoint) => SIDE + ((at - first.at) / (last.at - first.at)) * (100 - 2 * SIDE);
  const y = (value: number) =>
    top === bottom ? HEIGHT / 2 : PAD + ((top - value) / (top - bottom)) * (HEIGHT - 2 * PAD);

  const highest = points.find(({ value }) => value === Math.max(...values));
  const lowest = points.find(({ value }) => value === Math.min(...values));
  const label = (point: LabGraphPoint | undefined, end: "high" | "low") =>
    point && (
      // Past its dot, where no line runs, and turned inward, so it stays on the graph.
      <text
        x={`${x(point)}%`}
        y={y(point.value) + (end === "high" ? -10 : 20)}
        textAnchor={x(point) < 50 ? "start" : "end"}
        className="fill-base-content text-sm"
        data-graph-label={end}
      >
        {labValue(point.dated.result, words)}
      </text>
    );

  const day = ({ dated }: LabGraphPoint) =>
    // An all-day report's day is its own zone's date, not the device's.
    formatDate(dated.occurredAt, "monthDayYear", dated.allDay ? dated.timeZone : localTimeZone(), language);
  const facts = { test, count: points.length, from: day(first), to: day(last) };
  const name =
    unit === null ? t("labResults.graph.name", facts) : t("labResults.graph.nameIn", { ...facts, unit });
  const band = range && {
    top: range.high === null ? 0 : y(range.high),
    bottom: range.low === null ? HEIGHT : y(range.low),
  };

  return (
    <Card
      title={titled ? (unit ?? t("labResults.graph.noUnit")) : undefined}
      className="print:hidden"
      data-lab-graph={unit ?? ""}
    >
      <div>
        <svg role="img" aria-label={name} width="100%" height={HEIGHT} className="block">
          {band && (
            <rect
              width="100%"
              y={band.top}
              height={Math.max(1, band.bottom - band.top)}
              className="fill-base-content/10"
              data-graph-range=""
            />
          )}
          {points.slice(1).map((point, i) => {
            const before = points[i] ?? point;
            return (
              <line
                key={point.entryId}
                x1={`${x(before)}%`}
                y1={y(before.value)}
                x2={`${x(point)}%`}
                y2={y(point.value)}
                className="stroke-primary"
                strokeWidth={2}
              />
            );
          })}
          {points.map((point) => (
            <circle
              key={point.entryId}
              cx={`${x(point)}%`}
              cy={y(point.value)}
              r={4.5}
              className="fill-primary"
              data-graph-point={point.value}
            />
          ))}
          {label(highest, "high")}
          {lowest !== highest && label(lowest, "low")}
        </svg>
        {/* The drawing's name says the days too. */}
        <p className="text-muted flex justify-between gap-3 text-sm" aria-hidden="true">
          <span data-graph-day="first">{day(first)}</span>
          <span data-graph-day="last">{day(last)}</span>
        </p>
      </div>
      {range && (
        <p className="text-muted flex items-center gap-2 text-sm">
          <span className="bg-base-content/10 size-4 shrink-0 rounded-sm" aria-hidden="true" />
          {labRange(range, words)}
        </p>
      )}
    </Card>
  );
}
