import type { FileStore } from "../files/fileStore";
import type { SeedEnv, SeedRefusal } from "./seeds/guard";

import { and, getTableName, inArray, like, ne, notInArray, sql } from "drizzle-orm";
import { SYSTEM_USER } from "../constants";
import { STAFF_ROLE_NAMES } from "../constants/roles";
import { getDbConfig } from "../config";
import { isError, newError } from "../errors";
import { fileStore } from "../files/fileStore";
import { logError } from "../logging";
import { isDemoEnv } from "../utils/deployedEnvs";
import type { Tx } from "./types";
import { dbMayFail, getDb } from "./client";
import { deleteOrder, references } from "./deleteOrder";
import { readMarker } from "./environmentMarker";
import { APP_APPEND_ONLY_TABLES } from "./roles/rolesSql";
import { problemReportSchema, recipientDocumentSchema, storedFileRemovalSchema, userSchema } from "./schema";
import { seed } from "./seeds";
import { SEEDED_DOMAIN } from "./seeds/accounts";
import { seedRefusal } from "./seeds/guard";

// Reseed staging or the demo from scratch (B-449): empty it, then run the fictional seed.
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
//
// On the demo (`APP_ENV=demo`) visitors sign in with real addresses, so only
// staff accounts (a user with a staff role) stay; every other user goes, with
// its accounts and sessions. The demo's seed makes no kept account an owner.
// The problem reports visitors sent stay (B-2599): they move to one account
// that stands for every removed sender, so none keeps a link to who sent it.
// One whose sender said they may be emailed keeps their address (`keptEmail`);
// any other keeps none. Staff's own devices stay too, so their notifications
// go on.

/**
 * Tables the wipe leaves alone: sign-ins and their second factors (seeded
 * users are deleted from them afterwards), each account's public profile
 * (it goes with its account, by the cascade), the signing keys, and
 * configuration that isn't care data (staff settings such as the email
 * allowlist, bounced addresses, the OAuth resource), and the database's
 * environment marker. The append-only tables (`APP_APPEND_ONLY_TABLES`, the audit
 * log) stay too: the app role can't delete from them. Every other table in
 * the public schema is emptied, so a table a later migration adds is wiped
 * without an edit here.
 */
export const KEPT_TABLES: readonly string[] = [
  "user",
  "public_profile",
  "account",
  "session",
  "jwks",
  "two_factor",
  "passkey",
  "app_setting",
  "email_suppression",
  "oauth_resource",
  "database_environment",
];

/**
 * Also left alone on the demo: the problem reports visitors sent us, and the
 * devices staff turned notifications on for (or a reset would quietly end
 * them). Staging's are wiped.
 */
const DEMO_KEPT_TABLES: readonly string[] = ["problem_report", "push_subscription"];

/**
 * The account the demo's kept problem reports belong to once their senders
 * are gone. It has no sign-in, and no mail can reach its address.
 */
export const REMOVED_SENDER = {
  id: "00000000-0000-4000-8000-000000002599",
  email: "removed-visitor@demo.invalid",
  name: "Removed demo visitor",
} as const;

export type ResetRefusal = SeedRefusal | "db:reset:notStaging";

/** The environments a reset may wipe. */
export const RESET_ENVS = ["staging", "demo"] as const;
export type ResetEnv = (typeof RESET_ENVS)[number];

const resetEnvOf = (appEnv: string | undefined): ResetEnv | null =>
  RESET_ENVS.find((env) => env === appEnv?.trim()) ?? null;

/**
 * Why the reset must not run here, or null when it may: only with
 * `APP_ENV=staging` or `demo`, and only when the seed that follows would run
 * (a secret `SEED_USER_PASSWORD`), so a refusal never leaves it empty.
 */
export const resetRefusal = (env: SeedEnv): ResetRefusal | null =>
  resetEnvOf(env.APP_ENV) ? seedRefusal(env) : "db:reset:notStaging";

/**
 * The tables the wipe empties, of the public schema's `tables`: all but
 * `KEPT_TABLES` and `APP_APPEND_ONLY_TABLES`, and on the demo `DEMO_KEPT_TABLES`.
 */
export const wipedTables = (tables: readonly string[], { demo }: { demo: boolean }): string[] => {
  const kept = [...KEPT_TABLES, ...APP_APPEND_ONLY_TABLES, ...(demo ? DEMO_KEPT_TABLES : [])];
  return tables.filter((name) => !kept.includes(name));
};

const refuse = async () => {
  const marker = await readMarker();
  if (isError(marker)) return marker;
  const refusal = resetRefusal({ ...process.env, marker, DATABASE_URL: getDbConfig().url });
  return refusal ? newError({ code: refusal }) : null;
};

/**
 * Delete every row of `table` in `tx`, returning the stored-object keys the
 * deleted rows named: each document's file and preview, and the objects
 * queued for removal. Read from the delete itself, so a document that commits
 * before it is counted, and one that commits after it keeps its row.
 */
const deleteRows = async (tx: Tx, table: string): Promise<(string | null)[]> => {
  if (table === getTableName(recipientDocumentSchema)) {
    const rows = await tx.delete(recipientDocumentSchema).returning({
      fileKey: recipientDocumentSchema.fileKey,
      previewKey: recipientDocumentSchema.previewKey,
    });
    return rows.flatMap((r) => [r.fileKey, r.previewKey]);
  }
  if (table === getTableName(storedFileRemovalSchema)) {
    const rows = await tx
      .delete(storedFileRemovalSchema)
      .returning({ key: storedFileRemovalSchema.storageKey });
    return rows.map((r) => r.key);
  }
  await tx.execute(sql`DELETE FROM ${sql.identifier(table)}`);
  return [];
};

/** The demo's accounts a reset removes: everyone but staff and `REMOVED_SENDER`. */
const demoVisitors = () =>
  and(notInArray(userSchema.role, [...STAFF_ROLE_NAMES]), ne(userSchema.id, REMOVED_SENDER.id));

/**
 * Move the problem reports of the demo's visitors to `REMOVED_SENDER`, so
 * deleting the visitors (a report goes with its sender) leaves them; one
 * whose sender may be emailed keeps the sender's address. Locks
 * the visitors first: a report being sent meanwhile is either moved too or
 * refused, never stored and then deleted.
 */
const keepVisitorReports = async (tx: Tx) => {
  const visitors = await tx
    .select({ id: userSchema.id })
    .from(userSchema)
    .where(demoVisitors())
    .for("update");
  if (!visitors.length) return;
  const audits = { createdBy: SYSTEM_USER.id, updatedBy: SYSTEM_USER.id };
  await tx
    .insert(userSchema)
    .values({ ...REMOVED_SENDER, ...audits })
    .onConflictDoNothing({ target: userSchema.id });
  await tx
    .update(problemReportSchema)
    // Its dates stay: they say when it was sent and last changed.
    .set({
      userId: REMOVED_SENDER.id,
      // Read from the row as it was, so from the sender's own account.
      keptEmail: sql`CASE WHEN ${problemReportSchema.mayEmail} THEN (SELECT ${userSchema.email} FROM ${userSchema} WHERE ${userSchema.id} = ${problemReportSchema.userId}) END`,
      ...audits,
      updatedAt: sql`${problemReportSchema.updatedAt}`,
    })
    .where(
      inArray(
        problemReportSchema.userId,
        tx.select({ id: userSchema.id }).from(userSchema).where(demoVisitors()),
      ),
    );
};

/**
 * Empty staging or the demo in one transaction, keeping staging's real
 * sign-ins, or the demo's staff and its problem reports (above). The stored objects its deleted rows
 * named go from `store` after it commits (`removeStoredFiles`); with such
 * objects and no store it refuses and rolls back, so the wipe never orphans
 * them. Returns the tables it emptied, how many users it removed and how
 * many objects went.
 */
export const wipeStaging = async (store: FileStore | null) => {
  const refusal = await refuse();
  if (refusal) return refusal;
  const demo = isDemoEnv(process.env.APP_ENV);

  const wiped = await dbMayFail(
    () =>
      getDb().transaction(async (tx) => {
        // A whole table's delete may outlast the app role's own timeouts.
        await tx.execute(
          sql`SELECT set_config('statement_timeout', '10min', true), set_config('lock_timeout', '1min', true)`,
        );
        const { rows: tableRows } = await tx.execute<{ name: string }>(
          sql`SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public'`,
        );
        const tables = deleteOrder(
          wipedTables(
            tableRows.map((t) => t.name),
            { demo },
          ),
          await references(tx),
        );
        if (!tables) throw newError({ code: "db:reset:cycle" });
        const keys = new Set<string>();
        for (const table of tables)
          for (const key of await deleteRows(tx, table)) if (key !== null) keys.add(key);
        if (keys.size && !store) throw newError({ code: "db:reset:noFileStore" });

        if (demo) await keepVisitorReports(tx);
        // Their accounts and sessions go with them (ON DELETE CASCADE).
        const users = await tx
          .delete(userSchema)
          .where(demo ? demoVisitors() : like(userSchema.email, `%${SEEDED_DOMAIN}`))
          .returning({ id: userSchema.id });
        return { tables, removedUsers: users.length, keys: [...keys] };
      }),
    "db:reset",
  );
  if (isError(wiped)) return wiped;
  const { keys, ...rest } = wiped;
  return { ...rest, removedObjects: store ? await removeStoredFiles(store, keys) : 0 };
};

/**
 * Remove the wiped rows' stored objects from `store`, after the wipe commits:
 * not through the daily purge, as the reseed stores the sample files again
 * under the same fixed keys, which a later purge of the old keys would
 * delete. An object that fails to go is logged by its key and the rest go
 * on. Returns how many went.
 */
export const removeStoredFiles = async (store: FileStore, keys: readonly string[]) => {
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

/**
 * Wipe staging or the demo, then seed it again. Refuses anywhere else.
 * Returns the environment it reset.
 */
export const resetStaging = async (store: FileStore | null = fileStore()) => {
  const refusal = await refuse();
  if (refusal) return refusal;
  const env = resetEnvOf(process.env.APP_ENV)!;
  const wiped = await wipeStaging(store);
  if (isError(wiped)) return wiped;
  console.log(`Emptied ${wiped.tables.length} table(s) and removed ${wiped.removedUsers} user(s)`);
  if (wiped.removedObjects) console.log(`Removed ${wiped.removedObjects} stored object(s)`);
  const seeded = await seed();
  return isError(seeded) ? seeded : { env };
};
