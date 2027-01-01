import type {
  TimelineEntryContent,
  TimelineEntryDetails,
  TimelineEntryKind,
  TimelineEntryUpdateInput,
  VitalReading,
} from "@caretook/data/schema";
import type { ActionResult, Refusal, SchemaFailure } from "../core/api";
import type { GroupRow } from "../care-groups/myGroups.sync";
import type { GroupMember, LatestVital, TimelineEntry } from "../core/rpc";
import type { Filled, Loose } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { LocalQuery } from "../sync/readRows";
import type { DeviceRow, careGroupMembers, medications, users } from "../sync/schema";
import type { KeptName } from "./entryMemberNames.sync";

import { WRITERS, isLoggerRole } from "@caretook/data/permissions";
import {
  isKnownReading,
  isSymptomDetails,
  symptomTypeId,
  timelineEntryContentZSchema,
  timelineEntryUpdateZSchema,
} from "@caretook/data/schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import { myGroupsQuery, toMyGroup } from "../care-groups/myGroups.sync";
import { historyCutoff } from "../appointments/upcoming";
import { invalid as invalidAs } from "../core/api";
import { parseJson } from "../core/json";
import { changedColumns } from "../core/changedColumns";
import { blankNames, restoreNames, typedNames } from "./entryMemberNames.sync";
import { addSymptomTypeIn } from "./symptomTypes.sync";
import { isTimelineKind, TIMELINE_KINDS } from "./timelineFilters";
import { flaggedUpdate } from "../sync/flaggedUpdate";
import { readRows } from "../sync/readRows";
import { noteUpdates, timelineEntries } from "../sync/schema";
import { fromLocalTimestamp, toLocalTimestamp } from "./timestamps.sync";
import {
  DEVICE_FUTURE_SKEW_MS,
  ENTRY_PLACE_FILL_METADATA,
  FUTURE_DATE_MESSAGE,
  FUTURE_KINDS,
  canChangeEntry,
  canLogEntry,
  isTooFarAhead,
  scrubEntryDetails,
  scrubbedColumns,
} from "@caretook/data/domain";

// Local reads and writes for the timeline screens. Reads are plain SQL for
// `useLiveQuery`; rows map to the same shapes the oRPC API returns, so the
// display components don't know where data came from.
//
// Writes land in local SQLite at once and queue for upload (sync.upload),
// where the services validate them again.

// The /app frame, the group layout and /app's home import these files and not this one. budget.json keeps it out
// of the first two; nothing checks the home.
export type { GroupRow } from "../care-groups/myGroups.sync";
export { myGroupQuery, myGroupsQuery, toMyGroup } from "../care-groups/myGroups.sync";
export type { LocalQuery } from "../sync/readRows";
export { readRows } from "../sync/readRows";
export { fromLocalTimestamp, toLocalTimestamp } from "./timestamps.sync";

/** The roles that change setup and anyone's data (the shared `WRITERS`). */
export const WRITER_ROLES: readonly string[] = WRITERS;

export const nowTimestamp = () => toLocalTimestamp(new Date());

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

/** A whole timeline entry row. The optional columns are missing in rows from before they synced. */
export type EntryRow = Loose<
  DeviceRow<typeof timelineEntries>,
  // Appointments and reminders.
  | "ends_at"
  | "all_day"
  | "place"
  | "cancelled_at"
  | "cancelled_by"
  | "cancel_reason"
  | "rescheduled_to"
  // Written through a member's AI assistant (connectors).
  | "via"
  // A repeating series' visit.
  | "series_id"
  | "series_day"
  | "series_detached"
  // A symptom's catalog row.
  | "symptom_type_id"
>;

/** A local row's times as `TimelineEntry` has them (start, zone, end, all day), or null without a start. */
const toEntryTimes = (row: Pick<EntryRow, "occurred_at" | "time_zone" | "ends_at" | "all_day">) =>
  row.occurred_at
    ? {
        occurredAt: fromLocalTimestamp(row.occurred_at),
        timeZone: row.time_zone ?? "UTC",
        endsAt: row.ends_at ? fromLocalTimestamp(row.ends_at) : null,
        allDay: row.all_day === 1,
      }
    : null;

/**
 * A local row in the API's TimelineEntry shape, or null for a row this
 * build can't show (a kind from a newer app version, a half-synced row).
 */
export const toTimelineEntry = (row: EntryRow): TimelineEntry | null => {
  const times = toEntryTimes(row);
  if (!isTimelineKind(row.kind) || !times || !row.group_id) return null;
  return {
    id: row.id,
    groupId: row.group_id,
    recipientId: row.recipient_id ?? "",
    kind: row.kind,
    ...times,
    title: row.title,
    body: row.body,
    details: parseJson(row.details) as TimelineEntryDetails | null,
    deletedAt: row.deleted_at ? fromLocalTimestamp(row.deleted_at) : null,
    createdAt: row.created_at ? fromLocalTimestamp(row.created_at) : "",
    updatedAt: row.updated_at ? fromLocalTimestamp(row.updated_at) : "",
    createdBy: row.created_by ?? "",
    updatedBy: row.updated_by ?? "",
    place: row.place ?? null,
    cancelledAt: row.cancelled_at ? fromLocalTimestamp(row.cancelled_at) : null,
    cancelledBy: row.cancelled_by ?? null,
    cancelReason: row.cancel_reason ?? null,
    rescheduledTo: row.rescheduled_to ?? null,
    via: row.via ?? null,
    seriesId: row.series_id ?? null,
    seriesDay: row.series_day ?? null,
    seriesDetached: row.series_detached === 1,
    symptomTypeId: row.symptom_type_id ?? null,
  };
};

export const toTimelineEntries = (rows: EntryRow[]) =>
  rows.map(toTimelineEntry).filter((e): e is TimelineEntry => e !== null);

// ---------------------------------------------------------------------------
// Queries: { sql, params } pairs for useLiveQuery and loaders.
// ---------------------------------------------------------------------------

/**
 * A condition on an entry's id (`timeline_entry.id`) that the windows AND in:
 * the timeline's search (`entryMatchCondition` in `./search`, or one that
 * matches nothing while the index is preparing).
 */
export type EntryCondition = { sql: string; params: unknown[] };

/** The timeline's filters, as the queries take them (`TimelineFilters` in `lib/timeline/timelineFilters.ts`). */
export type EntryFilters = {
  kind: TimelineEntryKind | null;
  author: string | null;
  /** Only the entries this condition holds for (the search); none means every entry. */
  match?: EntryCondition | null;
  /** Only entries with a reading of this vital type (`?vital=`, under the vital kind); none means every entry. */
  vital?: string | null;
  /**
   * Only symptoms of any of these catalog rows (`?symptom=`, under the symptom
   * kind), by the stored `symptom_type_id`; none or empty means every entry.
   */
  symptoms?: readonly string[] | null;
  /**
   * Only entries carrying this tag (`?tag=`), by a `record_tag`
   * subquery; ANDed with `match`, never in place of it. None means every entry.
   */
  tag?: string | null;
  /**
   * Only the entries this condition holds for (the timeline's filter choices,
   * `choicesCondition` in `./timelineFilterQuery.sync`), ANDed like `match`; none
   * means every entry.
   */
  narrow?: EntryCondition | null;
};

/** An entry carrying one tag: its `record_tag` link (the tag's group is the entry's). */
const TAGGED_SQL =
  "timeline_entry.id IN (SELECT l.entry_id FROM record_tag l WHERE l.tag_id = ? AND l.group_id = timeline_entry.group_id)";

/**
 * The kinds the timeline shows, as SQL (`TIMELINE_KINDS`). The timeline's
 * window leaves the other kinds out here, not after loading, so a day of
 * doses never shortens a page.
 */
export const SHOWN_KINDS_SQL = `kind IN (${TIMELINE_KINDS.map((k) => `'${k}'`).join(", ")})`;

/** An entry with a reading of one vital type (`details.readings[].type`). */
const VITAL_TYPE_SQL =
  "EXISTS (SELECT 1 FROM json_each(details, '$.readings') r WHERE json_extract(r.value, '$.type') = ?)";

/**
 * The kinds the history holds back until they've started: the future kinds
 * (events) and notes, so a note stored ahead before notes became past-only
 * stays out of the timeline until its time comes.
 */
export const HISTORY_ENDS_SQL = `kind IN (${[...new Set(["note", ...FUTURE_KINDS])].map((k) => `'${k}'`).join(", ")})`;

/** The conditions every window shares: one group, live entries, the kind, author, vital-type, symptom-type and tag filters, the search, the filter choices. */
const filterConditions = (groupId: string, filters: EntryFilters, kinds: readonly string[] | null) => {
  const conditions = ["group_id = ?", "deleted_at IS NULL"];
  const params: unknown[] = [groupId];
  if (filters.kind) {
    conditions.push("kind = ?");
    params.push(filters.kind);
  }
  if (kinds) {
    conditions.push(`kind IN (${kinds.map(() => "?").join(", ")})`);
    params.push(...kinds);
  } else if (!filters.kind) {
    conditions.push(SHOWN_KINDS_SQL);
  }
  if (filters.author) {
    conditions.push("created_by = ?");
    params.push(filters.author);
  }
  if (filters.vital) {
    conditions.push(VITAL_TYPE_SQL);
    params.push(filters.vital);
  }
  if (filters.symptoms?.length) {
    // The stored pointer only: SQLite can't derive a name's key or id, and a filter after loading would short a page.
    conditions.push(`symptom_type_id IN (${filters.symptoms.map(() => "?").join(", ")})`);
    params.push(...filters.symptoms);
  }
  if (filters.tag) {
    conditions.push(TAGGED_SQL);
    params.push(filters.tag);
  }
  if (filters.match) {
    conditions.push(`(${filters.match.sql})`);
    params.push(...filters.match.params);
  }
  if (filters.narrow) {
    conditions.push(`(${filters.narrow.sql})`);
    params.push(...filters.narrow.params);
  }
  return { conditions, params };
};

/**
 * The timeline's window: one group's live entries under the filters, newest
 * first, as the tail of a `SELECT … FROM timeline_entry`. `historyWindow`
 * adds the history's end to it (the timeline reads `historyQuery` and
 * `timelineLinksQuery`, so the "with …" lines always cover exactly the
 * listed entries). It asks for one row more than `limit`, so
 * the screen knows whether there are older entries.
 */
export const entryWindow = (groupId: string, filters: EntryFilters, limit: number): LocalQuery => {
  const { conditions, params } = filterConditions(groupId, filters, null);
  return {
    sql: `FROM timeline_entry WHERE ${conditions.join(" AND ")} ORDER BY occurred_at DESC, id DESC LIMIT ?`,
    params: [...params, limit + 1],
  };
};

/**
 * The timeline's history: `entryWindow` ending at `cutoff` (`historyCutoff`
 * in `lib/appointments/upcoming`, from a once-a-minute clock). Notes and events count
 * once they've started (a stored future note waits for its time); other kinds always do (they can't be in the future
 * beyond a few minutes of skew, and a vital saved "now" must show at once).
 * Newest first, one row more than `limit`, so paging counts past items only.
 * `before` is a jump's exclusive upper bound (`jumpBound`): the window then
 * starts at the newest entry before it.
 */
export const historyWindow = (
  groupId: string,
  filters: EntryFilters,
  limit: number,
  cutoff: string,
  before?: string | null,
): LocalQuery => {
  const { conditions, params } = filterConditions(groupId, filters, null);
  conditions.push(`(NOT ${HISTORY_ENDS_SQL} OR occurred_at <= ?)`);
  params.push(toLocalTimestamp(cutoff));
  if (before) {
    conditions.push("occurred_at < ?");
    params.push(toLocalTimestamp(before));
  }
  return {
    sql: `FROM timeline_entry WHERE ${conditions.join(" AND ")} ORDER BY occurred_at DESC, id DESC LIMIT ?`,
    params: [...params, limit + 1],
  };
};

/**
 * The rows just above a jump's bound, oldest first, under the same filters
 * and cutoff as `historyWindow`: `occurred_at >= before` is that window's
 * `< before` turned over, so a row exactly at the bound is in one, never both.
 */
export const newerEdgeQuery = (
  groupId: string,
  filters: EntryFilters,
  before: string,
  cutoff: string,
  limit: number,
): LocalQuery => {
  const { conditions, params } = filterConditions(groupId, filters, null);
  conditions.push(`(NOT ${HISTORY_ENDS_SQL} OR occurred_at <= ?)`, "occurred_at >= ?");
  params.push(toLocalTimestamp(cutoff), toLocalTimestamp(before));
  return {
    sql: `SELECT occurred_at, kind, details FROM timeline_entry WHERE ${conditions.join(" AND ")} ORDER BY occurred_at ASC, id ASC LIMIT ?`,
    params: [...params, limit],
  };
};

/** How far ahead Upcoming looks before "Show later". */
export const UPCOMING_HORIZON_DAYS = 90;

const DAY_MS = 86_400_000;

/** `upcomingWindow`'s time condition: what may be upcoming or now at `now`, starting within the horizon. */
const upcomingTimes = (now: Date, horizonDays: number) => {
  const at = now.getTime();
  return {
    sql: "(occurred_at > ? OR ends_at > ? OR (all_day = 1 AND occurred_at > ?)) AND occurred_at < ?",
    params: [
      toLocalTimestamp(now),
      toLocalTimestamp(now),
      toLocalTimestamp(new Date(at - 25 * 3_600_000)),
      toLocalTimestamp(new Date(at + horizonDays * DAY_MS)),
    ],
  };
};

/**
 * Upcoming notes and events under the filters, soonest first, starting
 * before `now` plus `horizonDays`. Uncapped: everything in the horizon.
 * Cancelled ones are included (shown struck through).
 *
 * A candidate set: it holds every item `entryTiming` (`lib/appointments/upcoming`) calls
 * upcoming or now (starting after now, ending after now, or all day and
 * starting within the last 25 hours, the longest day), and a few all-day
 * items whose day has just ended. Screens filter it through `entryTiming`
 * and sort it with `upcomingOrder` (all-day items first in their day).
 */
export const upcomingWindow = (
  groupId: string,
  filters: EntryFilters,
  now: Date,
  horizonDays = UPCOMING_HORIZON_DAYS,
): LocalQuery => {
  const { conditions, params } = filterConditions(groupId, filters, FUTURE_KINDS);
  const times = upcomingTimes(now, horizonDays);
  conditions.push(times.sql);
  params.push(...times.params);
  return {
    sql: `FROM timeline_entry WHERE ${conditions.join(" AND ")} ORDER BY occurred_at ASC, id ASC`,
    params,
  };
};

/** A count query, with the rows it counts as a `FROM timeline_entry WHERE …` clause (`from`). */
export type CountQuery = LocalQuery & { from: LocalQuery };

/**
 * How many entries the timeline lists under the filters: its history
 * (`historyWindow`, ending at `historyCutoff(now)`). What's ahead shows only
 * on the Today card, never as list rows, so it isn't counted. Uncapped.
 * `from` is those entries, for queries over them
 * (`lib/timeline/filterChoices.sync`). `before` is a jump's bound
 * (`historyWindow`'s): the list then stops short of it.
 */
export const filteredCountQuery = (
  groupId: string,
  filters: EntryFilters,
  now: Date,
  before?: string | null,
): CountQuery => {
  const { conditions, params } = filterConditions(groupId, filters, null);
  conditions.push(`(NOT ${HISTORY_ENDS_SQL} OR occurred_at <= ?)`);
  params.push(toLocalTimestamp(historyCutoff(now)));
  if (before) {
    conditions.push("occurred_at < ?");
    params.push(toLocalTimestamp(before));
  }
  const from = { sql: `FROM timeline_entry WHERE ${conditions.join(" AND ")}`, params };
  return { sql: `SELECT count(*) AS count ${from.sql}`, params, from };
};

/** One group's entries under the filters, newest first (`entryWindow`). */
export const entriesQuery = (groupId: string, filters: EntryFilters, limit: number): LocalQuery => {
  const window = entryWindow(groupId, filters, limit);
  return { sql: `SELECT * ${window.sql}`, params: window.params };
};

/** The timeline's history: one group's entries under the filters, newest first, ending at `cutoff` (`historyWindow`). */
export const historyQuery = (
  groupId: string,
  filters: EntryFilters,
  limit: number,
  cutoff: string,
  before?: string | null,
): LocalQuery => {
  const window = historyWindow(groupId, filters, limit, cutoff, before);
  return { sql: `SELECT * ${window.sql}`, params: window.params };
};

/** Upcoming notes and events under the filters, soonest first (`upcomingWindow`): the Next strip and the Upcoming block. */
export const upcomingQuery = (groupId: string, filters: EntryFilters, now: Date): LocalQuery => {
  const window = upcomingWindow(groupId, filters, now);
  return { sql: `SELECT * ${window.sql}`, params: window.params };
};

/** One entry as the device has it, in any group and deleted or not (an edit sheet's guard decides). */
export const entryByIdQuery = (id: string): LocalQuery => ({
  sql: "SELECT * FROM timeline_entry WHERE id = ?",
  params: [id],
});

/** One of a group's live entries: no row means deleted (or moved out of reach). */
export const liveEntryQuery = (id: string, groupId: string): LocalQuery => ({
  sql: "SELECT * FROM timeline_entry WHERE id = ? AND group_id = ? AND deleted_at IS NULL",
  params: [id, groupId],
});

export type MemberRow = Filled<DeviceRow<typeof careGroupMembers, "user_id" | "role">, "user_id"> &
  DeviceRow<typeof users, "name" | "image">;

export const membersQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT m.user_id, m.role, u.name, u.image
        FROM care_group_member m LEFT JOIN "user" u ON u.id = m.user_id
        WHERE m.group_id = ?`,
  params: [groupId],
});

export const toMember = (row: MemberRow): GroupMember => ({
  userId: row.user_id,
  role: (row.role ?? "viewer") as GroupMember["role"],
  name: row.name,
  image: row.image,
});

export type ReadingRow = Filled<DeviceRow<typeof timelineEntries, "occurred_at">, "occurred_at"> & {
  entry_id: string;
  reading: string;
};

/**
 * The group's newest vital reading of each type, newest first (`toLatestVitals`
 * reads them): one row per type, never every reading in the group (B-313).
 * A reading's type is the same in every row it ranks against, so which types
 * `toLatestVitals` keeps doesn't change.
 */
export const readingsQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT entry_id, occurred_at, reading FROM (
          SELECT e.id AS entry_id, e.occurred_at, r.value AS reading,
                 ROW_NUMBER() OVER (
                   PARTITION BY json_extract(r.value, '$.type') ORDER BY e.occurred_at DESC, e.id DESC
                 ) AS newest
          FROM timeline_entry e, json_each(e.details, '$.readings') r
          WHERE e.group_id = ? AND e.kind = 'vital' AND e.deleted_at IS NULL
        )
        WHERE newest = 1
        ORDER BY occurred_at DESC, entry_id DESC`,
  params: [groupId],
});

/** The newest reading of each known type, most recent first (like `timeline.latestVitals`). */
export const toLatestVitals = (rows: ReadingRow[]): LatestVital[] => {
  const seen = new Set<string>();
  const latest: LatestVital[] = [];
  for (const row of rows) {
    const reading = parseJson(row.reading) as { type?: unknown } | null;
    if (!reading || !isKnownReading(reading as VitalReading)) continue;
    const type = String(reading.type);
    if (seen.has(type)) continue;
    seen.add(type);
    latest.push({
      entryId: row.entry_id,
      occurredAt: fromLocalTimestamp(row.occurred_at),
      reading: reading as VitalReading,
    });
  }
  return latest;
};

/** `readRows` inside a local write: the query's rows as the write finds them. */
export const readIn = <T>(tx: Pick<SyncDb["drizzle"], "all">, { sql: text, params }: LocalQuery) =>
  tx.all<T>(
    sql.join(
      text.split("?").flatMap((part, i) => (i ? [sql`${params[i - 1]}`, sql.raw(part)] : sql.raw(part))),
    ),
  );

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

/** A failed check of a timeline entry, as the core refusal. */
export const invalid = (error: SchemaFailure): ActionResult =>
  invalidAs("The timeline entry is invalid", error);

export const forbidden: ActionResult = {
  ok: false,
  error: "You don't have permission to do that.",
  issues: [],
};
export const missing: ActionResult = {
  ok: false,
  error: "That entry is gone. It may have been deleted.",
  issues: [],
};

/**
 * The actor's role in the group and the group's recipient, from the local
 * copy. Inside a local write, pass its `tx`: a read through `db` there can
 * wait on the write's own lock.
 */
export const groupFor = async (db: SyncDb, groupId: string, tx?: Pick<SyncDb["drizzle"], "all">) => {
  const query = myGroupsQuery(db.userId);
  const rows = await (tx ? readIn<GroupRow>(tx, query) : readRows<GroupRow>(db, query));
  const row = rows.find((g) => g.id === groupId);
  return row ? toMyGroup(row) : null;
};

/** Whether this device's user may change setup and anyone's data in the group (the writer roles). */
export const canWrite = async (db: SyncDb, groupId: string) => {
  const group = await groupFor(db, groupId);
  return !!group?.role && WRITER_ROLES.includes(group.role);
};

/** Whether this device's user may log in the group (writers, and an Easy helper). */
export const mayLog = async (db: SyncDb, groupId: string) =>
  isLoggerRole((await groupFor(db, groupId))?.role);

/** Whether this device's user may edit or delete the entry: writers any, an Easy helper their own. */
export const mayChangeEntry = async (db: SyncDb, entry: { groupId: string; createdBy: string | null }) =>
  canChangeEntry({ role: (await groupFor(db, entry.groupId))?.role, userId: db.userId, entry });

export const contentColumns = (content: Omit<TimelineEntryContent, "kind">) => ({
  occurredAt: toLocalTimestamp(content.occurredAt),
  timeZone: content.timeZone,
  title: content.title ?? null,
  body: content.body ?? null,
  details: content.details ? JSON.stringify(content.details) : null,
  endsAt: content.endsAt ? toLocalTimestamp(content.endsAt) : null,
  allDay: content.allDay ? 1 : 0,
  place: content.place ?? null,
  cancelledAt: content.cancelledAt ? toLocalTimestamp(content.cancelledAt) : null,
  cancelReason: content.cancelReason ?? null,
  rescheduledTo: content.rescheduledTo ?? null,
  seriesId: content.seriesId ?? null,
  seriesDay: content.seriesDay ?? null,
  seriesDetached: content.seriesDetached ? 1 : 0,
});

/**
 * A symptom's catalog row: `symptom`, the row `addSymptomTypeIn` resolved,
 * when given; else derived from its name as the server derives it
 * (`symptomTypeId`), so the local copy points where the server's will. Null
 * for every other kind. The server ignores the device's value (serverSet).
 */
export const symptomTypeColumn = (
  groupId: string,
  content: { kind: string; details?: TimelineEntryContent["details"] },
  symptom?: { id: string } | null,
) => ({
  symptomTypeId:
    content.kind === "symptom" && isSymptomDetails(content.details)
      ? (symptom?.id ?? symptomTypeId(groupId, content.details.name))
      : null,
});

/**
 * A symptom's content with the name `addSymptomTypeIn` resolved it to (a
 * deleted name's replacement), as the server stores it;
 * any other content, or no `symptom`, as it is.
 */
export const withSymptomName = <C extends { kind: string; details?: TimelineEntryContent["details"] }>(
  content: C,
  symptom: { name: string } | null,
): C =>
  symptom &&
  content.kind === "symptom" &&
  isSymptomDetails(content.details) &&
  content.details.name !== symptom.name
    ? { ...content, details: { ...content.details, name: symptom.name } }
    : content;

/** The refusal when an entry of this kind is dated past now plus the device's skew (5 minutes). */
export const futureRefusal = (kind: string, occurredAt: string, now = new Date()): ActionResult | null =>
  isTooFarAhead(kind, occurredAt, now, DEVICE_FUTURE_SKEW_MS)
    ? invalid({ issues: [{ path: ["occurredAt"], message: FUTURE_DATE_MESSAGE }] })
    : null;

/**
 * A new entry's row, from its checked content: what `createEntries` inserts (also for a writer that adds one
 * inside its own transaction, after the same checks). `symptom`: the catalog row a symptom's name resolved to.
 */
export const newEntryRow = (
  content: TimelineEntryContent,
  ctx: { id: string; groupId: string; recipientId: string; userId: string; now: string },
  symptom: { id: string; name: string } | null = null,
) => {
  const stored = withSymptomName(content, symptom);
  return {
    id: ctx.id,
    groupId: ctx.groupId,
    recipientId: ctx.recipientId,
    kind: content.kind,
    ...contentColumns(stored),
    ...symptomTypeColumn(ctx.groupId, stored, symptom),
    cancelledBy: content.cancelledAt ? ctx.userId : null,
    deletedAt: null,
    createdAt: ctx.now,
    updatedAt: ctx.now,
    createdBy: ctx.userId,
    updatedBy: ctx.userId,
  };
};

/**
 * Add an entry on this device. It syncs when the device is online. `id` is the
 * new row's, for a caller that needs it before the write (files picked with a
 * new symptom); left out, one is made.
 */
export const createEntry = async (
  db: SyncDb,
  groupId: string,
  input: unknown,
  id: string = crypto.randomUUID(),
): Promise<ActionResult> => {
  const { row: _row, ...said } = await createEntries(db, groupId, [{ input, id }]);
  return said;
};

/**
 * Add several entries on this device in one local write: all of them or none, with nothing to take back when one
 * is refused or the write fails. `row` of a refusal: which entry.
 */
export const createEntries = async (
  db: SyncDb,
  groupId: string,
  entries: readonly { input: unknown; id: string }[],
): Promise<ActionResult & { row?: number }> => {
  const group = await groupFor(db, groupId);
  if (!isLoggerRole(group?.role)) return forbidden;
  if (!group?.recipient) return { ok: false, error: "This care group has no care recipient yet", issues: [] };

  const contents: { id: string; content: TimelineEntryContent }[] = [];
  for (const [row, { input, id }] of entries.entries()) {
    const parsed = timelineEntryContentZSchema.safeParse(input);
    if (!parsed.success) return { ...invalid(parsed.error), row };
    // An Easy helper logs notes, events, symptoms, vitals and doses only.
    if (!canLogEntry(group.role, parsed.data.kind, parsed.data)) return { ...forbidden, row };
    const future = futureRefusal(parsed.data.kind, parsed.data.occurredAt);
    if (future) return { ...future, row };
    contents.push({ id, content: parsed.data });
  }

  const now = nowTimestamp();
  const recipientId = group.recipient.id;
  await db.drizzle.transaction(async (tx) => {
    for (const { id, content } of contents) {
      // A symptom's name joins the catalog in the same write, when it's new; a
      // deleted name saves as its replacement.
      const symptom =
        content.kind === "symptom" && isSymptomDetails(content.details)
          ? await addSymptomTypeIn(tx, { groupId, name: content.details.name, userId: db.userId, now })
          : null;
      await tx
        .insert(timelineEntries)
        .values(newEntryRow(content, { id, groupId, recipientId, userId: db.userId, now }, symptom));
    }
  });
  return { ok: true };
};

/** A live entry as this device has it stored now, or null. */
export const existingEntry = async (db: SyncDb, id: string) => {
  const rows = await readRows<EntryRow>(db, {
    sql: "SELECT * FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
    params: [id],
  });
  return rows[0] ? toTimelineEntry(rows[0]) : null;
};

/**
 * Edit an entry's content. Only content columns are written: group,
 * recipient and kind are fixed, and the server refuses changes to them.
 * With `detach`, a series visit is also marked as changed on its own
 * ("Only this visit": later series edits leave it as it is).
 */
export const updateEntry = async (
  db: SyncDb,
  id: string,
  patch: TimelineEntryUpdateInput,
  { detach = false }: { detach?: boolean } = {},
): Promise<ActionResult> => {
  const entry = await existingEntry(db, id);
  if (!entry) return missing;
  const group = await groupFor(db, entry.groupId);
  // Writers change any entry; an Easy helper only one they made.
  if (!canChangeEntry({ role: group?.role, userId: db.userId, entry })) return forbidden;
  const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
  if (detach && entry.seriesId) defined.seriesDetached = true;
  // Nor may an Easy helper set, or clear, an appointment's setup, or take a
  // visit off its series: saved undetached, the next series edit would undo it.
  if (!canLogEntry(group?.role, entry.kind, defined, entry)) return forbidden;
  const stored = {
    kind: entry.kind,
    title: entry.title,
    body: entry.body,
    occurredAt: entry.occurredAt,
    timeZone: entry.timeZone,
    details: entry.details,
    allDay: entry.allDay,
    endsAt: entry.endsAt,
    place: entry.place,
    cancelledAt: entry.cancelledAt,
    cancelReason: entry.cancelReason,
    rescheduledTo: entry.rescheduledTo,
    seriesId: entry.seriesId,
    seriesDay: entry.seriesDay,
    seriesDetached: entry.seriesDetached,
  };
  const merged = timelineEntryContentZSchema.safeParse({ ...stored, ...defined });
  if (!merged.success) return invalid(merged.error);
  if (new Date(merged.data.occurredAt).getTime() !== new Date(entry.occurredAt).getTime()) {
    const future = futureRefusal(entry.kind, merged.data.occurredAt);
    if (future) return future;
  }
  // Who cancelled is shown at once here; the server sets its own copy.
  const cancelledBy = merged.data.cancelledAt ? (entry.cancelledAt ? entry.cancelledBy : db.userId) : null;

  // Only what changed: the details rewritten unchanged would be re-sent and
  // overwrite a co-member's newer ones on the server.
  const changedTo = (content: typeof merged.data, symptom: { id: string } | null = null) =>
    changedColumns(
      { ...contentColumns(stored), cancelledBy: entry.cancelledBy, symptomTypeId: entry.symptomTypeId },
      { ...contentColumns(content), cancelledBy, ...symptomTypeColumn(entry.groupId, content, symptom) },
      ["details"],
    );
  const changed = changedTo(merged.data);
  if (!Object.keys(changed).length) return { ok: true };
  const now = nowTimestamp();
  // A symptom renamed to a new name adds it to the catalog in the same
  // write; to a deleted one, it saves as the replacement (maybe no change).
  await db.drizzle.transaction(async (tx) => {
    const symptom =
      changed.symptomTypeId && isSymptomDetails(merged.data.details)
        ? await addSymptomTypeIn(tx, {
            groupId: entry.groupId,
            name: merged.data.details.name,
            userId: db.userId,
            now,
          })
        : null;
    const write = symptom ? changedTo(withSymptomName(merged.data, symptom), symptom) : changed;
    if (!Object.keys(write).length) return;
    await tx
      .update(timelineEntries)
      .set({ ...write, updatedAt: now, updatedBy: db.userId })
      .where(eq(timelineEntries.id, id));
  });
  return { ok: true };
};

/**
 * Fill an event's empty place (a provider's office), as one write flagged
 * `ENTRY_PLACE_FILL_METADATA`: the server applies it only while its stored
 * place is still empty, so the first fill wins and a typed place is never
 * replaced. The row is read again in the write: a place set by now, here or
 * by a download, or an entry that isn't a live event, is left as it is.
 */
export const fillPlace = (db: SyncDb, id: string, place: string): Promise<ActionResult> =>
  db.drizzle.transaction(async (tx): Promise<ActionResult> => {
    const parsed = timelineEntryUpdateZSchema.safeParse({ place });
    if (!parsed.success) return invalid(parsed.error);
    const filling = parsed.data.place;
    const [row] = await tx
      .select()
      .from(timelineEntries)
      .where(and(eq(timelineEntries.id, id), isNull(timelineEntries.deletedAt)))
      .limit(1);
    if (!row || row.kind !== "event" || row.place?.trim() || !filling) return { ok: true };
    const group = await groupFor(db, row.groupId ?? "", tx);
    if (!canChangeEntry({ role: group?.role, userId: db.userId, entry: row })) return forbidden;
    if (!canLogEntry(group?.role, row.kind, parsed.data, row)) return forbidden;
    // `_metadata` is PowerSync's, outside the Drizzle table (as a todo's claim).
    await tx.run(
      sql`UPDATE timeline_entry SET place = ${filling}, updated_at = ${nowTimestamp()},
            updated_by = ${db.userId}, _metadata = ${ENTRY_PLACE_FILL_METADATA} WHERE id = ${id}`,
    );
    return { ok: true };
  });

/**
 * What a delete clears, kept on this device (in memory) so its Undo can
 * bring the same entry back: the row's words as they were, the visits whose
 * "rescheduled to" link pointed at it, and its live document (snapshot and
 * pending updates) as one Yjs update, or null when it has none.
 */
export type KeptEntry = {
  id: string;
  groupId: string;
  kind: string;
  createdBy: string | null;
  /** The scrubbed columns' values before the delete, as stored on this device. */
  content: Pick<EntryRow, "title" | "body" | "details" | "place" | "cancel_reason">;
  /** The visits rescheduled to it, whose link the delete cleared. */
  rescheduled: string[];
  /** The document's whole state (base64), or null. */
  document: string | null;
  /** The typed names of the people on it. */
  names: KeptName[];
};

export type RemoveEntryResult = { ok: true; kept: KeptEntry | null } | Refusal;

/** Whether the medication a dose's or change's details name is live here (the scrub's carve-out). */
const medicationLive = async (db: SyncDb, details: unknown) => {
  const id = (details as { medicationId?: unknown } | null)?.medicationId;
  if (typeof id !== "string") return false;
  const rows = await readRows<DeviceRow<typeof medications, "id">>(db, {
    sql: "SELECT id FROM medication WHERE id = ? AND deleted_at IS NULL",
    params: [id],
  });
  return rows.length > 0;
};

/** The columns a delete clears (`SCRUB_SPECS.timeline_entry`), as the server's trigger leaves them. */
const SCRUBBED_ENTRY = Object.fromEntries(
  Object.entries(scrubbedColumns("timeline_entry")).map(([column, value]) => [
    column.replace(/_(\w)/g, (_, c: string) => c.toUpperCase()),
    value,
  ]),
) as Partial<typeof timelineEntries.$inferInsert>;

/** A transaction's writes (`db.drizzle.transaction`'s `tx`). */
export type DeviceTx = Pick<SyncDb["drizzle"], "update" | "insert" | "run">;

/** An entry about to be deleted: what it keeps, and the details its scrub leaves. */
export type EntryRemoval = { kept: KeptEntry; details: string | null };

/**
 * The reads before a delete (`removeEntry`, a series' This and later): the
 * live entry's `KeptEntry` and its scrubbed details, checked as a delete is
 * checked. Null when it's gone already.
 */
export const prepareRemoval = async (
  db: SyncDb,
  id: string,
): Promise<{ ok: true; removal: EntryRemoval | null } | Refusal> => {
  const [row] = await readRows<EntryRow>(db, {
    sql: "SELECT * FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
    params: [id],
  });
  const entry = row ? toTimelineEntry(row) : null;
  if (!row || !entry) return { ok: true, removal: null };
  const group = await groupFor(db, entry.groupId);
  if (!canChangeEntry({ role: group?.role, userId: db.userId, entry })) return forbidden;

  const rescheduled =
    entry.kind === "event"
      ? await readRows<DeviceRow<typeof timelineEntries, "id">>(db, {
          sql: "SELECT id FROM timeline_entry WHERE group_id = ? AND rescheduled_to = ? AND deleted_at IS NULL",
          params: [entry.groupId, id],
        })
      : [];
  const kept: KeptEntry = {
    id,
    groupId: entry.groupId,
    kind: entry.kind,
    createdBy: entry.createdBy,
    content: {
      title: row.title,
      body: row.body,
      details: row.details,
      place: row.place ?? null,
      cancel_reason: row.cancel_reason ?? null,
    },
    rescheduled: rescheduled.map((r) => r.id),
    // Loaded here, not with this module: yjs stays out of the /app shell.
    document: await (await import("../live-notes/notes.sync")).documentState(db, id),
    names: await typedNames(db, [id]),
  };
  const details = scrubEntryDetails(entry.kind, entry.details, {
    medicationLive: await medicationLive(db, entry.details),
  });
  return { ok: true, removal: { kept, details: details ? JSON.stringify(details) : null } };
};

/**
 * A delete's writes, inside the caller's transaction: the row scrubbed as
 * the server's trigger scrubs it, its typed names blanked, and (an event)
 * the visits rescheduled to it left with no link.
 */
export const scrubEntry = async (
  tx: DeviceTx,
  userId: string,
  { kept, details }: EntryRemoval,
  now: string,
  metadata?: string,
) => {
  const gone = { ...SCRUBBED_ENTRY, details, deletedAt: now, updatedAt: now, updatedBy: userId };
  const own = eq(timelineEntries.id, kept.id);
  if (metadata) await flaggedUpdate(tx, timelineEntries, gone, metadata, own);
  else await tx.update(timelineEntries).set(gone).where(own);
  await blankNames(tx, [kept.id]);
  if (kept.kind === "event") {
    await tx
      .update(timelineEntries)
      .set({ rescheduledTo: null, updatedAt: now, updatedBy: userId })
      .where(
        and(
          eq(timelineEntries.groupId, kept.groupId),
          eq(timelineEntries.rescheduledTo, kept.id),
          isNull(timelineEntries.deletedAt),
        ),
      );
    // Its todos stay, and so do their link rows: readers join
    // live entries, so the link just stops showing.
  }
};

/**
 * Soft delete, so the deletion syncs to everyone's devices. This device's
 * copy is scrubbed as the server's trigger scrubs it, and what that clears
 * is returned (`kept`) for `restoreEntry`. Deleting an event that others
 * were rescheduled to leaves them cancelled, with no link (in the same local
 * transaction). Its todos keep their link rows, which readers skip while the
 * entry is deleted. `metadata` flags the upload.
 */
export const removeEntry = async (
  db: SyncDb,
  id: string,
  { metadata }: { metadata?: string } = {},
): Promise<RemoveEntryResult> => {
  const prepared = await prepareRemoval(db, id);
  if (!prepared.ok) return prepared;
  const { removal } = prepared;
  if (!removal) return { ok: true, kept: null };
  const now = nowTimestamp();
  await db.drizzle.transaction((tx) => scrubEntry(tx, db.userId, removal, now, metadata));
  return { ok: true, kept: removal.kept };
};

/**
 * An Undo's writes, inside the caller's transaction: the row live again
 * with the words it had, its typed names, the "rescheduled to" links on
 * visits still live and unlinked, then the document as an ordinary
 * `note_update` (after the row, so the server has a live owner for it).
 */
export const writeBackEntry = async (tx: DeviceTx, userId: string, kept: KeptEntry, now: string) => {
  await tx
    .update(timelineEntries)
    .set({
      title: kept.content.title,
      body: kept.content.body,
      details: kept.content.details,
      place: kept.content.place ?? null,
      cancelReason: kept.content.cancel_reason ?? null,
      deletedAt: null,
      updatedAt: now,
      updatedBy: userId,
    })
    .where(eq(timelineEntries.id, kept.id));
  await restoreNames(tx, kept.names);
  for (const visit of kept.rescheduled)
    await tx
      .update(timelineEntries)
      .set({ rescheduledTo: kept.id, updatedAt: now, updatedBy: userId })
      .where(
        and(
          eq(timelineEntries.id, visit),
          eq(timelineEntries.groupId, kept.groupId),
          isNull(timelineEntries.rescheduledTo),
          isNull(timelineEntries.deletedAt),
        ),
      );
  if (kept.document)
    await tx.insert(noteUpdates).values({
      id: crypto.randomUUID(),
      groupId: kept.groupId,
      documentId: kept.id,
      data: kept.document,
      createdAt: now,
      createdBy: userId,
    });
};

/**
 * Undo a delete on this device (`removeEntry`'s `kept`), in one local
 * transaction (`writeBackEntry`): the same row live again with the words it
 * had (they upload with it: the server's `restoreOwn` takes them back, for
 * the member who deleted it), its names, links and document. Refused as
 * `removeEntry` refuses; an entry live again, or deleted since by someone
 * else, is left alone.
 */
export const restoreEntry = async (db: SyncDb, kept: KeptEntry): Promise<ActionResult> => {
  const [row] = await readRows<EntryRow>(db, {
    sql: "SELECT * FROM timeline_entry WHERE id = ?",
    params: [kept.id],
  });
  if (!row) return missing;
  const group = await groupFor(db, kept.groupId);
  if (!canChangeEntry({ role: group?.role, userId: db.userId, entry: { createdBy: row.created_by } }))
    return forbidden;
  if (!row.deleted_at || row.updated_by !== db.userId) return { ok: true };

  const now = nowTimestamp();
  await db.drizzle.transaction((tx) => writeBackEntry(tx, db.userId, kept, now));
  return { ok: true };
};
