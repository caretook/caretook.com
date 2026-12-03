import { PowerSyncDatabase } from "@powersync/web";
import { onTestFinished } from "vitest";

// What a screen reads from the device: every one-off read (`getAll`) and
// live answer (`watch`) of the queries a test names, with their parameters
// and the ids they returned. For tests that a screen reads only what it
// shows (B-313). It sits above the test device's tracking, so `settle`
// still sees the queries.

type Handler = { onResult: (result: unknown) => void; onError?: (error: unknown) => void };
type Watch = (sql: string, params: unknown[], handler: Handler, options: unknown) => unknown;
type GetAll = (sql: string, params?: unknown[]) => Promise<unknown[]>;

export type Read = { sql: string; params: unknown[]; ids: string[] };

/** The SQL with its whitespace collapsed, as `sqlPart` is matched against it. */
const one = (sql: string) => sql.replace(/\s+/g, " ").trim();
const rowIds = (rows: unknown) => ((rows ?? []) as { id: string }[]).map((r) => r.id);

/** One `recordReads` call: its SQL part and the reads it has recorded. */
type Recorder = { sqlPart: string; reads: Read[] };

type Methods = { watch: Watch; getAll: GetAll };

/**
 * The calls recording now. While any is, `PowerSyncDatabase.prototype` has one wrapper per method
 * that hands each read to every recorder whose SQL part it contains, so several calls record at once
 * (a second `vi.spyOn` of a spied method would reuse the spy, and its "real" method would be itself).
 */
const recorders = new Set<Recorder>();
let installed: (() => void) | null = null;

const install = () => {
  const proto = PowerSyncDatabase.prototype as unknown as Methods;
  // The methods as they were (inherited or the prototype's own), put back when the last call ends.
  const own = { watch: Object.hasOwn(proto, "watch"), getAll: Object.hasOwn(proto, "getAll") };
  const realWatch = proto.watch;
  const realGetAll = proto.getAll;
  const matching = (sql: string) => [...recorders].filter(({ sqlPart }) => one(sql).includes(sqlPart));
  proto.watch = function (this: unknown, sql, params, handler, options) {
    const live = matching(sql);
    if (live.length === 0) return realWatch.call(this, sql, params, handler, options);
    const onResult = (result: unknown) => {
      const answer = result as { rows?: { _array?: unknown[] } };
      const ids = rowIds(answer.rows?._array);
      for (const { reads } of live) reads.push({ sql, params, ids });
      handler.onResult(result);
    };
    return realWatch.call(this, sql, params, { ...handler, onResult }, options);
  };
  proto.getAll = async function (this: unknown, sql, params) {
    const result = await realGetAll.call(this, sql, params);
    // PowerSync's own `EXPLAIN` of a watched query (which tables it reads) isn't a read of rows.
    if (!/^EXPLAIN\b/i.test(sql.trim()))
      for (const { reads } of matching(sql)) reads.push({ sql, params: params ?? [], ids: rowIds(result) });
    return result;
  };
  return () => {
    for (const [name, real] of [
      ["watch", realWatch],
      ["getAll", realGetAll],
    ] as const) {
      if (own[name]) Object.assign(proto, { [name]: real });
      else delete (proto as Partial<Methods>)[name];
    }
  };
};

/**
 * Record every read and live answer of a query whose SQL (whitespace collapsed) contains `sqlPart`,
 * until the test ends or `restore` (calls may overlap, each recording only its own part's reads).
 */
export const recordReads = (sqlPart: string): Read[] & { readonly restore: () => void } => {
  const recorder: Recorder = { sqlPart, reads: [] };
  installed ??= install();
  recorders.add(recorder);
  const restore = () => {
    if (!recorders.delete(recorder) || recorders.size > 0) return;
    installed?.();
    installed = null;
  };
  onTestFinished(restore);
  // Not enumerable: the reads compare and spread as a plain array.
  return Object.defineProperty(recorder.reads, "restore", { value: restore }) as Read[] & {
    readonly restore: () => void;
  };
};

/** The note previews' query (`windowDocumentsQuery`; before B-313, `groupDocumentsQuery`). */
export const PREVIEWS_SQL = "AS updates FROM note_document d WHERE d.group_id = ?";
