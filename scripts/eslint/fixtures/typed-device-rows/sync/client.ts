// Stubs of the device's readers (apps/web/app/lib/sync/client.ts and index.ts, and PowerSync's
// reads) for typedDeviceRows.test.mjs.

export interface DBGetUtils {
  getAll<T>(sql: string, parameters?: unknown[]): Promise<T[]>;
  getOptional<T>(sql: string, parameters?: unknown[]): Promise<T | null>;
  get<T>(sql: string, parameters?: unknown[]): Promise<T>;
}

export declare class AbstractPowerSyncDatabase implements DBGetUtils {
  getAll<T>(sql: string, parameters?: unknown[]): Promise<T[]>;
  getOptional<T>(sql: string, parameters?: unknown[]): Promise<T | null>;
  get<T>(sql: string, parameters?: unknown[]): Promise<T>;
  watch(sql: string, parameters?: unknown[]): AsyncIterable<{ rows: unknown[] }>;
}

export type SyncDb = { userId: string; powersync: AbstractPowerSyncDatabase };

export type SqlRunner = {
  execute: (sql: string, params?: unknown[]) => Promise<unknown>;
  getAll: <T>(sql: string, params?: unknown[]) => Promise<T[]>;
};

export type LocalQuery = { sql: string; params: unknown[] };

export declare const useLiveQuery: <T>(sql: string, params: unknown[], initial: T[]) => T[];
export declare const readRows: <T>(db: SyncDb, query: LocalQuery) => Promise<T[]>;
export declare const useLiveRows: <T>(
  sql: string,
  params: unknown[],
  initial: T[],
) => { rows: T[]; fresh: boolean };
export declare const useRememberedQuery: <T>(
  key: { groupId: string; name: string },
  query: LocalQuery,
  initial?: T[],
) => { value: T[] | undefined; fresh: boolean };
