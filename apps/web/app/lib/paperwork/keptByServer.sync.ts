import type { UndoStays } from "../medications/undoStays";
import type { Computed } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { SavedPaper } from "./savePaper.sync";

import { scan } from "@caretook/data/i18n";
import { periodName } from "../care-periods/periodDisplay";
import { textOf } from "../i18n/text";
import { parseJson } from "../core/json";

// What the server kept of a paper's save after this device's Undo deleted it: a member changed or used it, and
// this device hadn't synced that yet. The server then leaves the record, and the next sync brings it back here.

const TABLES = ["medication", "provider", "timeline_entry", "todo", "recipient_condition", "care_period"];
type Row = Computed<{ id: string; name: string | null; kind: string | null; details: string | null }>;

/** The records a save made that its Undo takes back, by id: taken before the Undo, which empties `saved` as it goes. */
export const madeBy = ({ paper, medications, doses, contacts, finds }: SavedPaper): string[] =>
  [
    paper ? [paper] : [],
    medications,
    doses,
    contacts.ids.map((id) => ({ id })),
    ...finds.periods,
    finds.conditions,
    finds.visits,
    finds.todos,
  ].flatMap((some: readonly { id: string }[]) => some.map(({ id }) => id));

/** Those of `ids` that are live on this device, by table. */
const liveOf = async (db: SyncDb, ids: readonly string[]) => {
  const named: Record<string, string> = {
    timeline_entry: "title AS name, kind, details",
    todo: "title AS name, NULL AS kind, NULL AS details",
    care_period: "label AS name, type AS kind, NULL AS details",
  };
  const rows = await Promise.all(
    TABLES.map((table) =>
      db.powersync.getAll<Row>(
        `SELECT id, ${named[table] ?? "name, NULL AS kind, NULL AS details"} FROM ${table}
         WHERE deleted_at IS NULL AND id IN (SELECT value FROM json_each(?)) ORDER BY id`,
        [JSON.stringify(ids)],
      ),
    ),
  );
  return new Map(TABLES.map((table, at) => [table, rows[at] ?? []]));
};

const namesOf = async (db: SyncDb, live: Map<string, Row[]>): Promise<UndoStays> => {
  const t = textOf(scan);
  const of = (table: string) => live.get(table) ?? [];
  const plain = (table: string) => of(table).flatMap(({ name }) => (name ? [name] : []));
  const medications = plain("medication");
  const entries = of("timeline_entry");
  const given = entries.flatMap(({ kind, details }) =>
    kind === "dose" ? [(parseJson(details) as { medicationId?: string } | null)?.medicationId ?? ""] : [],
  );
  const doses = await db.powersync.getAll<Computed<{ name: string | null }>>(
    "SELECT DISTINCT name FROM medication WHERE id IN (SELECT value FROM json_each(?)) ORDER BY name",
    [JSON.stringify(given)],
  );
  return {
    medications,
    contacts: plain("provider"),
    medTimes: [],
    tags: [],
    others: [
      ...entries.flatMap(({ kind, name }) =>
        kind === "dose" ? [] : [name || (kind === "paperwork" ? t("undoStays.paper") : "")],
      ),
      ...doses.flatMap(({ name }) =>
        name && !medications.includes(name) ? [t("undoStays.dose", { name })] : [],
      ),
      ...plain("todo"),
      ...plain("recipient_condition"),
      // A stay and where they went after it are one: said once, as the Undo says it.
      ...of("care_period")
        .slice(0, 1)
        .map(({ kind }) => periodName({ type: String(kind), label: null })),
    ].filter(Boolean),
  };
};

/**
 * Call `onKept` once, with the names of what the server kept of the records `made` (`madeBy`) that the Undo just done
 * deleted here. It listens until this device's changes are sent and a sync has come in after them, so with no
 * connection it waits for one; closing the database, or the app, ends it. What stayed at the Undo itself was said
 * then, and a change the server refused is Changes not saved's to say. Resolves once it listens, to the way to stop.
 */
export const watchKept = async (
  db: SyncDb,
  made: readonly string[],
  onKept: (stays: UndoStays) => void,
): Promise<() => void> => {
  const stayed = new Set([...(await liveOf(db, made)).values()].flat().map(({ id }) => id));
  const gone = made.filter((id) => !stayed.has(id));
  const ending = new AbortController();
  const stop = () => ending.abort();
  if (!gone.length) return stop;
  /** When the queue was first seen empty: a sync after it has the server's word on every one of them. */
  let sentAt: number | null = null;
  const look = async () => {
    if (ending.signal.aborted) return;
    const waits = await db.powersync.getOptional<Computed<{ id: number }>>("SELECT id FROM ps_crud LIMIT 1");
    // Another of this device's changes on its way: no sync comes in before it is sent.
    if (waits) return void (sentAt = null);
    // Read before the rows: a sync that lands after them is looked at by its own turn.
    const synced = db.powersync.currentStatus.lastSyncedAt?.getTime() ?? 0;
    const refused = await db.powersync.getAll<Computed<{ row_id: string }>>(
      "SELECT row_id FROM unsaved_change WHERE row_id IN (SELECT value FROM json_each(?)) ORDER BY row_id",
      [JSON.stringify(gone)],
    );
    const live = await liveOf(
      db,
      gone.filter((id) => !refused.some((one) => one.row_id === id)),
    );
    if (ending.signal.aborted) return;
    if ([...live.values()].some((rows) => rows.length)) {
      stop();
      return onKept(await namesOf(db, live));
    }
    if (sentAt !== null && synced > sentAt) stop();
    sentAt ??= Date.now();
  };
  const looks = () => {
    look().catch((error: unknown) => {
      if (!ending.signal.aborted) console.warn("Couldn't look for what an Undo left", error);
    });
  };
  const unlisten = db.powersync.registerListener({ closing: stop, statusChanged: looks });
  ending.signal.addEventListener("abort", unlisten);
  db.powersync.onChange({ onChange: looks }, { tables: TABLES, signal: ending.signal });
  return stop;
};
