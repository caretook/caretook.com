import type { SyncDb } from "../sync/index";
import type { LocalQuery } from "./timeline.sync";

// A file of its own, so the group layout and /app's home don't load the timeline's queries and writes.

/** A local query's rows, once. */
export const readRows = <T>(db: SyncDb, query: LocalQuery) => db.powersync.getAll<T>(query.sql, query.params);
