import type { SyncDb } from "~/lib/sync";

import { PowerSyncDatabase } from "@powersync/web";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { openTestDatabase } from "./database";
import { waitUntil } from "./found";
import { recordReads } from "./reads";

// `recordReads` itself: what it records, and that it leaves PowerSync's own methods behind.

const proto = PowerSyncDatabase.prototype as unknown as Record<"watch" | "getAll", unknown>;
const realWatch = proto.watch;
const realGetAll = proto.getAll;

let db: SyncDb;
let stop: AbortController;
beforeEach(async () => {
  db = await openTestDatabase("reads-test-user");
  stop = new AbortController();
});
afterEach(async () => {
  stop.abort();
  await db.powersync.close();
});

/** One one-off read and one live answer of a query tagged `tag`, returning row `id`. */
const readBoth = async (tag: string, id: string) => {
  const sql = `SELECT ? AS id, '${tag}' AS tag`;
  await db.powersync.getAll(sql, [id]);
  let answered = false;
  db.powersync.watch(sql, [id], { onResult: () => (answered = true) }, { signal: stop.signal });
  await waitUntil(() => answered, `the live answer of ${tag}`);
};

describe("recordReads", () => {
  test("one call records its query's reads and live answers, not others'", async () => {
    const reads = recordReads("'apple'");
    await readBoth("apple", "a1");
    await readBoth("pear", "p1");
    expect(reads.map(({ params, ids }) => [params, ids])).toEqual([
      [["a1"], ["a1"]],
      [["a1"], ["a1"]],
    ]);
  });

  test("two calls at once each record only their own query's reads", async () => {
    const apples = recordReads("'apple'");
    const pears = recordReads("'pear'");
    await readBoth("apple", "a1");
    await readBoth("pear", "p1");
    expect(apples.map(({ ids }) => ids)).toEqual([["a1"], ["a1"]]);
    expect(pears.map(({ ids }) => ids)).toEqual([["p1"], ["p1"]]);
  });

  for (const order of ["first", "last"] as const) {
    test(`restoring the ${order} call first leaves the other recording, then PowerSync's own methods`, async () => {
      const first = recordReads("'apple'");
      const last = recordReads("'pear'");
      const [restoreFirst, restoreLast] = [first.restore, last.restore];
      const [earlier, later] = order === "first" ? [restoreFirst, restoreLast] : [restoreLast, restoreFirst];
      earlier();
      await readBoth("apple", "a1");
      await readBoth("pear", "p1");
      const still = order === "first" ? last : first;
      const gone = order === "first" ? first : last;
      expect(still).toHaveLength(2);
      expect(gone).toHaveLength(0);
      later();
      expect(proto.watch).toBe(realWatch);
      expect(proto.getAll).toBe(realGetAll);
    });
  }
});
