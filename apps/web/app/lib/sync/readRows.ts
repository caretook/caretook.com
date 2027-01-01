import type { SyncDb } from "./index";

// A file of its own, so the group layout and /app's home don't load the timeline's queries and writes.

/** A query of the local database, for `useLiveQuery` and the loaders. */
export type LocalQuery = { sql: string; params: unknown[] };

/** A local query's rows, once. */
export const readRows = <T>(db: SyncDb, query: LocalQuery) => db.powersync.getAll<T>(query.sql, query.params);
