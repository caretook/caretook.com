import type { Tx } from "./types";

import { sql } from "drizzle-orm";
import { isError, newError } from "../errors";
import { dbMayFail, txOrDb } from "./client";
import { databaseEnvironmentSchema } from "./schema";

// The database's environment marker (`database_environment`, one row): which
// environment the database belongs to, so a script given the wrong database
// URL refuses instead of migrating or seeding it. The migrate script reads it
// before migrating and writes it afterwards when the table is empty.

/** The environment `APP_ENV` names: its trimmed value, `local` when unset or blank. */
export const environmentName = (appEnv: string | undefined) => appEnv?.trim() || "local";

/**
 * The environment the database is marked as, or null when it has no marker
 * yet (an empty table, or no table: a database migrated before it existed).
 */
export const readMarker = (tx?: Tx) =>
  dbMayFail(async () => {
    const db = txOrDb(tx);
    const { rows } = await db.execute<{ present: boolean }>(
      sql`SELECT to_regclass('public.database_environment') IS NOT NULL AS present`,
    );
    if (!rows[0]?.present) return null;
    const [row] = await db.select({ name: databaseEnvironmentSchema.name }).from(databaseEnvironmentSchema);
    return row?.name ?? null;
  }, "db:environment");

/**
 * The refusal when the database is marked as another environment than
 * `appEnv` names (`local` when unset), or null when it matches or has no
 * marker. Pure.
 */
export const markerMismatch = (marker: string | null, appEnv: string | undefined) => {
  const expected = environmentName(appEnv);
  if (marker === null || marker === expected) return null;
  return newError({
    code: "db:environment:mismatch",
    message: `Refusing: this database is marked "${marker}", but APP_ENV names "${expected}"`,
    meta: { marker, expected },
  });
};

/**
 * Mark the database as `appEnv`'s environment (`local` when unset) when it has
 * no marker; one already naming it is left as it is. A marker naming another
 * environment is never changed: that returns the mismatch error.
 */
export const markEnvironment = async (appEnv: string | undefined, tx?: Tx) => {
  const name = environmentName(appEnv);
  const written = await dbMayFail(
    () => txOrDb(tx).insert(databaseEnvironmentSchema).values({ name }).onConflictDoNothing(),
    "db:environment",
  );
  if (isError(written)) return written;
  const marker = await readMarker(tx);
  if (isError(marker)) return marker;
  if (marker === null) return newError({ code: "db:environment", message: "The marker was not written" });
  return markerMismatch(marker, name) ?? undefined;
};
