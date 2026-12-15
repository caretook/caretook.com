import type { FileStore } from "../files/fileStore";
import type { SeedEnv, SeedRefusal } from "./seeds/guard";

import { like, sql } from "drizzle-orm";
import { getDbConfig } from "../config";
import { isError, newError } from "../errors";
import { fileStore } from "../files/fileStore";
import { logError } from "../logging";
import { dbMayFail, getDb } from "./client";
import { readMarker } from "./environmentMarker";
import { APP_APPEND_ONLY_TABLES } from "./roles/rolesSql";
import { recipientDocumentSchema, storedFileRemovalSchema, userSchema } from "./schema";
import { seed } from "./seeds";
import { SEEDED_DOMAIN } from "./seeds/accounts";
import { seedRefusal } from "./seeds/guard";

// Reseed staging from scratch (B-449): empty it, then run the fictional seed.
//
// Unlike `clear` (local only), this never drops anything: it deletes rows, as
// the app role can, so the tables, roles, grants and publication stay, and
// PowerSync replicates each delete and devices empty themselves.
//
// What stays: real sign-ins. Every account whose address isn't `@example.com`
// keeps its user row (with its staff role), its accounts and its sessions.
// Everything those accounts made (groups, entries, connector and Google
// links) goes, and the seed then makes each an owner of every seeded group
// (`seeds/realOwners.ts`).

/**
 * Tables the wipe leaves alone: sign-ins and their second factors (seeded
 * users are deleted from them afterwards), the signing keys, and
 * configuration that isn't care data (staff settings such as the email
 * allowlist, bounced addresses, the OAuth resource), and the database's
 * environment marker. The append-only tables (`APP_APPEND_ONLY_TABLES`, the audit
 * log) stay too: the app role can't delete from them. Every other table in
 * the public schema is emptied, so a table a later migration adds is wiped
 * without an edit here.
 */
export const KEPT_TABLES: readonly string[] = [
  "user",
  "account",
  "session",
  "jwks",
  "two_factor",
  "app_setting",
  "email_suppression",
  "oauth_resource",
  "database_environment",
];

export type ResetRefusal = SeedRefusal | "db:reset:notStaging";

/**
 * Why the reset must not run here, or null when it may: only with
 * `APP_ENV=staging`, and only when the seed that follows would run (a secret
 * `SEED_USER_PASSWORD`), so a refusal never leaves staging empty.
 */
export const resetRefusal = (env: SeedEnv): ResetRefusal | null =>
  env.APP_ENV?.trim() === "staging" ? seedRefusal(env) : "db:reset:notStaging";

/**
 * The tables the wipe empties, of the public schema's `tables`: all but
 * `KEPT_TABLES` and `APP_APPEND_ONLY_TABLES`.
 */
export const wipedTables = (tables: readonly string[]): string[] =>
  tables.filter((name) => !KEPT_TABLES.includes(name) && !APP_APPEND_ONLY_TABLES.includes(name));

type Reference = { child: string; parent: string };

/**
 * `tables` ordered so each comes before every table it references: deleting
 * in this order never breaks a foreign key. A table's reference to itself is
 * fine (one statement); null when tables reference each other in a cycle.
 */
export const deleteOrder = (tables: string[], references: Reference[]): string[] | null => {
  const left = new Set(tables);
  const order: string[] = [];
  while (left.size) {
    const free = [...left].filter(
      (table) => !references.some((r) => r.parent === table && r.child !== table && left.has(r.child)),
    );
    if (!free.length) return null;
    for (const table of free.sort()) {
      left.delete(table);
      order.push(table);
    }
  }
  return order;
};

const refuse = async () => {
  const marker = await readMarker();
  if (isError(marker)) return marker;
  const refusal = resetRefusal({ ...process.env, marker, DATABASE_URL: getDbConfig().url });
  return refusal ? newError({ code: refusal }) : null;
};

/**
 * Empty staging, keeping real sign-ins (above), in one transaction. Returns
 * the tables it emptied and how many seeded users it removed.
 */
export const wipeStaging = async () => {
  const refusal = await refuse();
  if (refusal) return refusal;

  return dbMayFail(
    () =>
      getDb().transaction(async (tx) => {
        // A whole table's delete may outlast the app role's own timeouts.
        await tx.execute(
          sql`SELECT set_config('statement_timeout', '10min', true), set_config('lock_timeout', '1min', true)`,
        );
        const { rows: tableRows } = await tx.execute<{ name: string }>(
          sql`SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public'`,
        );
        const { rows: references } = await tx.execute<Reference>(sql`
          SELECT child.relname AS child, parent.relname AS parent
          FROM pg_constraint c
          JOIN pg_class child ON child.oid = c.conrelid
          JOIN pg_class parent ON parent.oid = c.confrelid
          JOIN pg_namespace n ON n.oid = child.relnamespace
          WHERE c.contype = 'f' AND n.nspname = 'public'`);

        const tables = deleteOrder(wipedTables(tableRows.map((t) => t.name)), references);
        if (!tables) throw newError({ code: "db:reset:cycle" });
        for (const table of tables) await tx.execute(sql`DELETE FROM ${sql.identifier(table)}`);

        // Their accounts and sessions go with them (ON DELETE CASCADE).
        const users = await tx
          .delete(userSchema)
          .where(like(userSchema.email, `%${SEEDED_DOMAIN}`))
          .returning({ id: userSchema.id });
        return { tables, seededUsers: users.length };
      }),
    "db:reset",
  );
};

/**
 * Remove every stored object from `store` at once, before the wipe deletes
 * the rows naming them: each document's file and preview, and the objects
 * already queued for removal (the wipe empties that queue too). Not through
 * the daily purge: the reseed stores the sample files again under the same
 * fixed keys, which a later purge of the old keys would delete. An object
 * that fails to go is logged by its key and the rest go on. With objects to
 * remove and no store it refuses, so the wipe never orphans them. Returns
 * how many went, or the error.
 */
export const removeStoredFiles = async (store: FileStore | null) => {
  const keys = await dbMayFail(async () => {
    const db = getDb();
    const documents = await db
      .select({ fileKey: recipientDocumentSchema.fileKey, previewKey: recipientDocumentSchema.previewKey })
      .from(recipientDocumentSchema);
    const queued = await db.select({ key: storedFileRemovalSchema.storageKey }).from(storedFileRemovalSchema);
    const all = [...documents.flatMap((r) => [r.fileKey, r.previewKey]), ...queued.map((r) => r.key)];
    return [...new Set(all.filter((key) => key !== null))];
  }, "db:reset");
  if (isError(keys)) return keys;
  if (!keys.length) return 0;
  if (!store) return newError({ code: "db:reset:noFileStore" });
  let removed = 0;
  for (const key of keys) {
    try {
      await store.remove(key);
      removed++;
    } catch (error) {
      logError("reset: a stored object wasn't removed", error, { recordId: key });
    }
  }
  return removed;
};

/** Wipe staging, then seed it again. Refuses anywhere but staging. */
export const resetStaging = async (store: FileStore | null = fileStore()) => {
  const refusal = await refuse();
  if (refusal) return refusal;
  const removed = await removeStoredFiles(store);
  if (isError(removed)) return removed;
  if (removed) console.log(`Removed ${removed} stored object(s)`);
  const wiped = await wipeStaging();
  if (isError(wiped)) return wiped;
  console.log(`Emptied ${wiped.tables.length} table(s) and removed ${wiped.seededUsers} seeded user(s)`);
  return seed();
};
