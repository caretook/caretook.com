import type { DatedLabResult } from "./labHistory.sync";

// The graphs of one lab test: which of its results are drawn, on which graph,
// over which normal range. Pure, so web:unit tests it. Nothing is converted
// and nothing is said about a trend.

export type LabGraphPoint = {
  /** Its own among a graph's points: its report and saved name, for a report may have the test under two. */
  key: string;
  /** When it was taken (ms). */
  at: number;
  value: number;
  dated: DatedLabResult;
};

export type LabGraph = {
  /** The unit every point is in, as printed; null for results without one. */
  unit: string | null;
  /** Oldest first. */
  points: LabGraphPoint[];
  /** The normal range every point's report prints, at one end or both; null when they differ or one prints none. */
  range: { low: number | null; high: number | null } | null;
};

const sharedRange = (points: readonly LabGraphPoint[]): LabGraph["range"] => {
  const [first, ...rest] = points.map(({ dated: { result } }) => ({
    low: result.low ?? null,
    high: result.high ?? null,
  }));
  if (!first || (first.low === null && first.high === null)) return null;
  return rest.every(({ low, high }) => low === first.low && high === first.high) ? first : null;
};

/**
 * One test's graphs, a graph per unit, the newest number's unit first. Only
 * numbers are drawn, and two units are one only when printed the same, capitals
 * included. A unit needs two numbers, at two moments, to have a graph.
 */
export const labGraphs = (history: readonly DatedLabResult[]): LabGraph[] => {
  const newestFirst = history
    .flatMap((dated): LabGraphPoint[] =>
      dated.result.value == null
        ? []
        : [
            {
              key: `${dated.entryId}:${dated.result.name}`,
              at: new Date(dated.occurredAt).getTime(),
              value: dated.result.value,
              dated,
            },
          ],
    )
    .sort((a, b) => b.at - a.at || (a.key < b.key ? 1 : -1));
  const byUnit = new Map<string | null, LabGraphPoint[]>();
  for (const point of newestFirst) {
    const unit = point.dated.result.unit ?? null;
    byUnit.set(unit, [point, ...(byUnit.get(unit) ?? [])]);
  }
  return [...byUnit]
    .filter(([, points]) => new Set(points.map(({ at }) => at)).size > 1)
    .map(([unit, points]) => ({ unit, points, range: sharedRange(points) }));
};
