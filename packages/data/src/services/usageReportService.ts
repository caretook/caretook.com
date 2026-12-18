import type { UsageEventName, UsageFields, UsageReportDays } from "../domain/admin/usageEvents";
import type { AppError } from "../errors";
import type { ServiceContext } from "./types";

import { and, count, countDistinct, desc, eq, gte, lt, sql } from "drizzle-orm";
import { dbMayFail, txOrDb } from "../db";
import { usageEventSchema as usage } from "../db/schema";
import { USAGE_SECONDS } from "../domain/admin/usageEvents";
import { DAY_MS } from "../domain/core/time";
import { isError } from "../errors";
import { staffRefusal } from "./staffAccess";

// The usage report staff read on /admin/usage (`usage.read`): counts over the
// last 7, 30 or 90 UTC days, never one person's activity. Not a model
// service: the events table is the system's only, so the queries are direct.
// A listing, so no audit entry (as the other admin listings).

type Seconds = (typeof USAGE_SECONDS)[number];

export type UsageReport = {
  /** People with any event in the period. */
  activePeople: number;
  /** Groups named by any event in the period. */
  activeGroups: number;
  /** One row per UTC day of the period (`YYYY-MM-DD`), oldest first, quiet days as zeros. */
  byDay: { day: string; people: number; groups: number }[];
  /** Each event name seen, with how many and by how many people, most first. */
  events: { name: string; count: number; people: number }[];
  /** `page.opened` by screen, most first. */
  pages: { screen: string; count: number; people: number }[];
  /** Jot's funnel. `saved` counts every save; `plain`, `kindChanged` and `noteFallback` are among them. */
  jot: {
    saved: number;
    plain: number;
    kindChanged: number;
    noteFallback: number;
    editOpened: number;
    commands: number;
    abandoned: number;
    /** Saves by how long they took. */
    seconds: Record<Seconds, number>;
  };
};

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The fields the report reads, from the catalog, so a renamed field fails to compile here. */
type FieldName = keyof UsageFields<"page.opened"> | keyof UsageFields<"jot.saved">;

/** Rows of one event, by its catalog name. */
const named = (name: UsageEventName) => eq(usage.name, name);

/** Jot's save without its parsing, as the catalog names that mode. */
const PLAIN: UsageFields<"jot.saved">["mode"] = "plain";

/** A field of the event as text. The key is written into the query, not bound, so a GROUP BY matches its SELECT. */
const field = (name: FieldName) => sql<string>`${usage.fields}->>${sql.raw(`'${name}'`)}`;

/**
 * The report for the `days` UTC days ending with `now`'s day, today
 * included. Staff with `usage.read` (or the system) only.
 */
export const summary = async (
  ctx: ServiceContext,
  { days, now = Date.now() }: { days: UsageReportDays; now?: number },
): Promise<UsageReport | AppError> => {
  const refused = staffRefusal(ctx, "usage.read");
  if (refused) return refused;

  const end = Math.floor(now / DAY_MS) * DAY_MS + DAY_MS;
  const start = end - days * DAY_MS;
  const inPeriod = and(
    gte(usage.occurredAt, new Date(start).toISOString()),
    lt(usage.occurredAt, new Date(end).toISOString()),
  );
  const day = sql<string>`to_char(${usage.occurredAt} at time zone 'UTC', 'YYYY-MM-DD')`;
  const db = txOrDb(ctx.tx);

  const res = await dbMayFail(
    () =>
      Promise.all([
        db
          .select({ people: countDistinct(usage.userId), groups: countDistinct(usage.groupId) })
          .from(usage)
          .where(inPeriod),
        db
          .select({ day, people: countDistinct(usage.userId), groups: countDistinct(usage.groupId) })
          .from(usage)
          .where(inPeriod)
          .groupBy(day),
        db
          .select({ name: usage.name, count: count(), people: countDistinct(usage.userId) })
          .from(usage)
          .where(inPeriod)
          .groupBy(usage.name)
          .orderBy(desc(count()), usage.name),
        db
          .select({ screen: field("screen"), count: count(), people: countDistinct(usage.userId) })
          .from(usage)
          .where(and(inPeriod, named("page.opened")))
          .groupBy(field("screen"))
          .orderBy(desc(count()), field("screen")),
        db
          .select({
            seconds: field("seconds"),
            saved: count(),
            plain: sql<number>`count(*) filter (where ${field("mode")} = ${sql.raw(`'${PLAIN}'`)})`.mapWith(
              Number,
            ),
            kindChanged: sql<number>`count(*) filter (where ${field("kindChanged")} = 'true')`.mapWith(
              Number,
            ),
            noteFallback: sql<number>`count(*) filter (where ${field("noteFallback")} = 'true')`.mapWith(
              Number,
            ),
          })
          .from(usage)
          .where(and(inPeriod, named("jot.saved")))
          .groupBy(field("seconds")),
      ]),
    "usageReportService:query",
  );
  if (isError(res)) return res;
  const [[totals], dayRows, events, pages, saves] = res;

  const perDay = new Map(dayRows.map((row) => [row.day, row]));
  const byDay = Array.from({ length: days }, (_, i) => {
    const key = isoDay(start + i * DAY_MS);
    const row = perDay.get(key);
    return { day: key, people: row?.people ?? 0, groups: row?.groups ?? 0 };
  });

  const countOf = (name: UsageEventName) => events.find((e) => e.name === name)?.count ?? 0;
  const sum = (pick: (row: (typeof saves)[number]) => number) => saves.reduce((n, row) => n + pick(row), 0);
  const seconds = Object.fromEntries(
    USAGE_SECONDS.map((bucket) => [bucket, saves.find((row) => row.seconds === bucket)?.saved ?? 0]),
  ) as Record<Seconds, number>;

  return {
    activePeople: totals?.people ?? 0,
    activeGroups: totals?.groups ?? 0,
    byDay,
    events,
    pages,
    jot: {
      saved: sum((row) => row.saved),
      plain: sum((row) => row.plain),
      kindChanged: sum((row) => row.kindChanged),
      noteFallback: sum((row) => row.noteFallback),
      editOpened: countOf("jot.editOpened"),
      commands: countOf("jot.command"),
      abandoned: countOf("jot.abandoned"),
      seconds,
    },
  };
};
