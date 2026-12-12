import type { Tx } from "./types";

import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isError, newError } from "../errors";
import { getDb, withTransaction } from "./client";
import { markEnvironment, markerMismatch, readMarker } from "./environmentMarker";
import { databaseEnvironmentSchema } from "./schema";

// The database's environment marker against the worker's test database, which
// starts each test with an empty marker table.

const rows = () => getDb().select().from(databaseEnvironmentSchema).orderBy(databaseEnvironmentSchema.name);
const empty = () => getDb().delete(databaseEnvironmentSchema);

describe("the database environment marker", () => {
  beforeEach(empty);
  afterEach(empty);

  it("is written when the table is empty, and a second call with the same name changes nothing", async () => {
    expect(await markEnvironment("staging")).toBeUndefined();
    const first = await rows();
    expect(first.map((r) => r.name)).toEqual(["staging"]);

    expect(await markEnvironment(" staging ")).toBeUndefined();
    expect(await rows()).toEqual(first);
  });

  it("names `local` when APP_ENV is unset", async () => {
    expect(await markEnvironment(undefined)).toBeUndefined();
    expect(await readMarker()).toBe("local");
  });

  it("refuses another name, naming both, and leaves the row as it was", async () => {
    await markEnvironment("production");
    const before = await rows();

    const res = await markEnvironment("staging");
    if (!isError(res)) throw new Error("Expected the other name to be refused");
    expect(res.code).toBe("db:environment:mismatch");
    expect(res.meta).toEqual({ marker: "production", expected: "staging" });
    expect(await rows()).toEqual(before);
  });

  it("reads null from an empty table, and from a database without the table", async () => {
    expect(await readMarker()).toBeNull();

    let missing: unknown;
    await withTransaction(async (tx: Tx) => {
      await tx.execute(sql`DROP TABLE database_environment`);
      missing = await readMarker(tx);
      return newError({ code: "db:transaction" });
    });
    expect(missing).toBeNull();
    expect(await readMarker()).toBeNull();
  });
});

describe("markerMismatch", () => {
  it("passes no marker and the same name, and refuses another", () => {
    expect(markerMismatch(null, "production")).toBeNull();
    expect(markerMismatch("staging", "staging")).toBeNull();
    expect(markerMismatch("local", undefined)).toBeNull();
    expect(markerMismatch("local", "  ")).toBeNull();
    expect(markerMismatch("production", "staging")?.code).toBe("db:environment:mismatch");
    expect(markerMismatch("staging", undefined)?.code).toBe("db:environment:mismatch");
  });
});
