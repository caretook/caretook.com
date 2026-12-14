// The recorded rates: a floor for each rate a run prints. Pure; run.ts reads and
// writes the file.

/** A version a floor was recorded for: a list's own, or each list of a voice. */
type Stamp = number | Record<string, number>;
/**
 * One list's or one voice's rates, as floors.json keeps them: the stamp
 * (`version`, or `versions` by list name) beside each rate as a percentage.
 */
export type RateSet = Record<string, number | Record<string, number>>;
/** Rates by a list's name or a voice. */
export type RateSets = Record<string, RateSet>;

const STAMPS = new Set(["version", "versions"]);

/** A rate as a percentage to one decimal, rounded down so only one with nothing wrong reads 100. */
export const percentOf = ({ right, of }: { right: number; of: number }): number | undefined =>
  of ? Math.floor((1000 * right) / of) / 10 : undefined;

const stampOf = (set: RateSet): string =>
  JSON.stringify(
    [...STAMPS].map((key) => {
      const stamp = set[key] as Stamp | undefined;
      return typeof stamp === "object" ? Object.entries(stamp).sort(([a], [b]) => (a < b ? -1 : 1)) : stamp;
    }),
  );

const metricsOf = (set: RateSet) =>
  Object.entries(set).flatMap(([key, value]) =>
    !STAMPS.has(key) && typeof value === "number" ? [[key, value] as const] : [],
  );

export type Comparison = {
  set: string;
  metric: string;
  rate: number;
  /** Nothing for a rate with no floor, or one recorded for another version. */
  floor?: number;
  /** The rate less its floor, to one decimal. */
  change?: number;
  under: boolean;
};

/** Each rate against its floor. A rate with no floor is new, and never under. */
export const compareFloors = (rates: RateSets, floors: RateSets): Comparison[] =>
  Object.entries(rates).flatMap(([set, mine]) => {
    const recorded = floors[set];
    const same = recorded !== undefined && stampOf(recorded) === stampOf(mine);
    return metricsOf(mine).map(([metric, rate]): Comparison => {
      const floor = same ? recorded[metric] : undefined;
      if (typeof floor !== "number") return { set, metric, rate, under: false };
      return { set, metric, rate, floor, change: Math.round((rate - floor) * 10) / 10, under: rate < floor };
    });
  });

/**
 * The floors after a run: each rate lifted to the run's, none lowered. A set
 * whose version changed starts again from the run's rates. What the run
 * didn't read keeps its floor.
 */
export const raiseFloors = (rates: RateSets, floors: RateSets): RateSets => {
  const raised: RateSets = { ...floors };
  for (const [set, mine] of Object.entries(rates)) {
    const recorded = floors[set];
    if (recorded === undefined || stampOf(recorded) !== stampOf(mine)) {
      raised[set] = { ...mine };
      continue;
    }
    const next: RateSet = { ...recorded };
    for (const [metric, rate] of metricsOf(mine)) {
      const floor = recorded[metric];
      next[metric] = typeof floor === "number" ? Math.max(floor, rate) : rate;
    }
    raised[set] = next;
  }
  return raised;
};
