import type { Tx } from "../db";
import type { UsageReportDays } from "../domain/admin/usageEvents";
import type { AppError } from "../errors";
import type { ServiceContext } from "./types";

import { and, desc, eq, gte, lte, ne, notInArray, sql, sum } from "drizzle-orm";
import { dbMayFail, txOrDb } from "../db";
import { pageViewCountSchema as counts } from "../db/schema";
import { DAY_MS } from "../domain/core/time";
import { isError } from "../errors";
import { staffRefusal } from "./staffAccess";

// Daily totals of the public pages' views, and the report staff read of them
// (`usage.read`). Not a model service: the table is the system's only, so the
// queries are direct. `record` takes words its caller has already checked and
// never anything that says who visited.

/** A day keeps at most this many host names; a host first seen after that counts as `other`. */
export const PAGE_COUNT_HOSTS_MAX = 200;

/** The report names at most this many sources, those that sent the most. */
const REPORT_SOURCES_MAX = 50;

/** The sources that aren't a host name. A host always has a dot, so it is never one of these. */
const NOT_ARRIVAL = "none";
const OTHER = "other";
const SOURCE_WORDS = [NOT_ARRIVAL, "unknown", OTHER];

export type PageCountReport = {
  /** Every view in the period. */
  views: number;
  /** The views that came from outside the site. */
  arrivals: number;
  /** One row per UTC day of the period (`YYYY-MM-DD`), oldest first, quiet days as zeros. */
  byDay: { day: string; views: number; arrivals: number }[];
  /** Views of each page in each language, most first. */
  pages: { page: string; language: string; views: number }[];
  /** Arrivals from each source, most first, at most REPORT_SOURCES_MAX. */
  sources: { source: string; arrivals: number }[];
};

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Counts one view of `page` on `now`'s UTC day. A host new to a day that
 * already has PAGE_COUNT_HOSTS_MAX of them counts as `other`. Two views at
 * once may pass that cap by a few, which is accepted.
 */
export const record = async (
  { page, language, source }: { page: string; language: string; source: string },
  { now = Date.now(), tx }: { now?: number; tx?: Tx } = {},
): Promise<null | AppError> => {
  const db = txOrDb(tx);
  const day = isoDay(now);

  let counted = source;
  if (!SOURCE_WORDS.includes(source)) {
    const hosts = await dbMayFail(
      () =>
        db
          .selectDistinct({ source: counts.source })
          .from(counts)
          .where(and(eq(counts.day, day), notInArray(counts.source, SOURCE_WORDS))),
      "pageCountService:record",
    );
    if (isError(hosts)) return hosts;
    if (hosts.length >= PAGE_COUNT_HOSTS_MAX && !hosts.some((host) => host.source === source)) {
      counted = OTHER;
    }
  }

  const written = await dbMayFail(
    () =>
      db
        .insert(counts)
        .values({ day, page, language, source: counted, views: 1 })
        .onConflictDoUpdate({
          target: [counts.day, counts.page, counts.language, counts.source],
          set: { views: sql`${counts.views} + 1` },
        }),
    "pageCountService:record",
  );
  return isError(written) ? written : null;
};

/**
 * The report for the `days` UTC days ending with `now`'s day, today
 * included. Staff with `usage.read` (or the system) only.
 */
export const summary = async (
  ctx: ServiceContext,
  { days, now = Date.now() }: { days: UsageReportDays; now?: number },
): Promise<PageCountReport | AppError> => {
  const refused = staffRefusal(ctx, "usage.read");
  if (refused) return refused;

  const start = now - (days - 1) * DAY_MS;
  const inPeriod = and(gte(counts.day, isoDay(start)), lte(counts.day, isoDay(now)));
  const isArrival = ne(counts.source, NOT_ARRIVAL);
  const views = sum(counts.views).mapWith(Number);
  const arrivals = sql<number>`coalesce(sum(${counts.views}) filter (where ${isArrival}), 0)`.mapWith(Number);
  const db = txOrDb(ctx.tx);

  const res = await dbMayFail(
    () =>
      Promise.all([
        db.select({ day: counts.day, views, arrivals }).from(counts).where(inPeriod).groupBy(counts.day),
        db
          .select({ page: counts.page, language: counts.language, views })
          .from(counts)
          .where(inPeriod)
          .groupBy(counts.page, counts.language)
          .orderBy(desc(views), counts.page, counts.language),
        db
          .select({ source: counts.source, arrivals: views })
          .from(counts)
          .where(and(inPeriod, isArrival))
          .groupBy(counts.source)
          .orderBy(desc(views), counts.source)
          .limit(REPORT_SOURCES_MAX),
      ]),
    "pageCountService:summary",
  );
  if (isError(res)) return res;
  const [dayRows, pages, sources] = res;

  const perDay = new Map(dayRows.map((row) => [row.day, row]));
  const byDay = Array.from({ length: days }, (_, i) => {
    const day = isoDay(start + i * DAY_MS);
    const row = perDay.get(day);
    return { day, views: row?.views ?? 0, arrivals: row?.arrivals ?? 0 };
  });

  return {
    views: byDay.reduce((n, row) => n + row.views, 0),
    arrivals: byDay.reduce((n, row) => n + row.arrivals, 0),
    byDay,
    pages,
    sources,
  };
};
