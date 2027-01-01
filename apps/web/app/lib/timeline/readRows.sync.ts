import type { SyncDb } from "../sync/index";
import type { LocalQuery } from "./timeline.sync";

// A file of its own, so the group layout doesn't load the timeline's queries and writes on every group page.

/** A local query's rows, once. */
export const readRows = <T>(db: SyncDb, query: LocalQuery) => db.powersync.getAll<T>(query.sql, query.params);
