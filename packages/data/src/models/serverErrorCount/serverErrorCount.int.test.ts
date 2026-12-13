import { asc } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "../../db";
import { serverErrorCountSchema } from "../../db/schema";
import { isError, newError } from "../../errors";
import { countServerError, record, since } from "./serverErrorCountModel";

// The table is the worker's own, so each test starts it empty: other files'
// 5xx counts (a procedure's failure log) land in it at the real time.

const at = (iso: string) => new Date(iso);

const rows = () =>
  getDb()
    .select()
    .from(serverErrorCountSchema)
    .orderBy(asc(serverErrorCountSchema.bucketStart))
    .then((all) => all.map((row) => ({ start: new Date(row.bucketStart).toISOString(), count: row.count })));

const ok = async <T>(result: Promise<T>) => {
  const value = await result;
  if (isError(value)) throw value;
  return value;
};

beforeEach(() => getDb().delete(serverErrorCountSchema));
afterEach(() => vi.restoreAllMocks());

describe("serverErrorCountModel", () => {
  it("counts errors in one five-minute bucket on one row, and the next bucket on its own", async () => {
    await ok(record(at("2030-03-04T10:00:10Z")));
    await ok(record(at("2030-03-04T10:04:59.999Z")));
    await ok(record(at("2030-03-04T10:05:00Z")));
    expect(await rows()).toEqual([
      { start: "2030-03-04T10:00:00.000Z", count: 2 },
      { start: "2030-03-04T10:05:00.000Z", count: 1 },
    ]);
  });

  it("deletes buckets older than 48 hours on the next record", async () => {
    await ok(record(at("2030-03-01T09:55:00Z")));
    await ok(record(at("2030-03-01T10:05:00Z")));
    await ok(record(at("2030-03-03T10:02:00Z")));
    expect(await rows()).toEqual([
      { start: "2030-03-01T10:05:00.000Z", count: 1 },
      { start: "2030-03-03T10:00:00.000Z", count: 1 },
    ]);
  });

  it("sums only the buckets that start at or after its time, never one that starts before", async () => {
    await ok(record(at("2030-03-04T09:59:00Z")));
    await ok(record(at("2030-03-04T10:01:00Z")));
    await ok(record(at("2030-03-04T10:04:00Z")));
    await ok(record(at("2030-03-04T10:12:00Z")));
    await ok(record(at("2030-03-04T10:13:00Z")));
    // Mid-bucket: the 10:00 bucket starts before 10:03, so its errors (even 10:04's) are left out.
    expect(await ok(since(at("2030-03-04T10:03:00Z")))).toBe(2);
    // On a bucket's start: that bucket counts.
    expect(await ok(since(at("2030-03-04T10:00:00Z")))).toBe(4);
    expect(await ok(since(at("2030-03-04T10:10:00Z")))).toBe(2);
    expect(await ok(since(at("2030-03-04T11:00:00Z")))).toBe(0);
  });

  it.each([
    ["answers an error", () => Promise.resolve(newError({ code: "serverErrorCountModel:record" }))],
    ["throws", () => Promise.reject(new Error("connection refused"))],
  ])("countServerError resolves and logs once when the database %s", async (_name, failing) => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const save = vi.fn(failing);
    await expect(countServerError(at("2030-03-04T10:00:00Z"), { record: save })).resolves.toBeUndefined();
    expect(save).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0]?.[0])).toContain("serverErrorCount: record failed");
  });

  it("countServerError counts in the database", async () => {
    await countServerError(at("2030-03-04T10:00:00Z"));
    expect(await rows()).toEqual([{ start: "2030-03-04T10:00:00.000Z", count: 1 }]);
  });
});
