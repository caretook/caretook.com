import type { PaperFindField, ScanRow } from "@caretook/data/domain";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import type { Refusal } from "../core/api";
import type { CarePeriodRow } from "../care-periods/carePeriods.sync";
import type { ConditionRow } from "../profiles/conditions.sync";
import type { SyncDb } from "../sync/index";
import type { Computed } from "../sync/deviceRow";
import type { DeviceRow } from "../sync/schema";
import type { EntryRow } from "../timeline/timeline.sync";
import type { SyncTx } from "../medications/medications.sync";
import type { PaperFindsPlan, PaperGroup } from "./paperFinds";

import { RECORD_USES, recordUndoAddMetadata } from "@caretook/data/domain";
import { timelineEntryContentZSchema } from "@caretook/data/schema";
import { getTableColumns } from "drizzle-orm";
import { sameValue } from "../app-shell/editUndo";
import {
  carePeriodsQuery,
  plannedCarePeriod,
  removeCarePeriod,
  toPeriodSpans,
} from "../care-periods/carePeriods.sync";
import { periodName } from "../care-periods/periodDisplay";
import {
  conditionsQuery,
  HAS_CONDITIONS_MESSAGE,
  plannedCondition,
  removeCondition,
  setNoKnownConditions,
  toConditions,
} from "../profiles/conditions.sync";
import { localTimeZone } from "../core/format";
import { parseJson } from "../core/json";
import { entryProviderRows } from "../providers/providers.sync";
import {
  carePeriods,
  type careRecipients,
  type providers,
  recipientConditions,
  timelineEntries,
  timelineEntryProviders,
  todos,
} from "../sync/schema";
import { plannedTodo, removeTodo } from "../todos/todos.sync";
import { dayKeyIn } from "../timeline/timelineDays";
import {
  fromLocalTimestamp,
  invalid,
  newEntryRow,
  nowTimestamp,
  readIn,
  readRows,
  removeEntry,
  toTimelineEntries,
} from "../timeline/timeline.sync";

// A paper's stay, visits, to-dos and conditions on this device: what the group has beside them, their part of a
// paper's save (inside its one transaction, `savePaper`), and their part of its Undo.

const DAY = 86_400_000;

/** What the group has now that these rows may already be. */
export async function paperGroup(
  db: SyncDb,
  groupId: string,
  finds: readonly Pick<ScanRow<PaperFindField>, "reading">[],
): Promise<PaperGroup> {
  const [recipient] = await readRows<DeviceRow<typeof careRecipients, "time_zone">>(db, {
    sql: "SELECT time_zone FROM care_recipient WHERE group_id = ? LIMIT 1",
    params: [groupId],
  });
  const timeZone = recipient?.time_zone ?? localTimeZone();
  const days = finds.flatMap(({ reading }) => reading.values.when?.slice(0, 10) ?? []).sort();
  // A day more on either side: which day an hour is on is the zone's to say.
  const near = days.length
    ? [Date.parse(days[0]!) - DAY, Date.parse(days.at(-1)!) + 2 * DAY].map((at) => new Date(at).toISOString())
    : null;
  const [periods, events, open, conditions] = await Promise.all([
    readRows<CarePeriodRow>(db, carePeriodsQuery(groupId)),
    near
      ? readRows<EntryRow>(db, {
          sql: `SELECT * FROM timeline_entry WHERE group_id = ? AND kind = 'event' AND deleted_at IS NULL
                AND cancelled_at IS NULL AND occurred_at >= ? AND occurred_at < ? ORDER BY occurred_at, id`,
          params: [groupId, near[0]!, near[1]!],
        })
      : [],
    readRows<DeviceRow<typeof todos, "id" | "title">>(db, {
      sql: `SELECT id, title FROM todo WHERE group_id = ? AND deleted_at IS NULL AND done_at IS NULL
            ORDER BY created_at, id`,
      params: [groupId],
    }),
    readRows<ConditionRow>(db, conditionsQuery(groupId)),
  ]);
  const people = await readRows<
    DeviceRow<typeof timelineEntryProviders, "entry_id"> & DeviceRow<typeof providers, "name">
  >(db, {
    sql: `SELECT l.entry_id, p.name FROM timeline_entry_provider l JOIN provider p ON p.id = l.provider_id
          WHERE l.entry_id IN (SELECT value FROM json_each(?)) AND p.deleted_at IS NULL ORDER BY l.entry_id, l.id`,
    params: [JSON.stringify(events.map(({ id }) => id))],
  });
  return {
    periods: toPeriodSpans(periods).map(({ period, startsAt, endsAt }) => ({
      id: period.id,
      type: period.type,
      label: period.label ?? null,
      placeProviderId: period.placeProviderId ?? null,
      placeDetail: period.placeDetail ?? null,
      startsAt,
      endsAt,
    })),
    events: toTimelineEntries(events).map((event) => ({
      id: event.id,
      title: event.title ?? "",
      day: dayKeyIn(event.occurredAt, event.allDay ? event.timeZone : timeZone),
      people: people.flatMap((one) => (one.entry_id === event.id && one.name ? [one.name] : [])),
    })),
    todos: open.map(({ id, title }) => ({ id, title: title ?? "" })),
    conditions: toConditions(conditions)
      .filter(({ status }) => status === "active")
      .map(({ id, name }) => ({ id, name })),
  };
}

const TABLES = {
  care_period: carePeriods,
  recipient_condition: recipientConditions,
  timeline_entry: timelineEntries,
  todo: todos,
};
type Table = keyof typeof TABLES;

/** What isn't a record's own to change: whose it is, and who wrote it when. */
const NOT_FIELDS = new Set([
  "id",
  "group_id",
  "recipient_id",
  "deleted_at",
  "created_at",
  "updated_at",
  "created_by",
  "updated_by",
]);
/** A record's fields, by the device's own schema: one added to it later is compared too. */
const fieldNames = (table: Table) =>
  Object.values<{ name: string }>(getTableColumns<SQLiteTable>(TABLES[table]))
    .map(({ name }) => name)
    .filter((name) => !NOT_FIELDS.has(name));
/** Yes or no columns: one the device leaves empty comes back from the server as no. */
const FLAGS = new Set(["all_day", "series_detached", "date_only", "claimed"]);
/** Where a deleted row stays in the table, and is no use. */
const SOFT_DELETED = new Set(["timeline_entry", "todo"]);

/** A record a save made: its table, and its fields as written. */
export type Written = { table: Table; id: string; wrote: Record<string, unknown> };

/** A field's value as stored, for comparing: a time by its instant, JSON by value. */
const stored = (key: string, value: unknown): unknown => {
  if (FLAGS.has(key)) return value || 0;
  if (typeof value !== "string") return value;
  if (key.endsWith("_at")) return fromLocalTimestamp(value);
  return key === "details" ? parseJson(value) : value;
};

const fieldsIn = async (tx: Pick<SyncTx, "all">, table: Table, id: string) => {
  const [row] = await readIn<Record<string, unknown>>(tx, {
    sql: `SELECT ${fieldNames(table).join(", ")} FROM ${table} WHERE id = ? AND deleted_at IS NULL`,
    params: [id],
  });
  return row && Object.fromEntries(Object.entries(row).map(([key, value]) => [key, stored(key, value)]));
};

/** A record just written, as it stands in the save's transaction. */
export const written = async (tx: SyncTx, table: Table, id: string): Promise<Written> => {
  const wrote = await fieldsIn(tx, table, id);
  // Without what was written, an Undo couldn't tell a record somebody changed since.
  if (!wrote) throw new Error(`The ${table} just written can't be read`);
  return { table, id, wrote };
};

/** What a save wrote of these rows, for its Undo. */
export type SavedFinds = {
  /** Each row's periods together: the stay, then where they went after it. */
  periods: Written[][];
  conditions: (Written & { entry: string | null })[];
  /** `links`: the event's own links to its contacts. */
  visits: (Written & { links: string[] })[];
  todos: Written[];
  /** "No known conditions" was on record, and the save took it off. */
  noKnown: boolean;
};
export const noFindsSaved = (): SavedFinds => ({
  periods: [],
  conditions: [],
  visits: [],
  todos: [],
  noKnown: false,
});

/** A save's part for these rows, checked by the rules each kind is checked by: `write` runs in its transaction. */
export type PreparedFinds = {
  ok: true;
  /** Before the paper's entry: what it doesn't name. */
  write: (tx: SyncTx) => Promise<void>;
  /** After it: the visits and to-dos it is linked to. */
  writeNext: (tx: SyncTx) => Promise<void>;
  saved: SavedFinds;
};

/** `adding`: the contacts the same save adds, live only once it writes them. */
export async function prepareFinds(
  db: SyncDb,
  groupId: string,
  recipientId: string,
  plan: PaperFindsPlan,
  adding: ReadonlySet<string>,
): Promise<PreparedFinds | (Refusal & { row: number })> {
  const saved = noFindsSaved();
  const periods: { row: number; id: string; write: (tx: SyncTx) => Promise<void> }[] = [];
  for (const { row, content } of plan.periods) {
    const planned = await plannedCarePeriod(db, groupId, content, { adding });
    if (!planned.ok) return { ...planned, row };
    periods.push({ row, id: planned.id, write: planned.write });
  }
  const conditions: Extract<Awaited<ReturnType<typeof plannedCondition>>, { ok: true }>[] = [];
  for (const { row, name } of plan.conditions) {
    const planned = await plannedCondition(db, groupId, { name });
    if (!planned.ok) return { ...planned, row };
    conditions.push(planned);
  }
  const visits: {
    row: ReturnType<typeof newEntryRow>;
    links: Awaited<ReturnType<typeof entryProviderRows>>;
  }[] = [];
  for (const { row, id, content, people } of plan.visits) {
    const parsed = timelineEntryContentZSchema.safeParse({ kind: "event", ...content });
    if (!parsed.success) return { ...(invalid(parsed.error) as Refusal), row };
    visits.push({
      row: newEntryRow(parsed.data, { id, groupId, recipientId, userId: db.userId, now: nowTimestamp() }),
      links: await entryProviderRows(db, groupId, id, people),
    });
  }
  const made: (typeof todos.$inferInsert)[] = [];
  for (const { row, id, title } of plan.todos) {
    const planned = await plannedTodo(db, groupId, { title });
    if (!planned.ok) return { ...planned, row };
    made.push({ ...planned.row, id });
  }
  return {
    ok: true,
    saved,
    write: async (tx) => {
      const byRow = new Map<number, Written[]>();
      for (const { row, id, write } of periods) {
        await write(tx);
        byRow.set(row, [...(byRow.get(row) ?? []), await written(tx, "care_period", id)]);
      }
      saved.periods = [...byRow.values()];
      for (const { id, entry, write } of conditions) {
        const cleared = await write(tx);
        saved.noKnown ||= cleared;
        saved.conditions.push({ ...(await written(tx, "recipient_condition", id)), entry });
      }
    },
    writeNext: async (tx) => {
      for (const { row, links } of visits) {
        await tx.insert(timelineEntries).values(row);
        for (const link of links) await tx.insert(timelineEntryProviders).values(link);
        saved.visits.push({
          ...(await written(tx, "timeline_entry", row.id)),
          links: links.map((link) => link.id),
        });
      }
      for (const row of made) {
        await tx.insert(todos).values(row);
        saved.todos.push(await written(tx, "todo", row.id));
      }
    },
  };
}

/** Whether a record is as the save wrote it, and nothing names it or was written on it but the save's `own` rows. */
export const untouched = async (db: SyncDb, { table, id, wrote }: Written, own: readonly string[] = []) => {
  const now = await fieldsIn(db.drizzle, table, id);
  if (!now || !Object.keys(wrote).every((key) => sameValue(now[key], wrote[key]))) return false;
  const used = await Promise.all(
    RECORD_USES[table].map((use) => {
      const [where = "", column] = use.split(".");
      return db.powersync.getOptional<Computed<{ used: number }>>(
        `SELECT 1 AS used FROM ${where} WHERE ${column} = ? AND id NOT IN (SELECT value FROM json_each(?))
         ${SOFT_DELETED.has(where) ? "AND deleted_at IS NULL" : ""} LIMIT 1`,
        [id, JSON.stringify(own)],
      );
    }),
  );
  return used.every((one) => !one);
};
export const isLive = async (db: SyncDb, { table, id }: Written) => !!(await fieldsIn(db.drizzle, table, id));

/**
 * Undo a save's part for these rows, after the paper's own links are gone: each goes by the delete its kind has, but
 * one somebody changed or used since stays, and its name is returned. The server judges each again at the upload, by what
 * this device hasn't synced (`recordUndoAddMetadata`). A stay and where they went after it are one: with either changed,
 * both stay. Each leaves `saved` as it goes, so an Undo tried again goes on from there.
 */
export async function undoFinds(
  db: SyncDb,
  groupId: string,
  saved: SavedFinds,
): Promise<{ ok: true; left: string[] } | Refusal> {
  const left: string[] = [];
  const nameOf = ({ wrote: { title, name } }: Written) =>
    typeof title === "string" ? title : typeof name === "string" ? name : "";
  for (let one = saved.todos[0]; one; one = saved.todos[0]) {
    if (await untouched(db, one)) {
      const gone = await removeTodo(db, one.id, { metadata: recordUndoAddMetadata() });
      if (!gone.ok) return gone;
    } else if (await isLive(db, one)) left.push(nameOf(one));
    saved.todos.shift();
  }
  for (let one = saved.visits[0]; one; one = saved.visits[0]) {
    // Its own contacts are no use of it: theirs are the links the save made.
    if (await untouched(db, one, one.links)) {
      // Its links to them stay, named on the flag: deleted here, they would be lost from a visit the server keeps.
      const gone = await removeEntry(db, one.id, { metadata: recordUndoAddMetadata(one.links) });
      if (!gone.ok) return gone;
    } else if (await isLive(db, one)) left.push(nameOf(one));
    saved.visits.shift();
  }
  for (let one = saved.conditions[0]; one; one = saved.conditions[0]) {
    if (await untouched(db, one)) {
      const gone = await removeCondition(db, one.id, { metadata: recordUndoAddMetadata() });
      if (!gone.ok) return gone;
      // Its "added" line would tell of a removed condition.
      const said = one.entry ? await removeEntry(db, one.entry, { metadata: recordUndoAddMetadata() }) : gone;
      if (!said.ok) return said;
    } else if (await isLive(db, one)) left.push(nameOf(one));
    saved.conditions.shift();
  }
  if (saved.noKnown) {
    // Refused where a condition is on record by now: then it is right that it isn't said.
    const back = await setNoKnownConditions(db, groupId, true);
    if (!back.ok && back.error !== HAS_CONDITIONS_MESSAGE) return back;
    saved.noKnown = false;
  }
  for (let pair = saved.periods[0]; pair; pair = saved.periods[0]) {
    const [stay] = pair;
    const same = (await Promise.all(pair.map((one) => untouched(db, one)))).every(Boolean);
    if (same)
      for (const one of [...pair].reverse()) {
        const other = pair.find(({ id }) => id !== one.id);
        const gone = await removeCarePeriod(db, one.id, {
          metadata: recordUndoAddMetadata(other ? [other.id] : []),
        });
        if (!gone.ok) return gone;
      }
    else if (stay && (await isLive(db, stay)))
      left.push(periodName({ type: String(stay.wrote.type), label: null }));
    saved.periods.shift();
  }
  return { ok: true, left };
}
