import { inArray, like, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { getDb } from "../db";
import { RATE_LIMIT_LONGEST_WINDOW_MS, rateLimitHitSchema, rateLimitSchema } from "../db/schema";
import { isError } from "../errors";
import * as rateLimitService from "./rateLimitService";

// The rate-limit purge, run by the outbox cron's
// sweep. The limiter itself is tested in packages/api (rateLimit.int.test.ts).

const scope = () => `test.${randomUUID().slice(0, 8)}`;

describe("rateLimitService.purge", () => {
  it("deletes only rows older than the longest window, ours and Better Auth's", async () => {
    const tag = scope();
    const now = Date.now();
    const old = now - RATE_LIMIT_LONGEST_WINDOW_MS - 1000;
    const recent = now - 60_000;
    await getDb()
      .insert(rateLimitHitSchema)
      .values([
        { key: `${tag}:old`, hitAt: new Date(old).toISOString() },
        { key: `${tag}:recent`, hitAt: new Date(recent).toISOString() },
      ]);
    await getDb()
      .insert(rateLimitSchema)
      .values([
        { key: `${tag}|old`, count: 3, lastRequest: old },
        { key: `${tag}|recent`, count: 3, lastRequest: recent },
      ]);

    const purged = await rateLimitService.purge({ now });
    if (isError(purged)) throw purged;
    expect(purged.hits).toBeGreaterThanOrEqual(1);
    expect(purged.authCounters).toBeGreaterThanOrEqual(1);

    const hits = await getDb()
      .select({ key: rateLimitHitSchema.key })
      .from(rateLimitHitSchema)
      .where(like(rateLimitHitSchema.key, `${tag}:%`));
    expect(hits.map((h) => h.key)).toEqual([`${tag}:recent`]);
    const counters = await getDb()
      .select({ key: rateLimitSchema.key })
      .from(rateLimitSchema)
      .where(inArray(rateLimitSchema.key, [`${tag}|old`, `${tag}|recent`]));
    expect(counters.map((c) => c.key)).toEqual([`${tag}|recent`]);
  });
});

describe("rateLimitService.purge in batches", () => {
  const purge = async (limits: Parameters<typeof rateLimitService.purge>[0]) => {
    const purged = await rateLimitService.purge(limits);
    if (isError(purged)) throw purged;
    return purged;
  };

  /** `n` old rows and a recent one in each table, with no other old row in either. */
  const oldRows = async (n: number) => {
    const now = Date.now();
    const tag = scope();
    await purge({ now, maxBatches: 1000 });
    const old = (i: number) => now - RATE_LIMIT_LONGEST_WINDOW_MS - 1000 * (n - i + 1);
    const each = Array.from({ length: n }, (_, i) => i);
    await getDb()
      .insert(rateLimitHitSchema)
      .values([
        ...each.map((i) => ({ key: `${tag}:${i}`, hitAt: new Date(old(i)).toISOString() })),
        { key: `${tag}:recent`, hitAt: new Date(now - 60_000).toISOString() },
      ]);
    await getDb()
      .insert(rateLimitSchema)
      .values([
        ...each.map((i) => ({ key: `${tag}|${i}`, count: 1, lastRequest: old(i) })),
        { key: `${tag}|recent`, count: 1, lastRequest: now - 60_000 },
      ]);
    /** What's left of them, the oldest first, as `0`, `1`, … and `recent`. */
    const left = async () => {
      const hits = await getDb()
        .select({ key: rateLimitHitSchema.key })
        .from(rateLimitHitSchema)
        .where(like(rateLimitHitSchema.key, `${tag}:%`))
        .orderBy(rateLimitHitSchema.hitAt);
      const counters = await getDb()
        .select({ key: rateLimitSchema.key })
        .from(rateLimitSchema)
        .where(like(rateLimitSchema.key, `${tag}|%`))
        .orderBy(rateLimitSchema.lastRequest);
      const name = ({ key }: { key: string }) => key.slice(tag.length + 1);
      return { hits: hits.map(name), authCounters: counters.map(name) };
    };
    return { now, tag, left };
  };

  it("removes more rows than a batch holds, and keeps newer ones", async () => {
    const { now, left } = await oldRows(5);
    expect(await purge({ now, batchSize: 2 })).toEqual({ hits: 5, authCounters: 5 });
    expect(await left()).toEqual({ hits: ["recent"], authCounters: ["recent"] });
  });

  it("stops at the run's cap, oldest first, and the next run takes the rest", async () => {
    const { now, left } = await oldRows(6);
    const limits = { now, batchSize: 2, maxBatches: 2 };
    expect(await purge(limits)).toEqual({ hits: 4, authCounters: 4 });
    expect(await left()).toEqual({ hits: ["4", "5", "recent"], authCounters: ["4", "5", "recent"] });
    expect(await purge(limits)).toEqual({ hits: 2, authCounters: 2 });
    expect(await left()).toEqual({ hits: ["recent"], authCounters: ["recent"] });
  });

  it("keeps what earlier batches removed when one fails", async () => {
    const { now, tag, left } = await oldRows(4);
    const db = getDb();
    await db.execute(
      sql.raw(`CREATE FUNCTION test_purge_fails() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF OLD.key = '${tag}:2' THEN RAISE EXCEPTION 'test'; END IF;
          RETURN OLD;
        END $$`),
    );
    try {
      await db.execute(sql`CREATE TRIGGER test_purge_fails BEFORE DELETE ON ${rateLimitHitSchema}
        FOR EACH ROW EXECUTE FUNCTION test_purge_fails()`);
      expect(await rateLimitService.purge({ now, batchSize: 2 })).toMatchObject({
        code: "rateLimitService:store",
      });
      expect((await left()).hits).toEqual(["2", "3", "recent"]);
    } finally {
      await db.execute(sql`DROP FUNCTION test_purge_fails() CASCADE`);
    }
    expect((await purge({ now, batchSize: 2 })).hits).toBe(2);
  });
});
