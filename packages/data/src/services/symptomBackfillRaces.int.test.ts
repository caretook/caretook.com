import { eq, inArray, sql } from "drizzle-orm";
import pg from "pg";
import { describe, expect, it, vi } from "vitest";
import { ok, system } from "../../test/fixtures";
import { SYSTEM_USER } from "../constants";
import { getDb, withTransaction } from "../db";
import {
  careGroupSchema,
  careRecipientSchema,
  DEFAULT_SYMPTOMS,
  symptomKey,
  symptomTypeId,
  symptomTypeSchema,
  timelineEntrySchema,
} from "../db/schema";
import { isError } from "../errors";
import { careGroupService, symptomTypeService } from ".";

// The symptom backfill against a care group deleted while it runs, two real
// transactions at once: the backfill stops at a step, the deletion runs and
// is held uncommitted, and it commits once the backfill waits for it.
// Fictional groups and names throughout.

// A deadlock takes Postgres a second to see.
vi.setConfig({ testTimeout: 30_000 });

const audits = { createdBy: SYSTEM_USER.id, updatedBy: SYSTEM_USER.id };

type Statement = { text: string; params: unknown[] };
type Query = (this: pg.Client, ...args: unknown[]) => unknown;

/**
 * Run `fn` with `step` run before the first statement `at` picks, on whichever
 * connection it is (the pool's `query` and a transaction both go through a
 * `pg.Client`). Every statement before it is shown to `at`, none after.
 */
const pausedBefore = async <T>(
  at: (statement: Statement) => boolean,
  step: () => Promise<void>,
  fn: () => Promise<T>,
) => {
  const proto = pg.Client.prototype as unknown as { query: Query };
  const original = proto.query;
  let fired = false;
  proto.query = function (this: pg.Client, ...args: unknown[]) {
    const [query, params] = args as [{ text?: string } | string, unknown];
    const text = typeof query === "string" ? query : (query.text ?? "");
    if (fired || !at({ text, params: Array.isArray(params) ? params : [] })) {
      return original.apply(this, args);
    }
    fired = true;
    const done = args.at(-1);
    const run = step().then(() => original.apply(this, args));
    // pg-pool passes a callback and ignores what's returned.
    if (typeof done === "function") run.catch((error: unknown) => (done as (e: unknown) => void)(error));
    return run;
  };
  try {
    const result = await fn();
    expect(fired).toBe(true);
    return result;
  } finally {
    proto.query = original;
  }
};

/** A group with no catalog and one symptom entry with no pointer, written straight to the tables. */
const bareGroup = async (symptom: string) => {
  const db = getDb();
  const [group] = await db
    .insert(careGroupSchema)
    .values({ name: "Backfill Family", ...audits })
    .returning();
  const groupId = group!.id;
  const [recipient] = await db
    .insert(careRecipientSchema)
    .values({ groupId, name: "Lee Example", timeZone: "America/Chicago", ...audits })
    .returning();
  const [entry] = await db
    .insert(timelineEntrySchema)
    .values({
      groupId,
      recipientId: recipient!.id,
      kind: "symptom",
      occurredAt: "2026-11-20T15:00:00.000Z",
      timeZone: "America/Chicago",
      details: { name: symptom } as never,
      ...audits,
    })
    .returning();
  return { groupId, entry: entry!, symptom };
};
type Group = Awaited<ReturnType<typeof bareGroup>>;

/** The groups' catalogs and entries, as stored. */
const stored = async (...groups: Group[]) => {
  const ids = groups.map((g) => g.groupId);
  const t = symptomTypeSchema;
  const e = timelineEntrySchema;
  return {
    types: await getDb().select().from(t).where(inArray(t.groupId, ids)).orderBy(t.id),
    entries: await getDb().select().from(e).where(inArray(e.groupId, ids)).orderBy(e.id),
  };
};

const expectFilled = async (g: Group) => {
  const { types, entries } = await stored(g);
  expect(types.map((r) => r.nameKey).sort()).toEqual(
    [...DEFAULT_SYMPTOMS.map(symptomKey), symptomKey(g.symptom)].sort(),
  );
  expect(entries).toEqual([{ ...g.entry, symptomTypeId: symptomTypeId(g.groupId, g.symptom) }]);
};

/** Run the backfill, with `gone` deleted at the step `at` picks and that deletion held until the backfill waits for it. */
const backfillDeleting = async (groups: Group[], gone: Group, at: (statement: Statement) => boolean) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let deletion: Promise<unknown> = Promise.resolve();
  const hold = async () => {
    const pid = await new Promise<number>((resolve, reject) => {
      deletion = withTransaction(async (tx) => {
        const res = await careGroupService.remove(
          { ...system, tx },
          { groupId: gone.groupId, confirmName: "Backfill Family" },
        );
        if (isError(res)) return res;
        const backend = await tx.execute<{ pid: number }>(sql`SELECT pg_backend_pid() AS pid`);
        resolve(backend.rows[0]!.pid);
        await held;
        return res;
      }).then((res) => {
        if (isError(res)) reject(res);
        return res;
      });
    });
    // The backfill goes on from here, and the deletion commits once it waits.
    void vi
      .waitFor(
        async () => {
          const waiting = await getDb().execute(
            sql`SELECT 1 FROM pg_stat_activity WHERE ${pid}::int = ANY(pg_blocking_pids(pid))`,
          );
          expect(waiting.rowCount).toBe(1);
          waited = true;
        },
        { timeout: 10_000, interval: 10 },
      )
      .catch(() => {})
      .finally(release);
  };
  let waited = false;
  try {
    const summary = await pausedBefore(at, hold, () => symptomTypeService.backfill(scopeOf(...groups)));
    ok(await deletion);
    expect(waited).toBe(true);
    return summary;
  } finally {
    release();
  }
};

/** The backfill limited to `groups`, so a run reads none of other files' rows. */
const scopeOf = (...groups: Group[]) => ({ groupIds: groups.map((g) => g.groupId) });

const isInsert = ({ text }: Statement) => text.startsWith('insert into "symptom_type"');
const readsEntries = ({ text }: Statement) => /^select .* from "timeline_entry"/.test(text);

describe("the backfill with a care group deleted while it runs", () => {
  // Each step's pause: before the first statement that sends what it writes for the group.
  const steps: [string, (gone: Group) => (statement: Statement) => boolean][] = [
    [
      "the defaults are added",
      ({ groupId }) =>
        ({ text, params }) =>
          text.endsWith("for key share") && params.includes(groupId),
    ],
    [
      "the entries' names are added",
      ({ groupId }) => {
        let read = false;
        return (s) => {
          // The read names the group too (the backfill's scope): pause after it.
          if (readsEntries(s)) {
            read = true;
            return false;
          }
          return read && s.params.includes(groupId);
        };
      },
    ],
    [
      "the entries' pointers are filled",
      ({ groupId, symptom }) => {
        const typeId = symptomTypeId(groupId, symptom);
        let added = false;
        return (s) => {
          if (added && s.text !== "commit") return true;
          added ||= isInsert(s) && s.params.includes(typeId);
          return false;
        };
      },
    ],
  ];

  it.each(steps)("skips it and fills in the rest, deleted before %s", async (_, at) => {
    const before = await bareGroup("Sore wrist");
    const gone = await bareGroup("Sore elbow");
    const after = await bareGroup("Sore knee");

    ok(await backfillDeleting([before, gone, after], gone, at(gone)));
    expect(await stored(gone)).toEqual({ types: [], entries: [] });
    await expectFilled(before);
    await expectFilled(after);

    const filled = await stored(before, after);
    expect(ok(await symptomTypeService.backfill(scopeOf(before, after)))).toMatchObject({
      defaults: 0,
      history: 0,
      pointers: 0,
    });
    expect(await stored(before, after)).toEqual(filled);
  });

  it("still fails on anything else, named", async () => {
    const g = await bareGroup("Sore ankle");
    const refused = new Error("refused");
    const result = await pausedBefore(
      isInsert,
      () => Promise.reject(refused),
      () => symptomTypeService.backfill(scopeOf(g)),
    );
    expect(isError(result) && result.code).toBe("symptomTypeService:backfill");
    expect(isError(result) && result.cause).toMatchObject({ cause: refused });
    expect((await stored(g)).types).toEqual([]);
    await getDb().delete(timelineEntrySchema).where(eq(timelineEntrySchema.groupId, g.groupId));
    await getDb().delete(careGroupSchema).where(eq(careGroupSchema.id, g.groupId));
  });
});
