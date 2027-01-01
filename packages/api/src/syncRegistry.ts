import type { AppError, AuthUser, ErrorCode, Tx, UndoAddKind, Upserted } from "@caretook/data";
import type { EntryRole } from "@caretook/data/domain";
import type { HideableBuiltInRole, PrintedSheetCreateInput, TagColor } from "@caretook/data/schema";
import type { CrudOp } from "./sync";

import {
  appointmentSeriesService,
  carePeriodService,
  entryMemberService,
  entryNeedService,
  entryEventService,
  entryMedicationService,
  entryProviderService,
  entryTodoService,
  groupRoleService,
  isError,
  logSkip,
  medicationConditionService,
  medicationPassService,
  medicationService,
  newError,
  noteDocumentService,
  OWN_DOSE_COPY_METADATA,
  PASS_REWRITE_METADATA,
  PASS_UNDO_ADD_METADATA,
  recordTagService,
  undoAddService,
  printedSheetService,
  providerPlaceService,
  providerService,
  recipientAllergyService,
  recipientConditionService,
  seriesRoleService,
  FILL_UNDO_METADATA,
  STARTED_MOVE_METADATA,
  undoAddOf,
  symptomTypeService,
  TAG_UNDO_ADD_METADATA,
  tagService,
  timelineEntryService,
  todoService,
  withTransaction,
} from "@caretook/data";
import {
  ENTRY_MEMBER_CLAIM_METADATA,
  ENTRY_MEMBER_COPY_METADATA,
  ENTRY_MEMBER_FILL_METADATA,
  ENTRY_MEMBER_UNDO_FILL_METADATA,
  entryMemberRestoreOf,
  ENTRY_PLACE_FILL_METADATA,
  MEMBER_CONTACT_METADATA,
  PROVIDER_UNDO_ADD_METADATA,
  ROLLUP_METADATA,
  SERIES_SENT_METADATA,
  undoAddManyOf,
  TICK_NEXT_METADATA,
  TODO_CLAIM_METADATA,
  TODO_RELEASE_METADATA,
  parseKeptSchedules,
  parseKeptSummaries,
  undoNextOf,
  recordUndoAddOf,
} from "@caretook/data/domain";

// The upload registry: which device tables `sync.upload` writes, and how each
// op maps onto the services (never the models, so RBAC and validation apply
// as everywhere). The procedure's loop is in sync.ts.
//
// A soft-delete table is a spec: its content columns, its fixed columns, its
// service and whether it passes the device's `updated_at` as `changedAt`. One
// generic handler (`softDelete`) turns it into PUT (`upsert`), PATCH
// (`update`, or `remove` when it sets `deleted_at`, or the spec's `restore`
// when it clears it) and DELETE (`remove`),
// with one answer per situation on every table: a member who can read but
// not write is `permissions:unauthorized`, a missing row the table's
// `notFound`, a changed fixed column its `immutable`, a delete of a deleted
// row `applied`, a PATCH naming a column in no list `sync:unknownColumn`.
// A service's more specific reason wins (a todo's `completionOnly`). Link
// tables, live notes and `care_recipient` are small handlers beside them.
//
// Every column of an uploadable device table is in one of its lists
// (`UploadColumns`): syncRegistry.test.ts checks them against the device
// schema and powersync/sync-config.yaml.

/**
 * The uploader; `tx` while a PUT and its follow-ups run as one transaction;
 * `seriesPut`: the series PUT earlier in this upload, in writes that landed.
 */
type Ctx = { authUser: AuthUser; tx?: Tx; inline?: Tx; seriesPut?: ReadonlySet<string> };
export type Outcome = AppError | { ok: true };
type Handler = (ctx: Ctx, op: CrudOp) => Promise<Outcome>;

/** A table's columns as the upload sees them. */
export type UploadColumns = {
  /** Content a device may set (the service's field is the column in camelCase). */
  content: readonly string[];
  /** Set on create only: a PATCH naming one is refused (`immutable`, or read-only). */
  fixed: readonly string[];
  /** Read by the table's own rules (a todo's tick, a series' first top-up). */
  handled: readonly string[];
  /** Set by the server, or read-only on the device: ids, audits, `deleted_at`, `via`… */
  serverSet: readonly string[];
};

export type UploadEntry = { columns: UploadColumns; handle: Handler };

const applied = { ok: true } as const;
const outcome = (res: unknown): Outcome => (isError(res) ? res : applied);
const readOnly = (table: string, op: CrudOp["op"]) =>
  newError({ code: "sync:readOnlyTable", meta: { table, op } });
const unauthorized = () => newError({ code: "permissions:unauthorized" });

// ---------------------------------------------------------------------------
// Values: SQLite row values → service input.
// ---------------------------------------------------------------------------

/** A text column. Other values become text the service will reject, rather than a crash here. */
export const text = (value: unknown) =>
  typeof value === "string" ? value : value == null ? null : JSON.stringify(value);

/**
 * A device's timestamp text → ISO 8601. PowerSync writes ISO with
 * microseconds ("2026-11-17T10:00:00.000000Z"); a space instead of the T is
 * accepted too. Anything unexpected passes through for the service to reject.
 */
const timestamp = (value: unknown) => text(value)?.replace(" ", "T") ?? null;

/** jsonb arrives as JSON text. Unparseable text is passed on, and fails validation. */
const json = (value: unknown): unknown => {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};
const jsonList = (value: unknown) => json(value) ?? [];

/** SQLite has no boolean: PowerSync stores 1/0. */
const bool = (value: unknown) =>
  value === 1 || value === "1" || value === true
    ? true
    : value === 0 || value === "0" || value === false
      ? false
      : value;
const flag = (value: unknown) => bool(value) ?? false;

/** An integer column. Other values pass through for the service to reject. */
const int = (value: unknown) =>
  typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : (value ?? null);

/** Device column → its value mapper. */
type ColumnMap = Readonly<Record<string, (value: unknown) => unknown>>;

const words = (columns: string) => columns.split(" ");

/** Space-separated columns that all map one way. */
const each = (columns: string, map: (value: unknown) => unknown): ColumnMap =>
  Object.fromEntries(words(columns).map((c) => [c, map]));

const camel = (column: string) => column.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());

const mapped = (map: ColumnMap, data: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(data).flatMap(([column, value]) => {
      const to = Object.hasOwn(map, column) ? map[column] : undefined;
      return to ? [[camel(column), to(value)]] : [];
    }),
  );

const columnsOf = (columns: Partial<UploadColumns>): UploadColumns => ({
  content: columns.content ?? [],
  fixed: columns.fixed ?? [],
  handled: columns.handled ?? [],
  serverSet: ["id", "created_at", "updated_at", "created_by", "updated_by", ...(columns.serverSet ?? [])],
});

// ---------------------------------------------------------------------------
// Soft-delete tables
// ---------------------------------------------------------------------------

/** `{ changedAt }`, passed only to the services that take it (`changedAt: true`). */
type Opts = object;

/** What the generic handler calls. Method syntax, so each service's own input types fit. */
type SoftDeleteService = {
  /** Create-if-absent: an existing row is left as it was (`created: false`). */
  upsert(ctx: Ctx, input: Record<string, unknown>, opts?: Opts): Promise<AppError | Upserted<unknown>>;
  update(ctx: Ctx, id: string, content: Record<string, unknown>, opts?: Opts): Promise<unknown>;
  remove(ctx: Ctx, id: string): Promise<unknown>;
  getById(
    ctx: Ctx,
    id: string,
    opts?: { includeDeleted?: boolean },
  ): Promise<AppError | { deletedAt?: string | null } | null>;
};

/** The generic writes, for a spec's own rules. */
type Writes = {
  remove: (ctx: Ctx, id: string) => Promise<Outcome>;
  update: (ctx: Ctx, op: CrudOp, content: Record<string, unknown>) => Promise<Outcome>;
  /** The spec's `restore` (null when it has none): a refused restore is `applied`, with no write. */
  restore: ((ctx: Ctx, op: CrudOp, content: Record<string, unknown>) => Promise<Outcome>) | null;
};

type SoftDeleteSpec = {
  service: SoftDeleteService;
  /** The service's error prefix: `<errors>:immutable` and `<errors>:notFound`. */
  errors: string;
  content: ColumnMap;
  fixed: ColumnMap;
  /** Set on create only, and ignored on a PATCH (a series' `topped_up_through`). */
  createOnly?: ColumnMap;
  /** Columns `put`/`patch` read. */
  handled?: readonly string[];
  serverSet?: readonly string[];
  /** Pass the device's `updated_at` as `changedAt` (the timeline change entry's time and id). */
  changedAt?: boolean;
  /** A PUT's write, in place of `upsert`; null: nothing to do. */
  put?: (
    ctx: Ctx,
    op: CrudOp,
    input: Record<string, unknown>,
  ) => Promise<AppError | Upserted<unknown> | null>;
  /** A PUT's follow-up after the create (only when this PUT created the row). */
  afterPut?: (ctx: Ctx, op: CrudOp) => Promise<Outcome>;
  /**
   * An Undo of the uploader's own delete: a PATCH clearing `deleted_at`, with
   * the content the device kept (the delete scrubbed it here). Null: not
   * theirs to bring back, and the op is `applied` with no write. A table
   * without one treats that PATCH as an ordinary update.
   */
  restore?(ctx: Ctx, id: string, content: Record<string, unknown>): Promise<unknown>;
  /** More of an update's options, read from the op's flag (with `changedAt`). */
  flags?: (op: CrudOp) => Record<string, unknown>;
  /** A PATCH, after the column checks, in place of the generic one. */
  patch?: (ctx: Ctx, op: CrudOp, writes: Writes) => Promise<Outcome>;
  /**
   * The service's `update` and `remove` run in the write's transaction with
   * no savepoint of their own (`withTransaction`'s `inline`). Only for a
   * service whose `remove` writes nothing before a `notFound` (the one
   * failure answered `applied`, a replayed delete); any other failure of
   * either refuses or fails the whole write, which rolls it all back.
   */
  inline?: true;
};

const softDelete = (spec: SoftDeleteSpec): UploadEntry => {
  const { service } = spec;
  const code = (suffix: "immutable" | "notFound") => `${spec.errors}:${suffix}` as ErrorCode;
  const opts = (op: CrudOp) =>
    spec.changedAt ? { changedAt: text(op.data?.updated_at), ...spec.flags?.(op) } : undefined;
  const own = (ctx: Ctx): Ctx => (spec.inline && ctx.tx ? { ...ctx, inline: ctx.tx } : ctx);
  const columns = columnsOf({
    content: Object.keys(spec.content),
    fixed: Object.keys(spec.fixed),
    handled: [...Object.keys(spec.createOnly ?? {}), ...(spec.handled ?? [])],
    serverSet: ["deleted_at", ...(spec.serverSet ?? [])],
  });
  const known = new Set(Object.values(columns).flat());

  /** Soft delete. Deleting a deleted row is a replay: fine. One more read tells a reader from no row. */
  const remove = async (ctx: Ctx, id: string): Promise<Outcome> => {
    const res = await service.remove(own(ctx), id);
    if (!isError(res)) return applied;
    if (res.code !== code("notFound")) return res;
    const row = await service.getById(ctx, id, { includeDeleted: true });
    if (isError(row)) return row;
    return !row ? res : row.deletedAt ? applied : unauthorized();
  };

  /** Nothing updated: a member who can read but not write, or no row. */
  const update = async (ctx: Ctx, op: CrudOp, content: Record<string, unknown>): Promise<Outcome> => {
    const res = await service.update(own(ctx), op.id, content, opts(op));
    if (isError(res) && res.code !== "baseModel:update:nothingUpdated") return res;
    if (!isError(res) && res) return applied;
    const row = await service.getById(ctx, op.id);
    if (isError(row)) return row;
    return row ? unauthorized() : newError({ code: code("notFound") });
  };

  const restoreOwn = spec.restore?.bind(spec);
  const restore = restoreOwn
    ? async (ctx: Ctx, op: CrudOp, content: Record<string, unknown>): Promise<Outcome> =>
        outcome(await restoreOwn(ctx, op.id, content))
    : null;

  const handle: Handler = async (ctx, op) => {
    const data = op.data ?? {};
    if (op.op === "DELETE") return remove(ctx, op.id);

    // PUT: a create, replayed at most (B-288). Its follow-ups (created and
    // deleted, or ticked, before it was uploaded) belong to the create: they
    // run only when this PUT made the row, in its transaction, so a replay
    // never re-deletes or re-ticks what someone changed since.
    if (op.op === "PUT") {
      const input = { id: op.id, ...mapped({ ...spec.fixed, ...spec.content, ...spec.createOnly }, data) };
      return withTransaction(async (tx): Promise<Outcome> => {
        const inTx = { ...ctx, tx };
        // Unchecked here on purpose: the service validates the whole shape.
        const res = spec.put ? await spec.put(inTx, op, input) : await service.upsert(inTx, input, opts(op));
        if (isError(res)) return res;
        // A stale twin (todo), or a row that was already there: nothing more to do.
        if (res === null || !res.created) return applied;
        if (data.deleted_at) return remove(inTx, op.id);
        return spec.afterPut ? spec.afterPut(inTx, op) : applied;
      }, ctx);
    }

    // PATCH: only the columns that changed.
    const unknown = Object.keys(data).filter((c) => !known.has(c));
    if (unknown.length > 0)
      return newError({ code: "sync:unknownColumn", meta: { table: op.table, columns: unknown } });
    if (Object.keys(spec.fixed).some((c) => c in data)) return newError({ code: code("immutable") });
    if (spec.patch) return spec.patch(ctx, op, { remove, update, restore });
    if (data.deleted_at) return remove(ctx, op.id);
    const content = mapped(spec.content, data);
    if (restore && "deleted_at" in data) return restore(ctx, op, content);
    return Object.keys(content).length === 0 ? applied : update(ctx, op, content);
  };

  return { columns, handle };
};

/** `recipient_id` left out is the group's recipient. */
const GROUP_RECIPIENT = { group_id: text, recipient_id: (v: unknown) => text(v) ?? undefined };

const TIMELINE_CONTENT: ColumnMap = {
  ...each("title body time_zone place cancel_reason rescheduled_to series_id series_day", text),
  ...each("occurred_at ends_at cancelled_at", timestamp),
  ...each("all_day series_detached", flag),
  details: json,
};

const timelineEntryRow = softDelete({
  service: timelineEntryService,
  errors: "timelineEntryService",
  fixed: { ...GROUP_RECIPIENT, kind: text },
  content: TIMELINE_CONTENT,
  // The service sets `cancelled_by`, like the audit columns. `via` syncs down only (connectors).
  // `symptom_type_id`: the service derives it from the name; the device's is ignored.
  serverSet: ["cancelled_by", "via", "symptom_type_id"],
  restore: timelineEntryService.restoreOwn,
  // A dose logged and undone before it uploaded, onto another member's row:
  // their dose stands, live or deleted (B-614).
  put: async (ctx, op, input) => {
    if (op.data?.deleted_at) {
      const theirs = await timelineEntryService.anotherMembersDose(ctx, op.id);
      if (isError(theirs)) return theirs;
      if (theirs?.groupId === input.groupId) return null;
    }
    return timelineEntryService.upsert(ctx, input as never);
  },
  patch: async (ctx, op, { remove, update, restore }) => {
    const data = op.data ?? {};
    // The device's edit or Undo of its own copy, whose PUT was a duplicate (B-614).
    if (op.metadata === OWN_DOSE_COPY_METADATA) {
      const theirs = await timelineEntryService.anotherMembersDose(ctx, op.id);
      if (isError(theirs)) return theirs;
      if (theirs) return applied;
    }
    // A medication's "started" entry moved with its start day: the medication's update moved it here.
    if (op.metadata === STARTED_MOVE_METADATA) return applied;
    // The "started" entry of a medication whose add was undone: the medication's own delete took it here, or kept both.
    if (undoAddOf(op.metadata)) return applied;
    if (data.deleted_at) return remove(ctx, op.id);
    const content = mapped(TIMELINE_CONTENT, data);
    // An Undo of one's own delete, any kind: the same row back, with the
    // words the device kept (the delete scrubbed them here).
    if (restore && "deleted_at" in data) return restore(ctx, op, content);
    return Object.keys(content).length === 0 ? applied : update(ctx, op, content);
  },
});

const isUndoAdd = (op: CrudOp) =>
  op.op === "PATCH" && !!op.data?.deleted_at && !!recordUndoAddOf(op.metadata);
/**
 * A write to a record a save may have made: a delete flagged as that save's Undo leaves one changed or used since,
 * which the device may not have synced (nothing is written, and sync brings the row back there).
 */
const undoAdd = (kind: UndoAddKind, row: UploadEntry, ctx: Ctx, op: CrudOp): Promise<Outcome> => {
  if (!isUndoAdd(op)) return row.handle(ctx, op);
  return withTransaction(async (tx): Promise<Outcome> => {
    const own = recordUndoAddOf(op.metadata)?.own;
    const used = await undoAddService.isUsedSinceAdded({ ...ctx, tx }, kind, op.id, own);
    if (isError(used)) return used;
    if (used) return applied;
    const unlinked =
      kind === "event" ? await undoAddService.removeOwnLinks({ ...ctx, tx }, op.id, own ?? []) : null;
    return isError(unlinked) ? unlinked : row.handle({ ...ctx, tx }, op);
  }, ctx);
};
const withUndoAdd = (kind: UndoAddKind, row: UploadEntry): UploadEntry => ({
  columns: row.columns,
  handle: (ctx, op) => undoAdd(kind, row, ctx, op),
});

// A flagged place fill comes before the column checks: whatever else the
// PATCH carries, it only fills an event's place that is still empty.
const timelineEntry: UploadEntry = {
  columns: timelineEntryRow.columns,
  handle: async (ctx, op) => {
    if (op.op === "PATCH" && op.metadata === ENTRY_PLACE_FILL_METADATA)
      return outcome(await timelineEntryService.fillPlace(ctx, op.id, text(op.data?.place)));
    if (isUndoAdd(op)) {
      // A condition's "added" line goes with its condition, whose own delete came first, and stays with one kept.
      const entry = await timelineEntryService.getById(ctx, op.id);
      if (isError(entry)) return entry;
      if (entry?.kind === "conditionChange") {
        const of = (entry.details as { conditionId?: string } | null)?.conditionId;
        const condition = of ? await recipientConditionService.getById(ctx, of) : null;
        if (isError(condition)) return condition;
        return condition ? applied : timelineEntryRow.handle(ctx, op);
      }
    }
    return undoAdd("event", timelineEntryRow, ctx, op);
  },
};

const providerRow = softDelete({
  service: providerService,
  errors: "providerService",
  inline: true,
  fixed: { group_id: text },
  content: {
    ...each("type name specialty email address website hours status", text),
    phones: jsonList,
    is_primary: bool,
  },
  // Legacy: no stream carries it, and an old client's is accepted and ignored
  // (places are `provider_place` rows).
  // Who a saved person is, and their emergency place, are the server's: a
  // device's are ignored, but for the contact it makes for a member (the service checks it).
  createOnly: { member_user_id: text },
  serverSet: ["practice_id", "emergency_rank"],
  restore: providerService.restoreOwn,
});

// An Undo of saving a new person leaves one used since, which the device may
// not have synced: nothing is written, and sync brings the row back there.
// A member's own contact comes back for whoever writes on them next.
const provider: UploadEntry = {
  columns: providerRow.columns,
  handle: async (ctx, op) => {
    if (op.op === "PATCH" && op.metadata === MEMBER_CONTACT_METADATA) {
      const name = text(op.data?.name) ?? undefined;
      return outcome(await providerService.restoreMemberContact(ctx, op.id, { name }));
    }
    const many = undoAddManyOf(op.metadata);
    if ((op.metadata !== PROVIDER_UNDO_ADD_METADATA && !many) || !op.data?.deleted_at)
      return providerRow.handle(ctx, op);
    return withTransaction(async (tx): Promise<Outcome> => {
      const used = await providerService.isUsedSinceAdded({ ...ctx, tx }, op.id, {
        withPlace: many?.link,
      });
      if (isError(used)) return used;
      return used ? applied : providerRow.handle({ ...ctx, tx }, op);
    }, ctx);
  },
};

// The service writes the timeline's change entry with each save, with an id
// derived from the medication and the device's `updated_at`, so the copy of
// that entry the device uploads next lands on the same row.
const MEDICATION_CONTENT: ColumnMap = {
  ...each("name form dose directions reason status started_on stopped_on stop_reason", text),
  ...each("stop_note prescriber_id pharmacy_id last_filled_on quantity rx_number type", text),
  schedule: json,
  ingredients: json,
  // Input only: a change queued by a build from before `ingredients` outlives the app's update,
  // and dropping its strength would lose what someone typed. The service puts it on the ingredients.
  strength: text,
  refills_left: int,
};

const medication = softDelete({
  service: medicationService,
  errors: "medicationService",
  fixed: GROUP_RECIPIENT,
  changedAt: true,
  // An Undo putting a fill back records no refill.
  flags: (op) => (op.metadata === FILL_UNDO_METADATA ? { fillUndo: true } : {}),
  content: MEDICATION_CONTENT,
  // A pass delete's rewrite (B-1006): the pass's delete already rewrote the
  // schedule here, onto any edit made meanwhile, so the device's copy is dropped.
  // An Undo of one's own delete (a PATCH clearing `deleted_at`, never flagged
  // as a rewrite) restores it with the content the device kept, and the
  // history's wording from the op's metadata (`parseKeptSummaries`; malformed
  // is ignored, and the medication still comes back).
  patch: async (ctx, op, { remove, update }) => {
    const data = { ...op.data };
    const passRewrite = op.metadata === PASS_REWRITE_METADATA;
    if (passRewrite) delete data.schedule;
    // An Undo of adding several at once leaves one changed or used since, which the device may
    // not have synced: nothing is written, and sync brings the row back there.
    // The flag names the tags and conditions the same save put on it: the add's own, which go with it.
    const undoAdd = data.deleted_at ? undoAddOf(op.metadata) : null;
    if (undoAdd) {
      // The device said it is gone; with no links read the server may keep it, so that leaves a trace.
      if (undoAdd.unread)
        logSkip("syncRegistry: an undo-add flag's links couldn't be read, so none is the add's own", {
          actorId: ctx.authUser?.id,
          recordId: op.id,
        });
      const undone = await medicationService.undoAdd(ctx, op.id, undoAdd);
      if (isError(undone)) return undone;
      if (undone) return applied;
    }
    if (data.deleted_at) return remove(ctx, op.id);
    const content = mapped(MEDICATION_CONTENT, data);
    if (!passRewrite && "deleted_at" in data)
      return outcome(
        await medicationService.restoreOwn(ctx, op.id, content, { kept: parseKeptSummaries(op.metadata) }),
      );
    return Object.keys(content).length === 0 ? applied : update(ctx, op, content);
  },
});

// A retime writes its `passMoved` entry (id from the pass and the device's
// `updated_at`), and a delete rewrites every schedule naming the pass, so the
// device's own copies of both, uploaded next, change nothing. An Undo of
// one's own delete restores it with the name the device kept, and puts back
// the schedules its delete rewrote from the op's metadata
// (`parseKeptSchedules`; malformed is ignored, and the pass still comes back).
// An Undo of adding one with a medication leaves one used since, which the
// device may not have synced: nothing is written, and sync brings it back there.
const PASS_CONTENT: ColumnMap = { ...each("name time", text), timing: json, sort_order: int };

const medicationPass = softDelete({
  service: medicationPassService,
  errors: "medicationPassService",
  fixed: GROUP_RECIPIENT,
  changedAt: true,
  content: PASS_CONTENT,
  patch: async (ctx, op, { remove, update }) => {
    const data = op.data ?? {};
    if (data.deleted_at && op.metadata === PASS_UNDO_ADD_METADATA)
      return withTransaction(async (tx) => {
        const used = await medicationPassService.isUsedSinceAdded({ ...ctx, tx }, op.id);
        if (isError(used)) return used;
        return used ? applied : remove({ ...ctx, tx }, op.id);
      }, ctx);
    if (data.deleted_at) return remove(ctx, op.id);
    const content = mapped(PASS_CONTENT, data);
    if ("deleted_at" in data)
      return outcome(
        await medicationPassService.restoreOwn(ctx, op.id, content, {
          schedules: parseKeptSchedules(op.metadata),
        }),
      );
    return Object.keys(content).length === 0 ? applied : update(ctx, op, content);
  },
});

const recipientAllergy = softDelete({
  service: recipientAllergyService,
  errors: "recipientAllergyService",
  inline: true,
  fixed: GROUP_RECIPIENT,
  content: each("substance reaction severity", text),
  restore: recipientAllergyService.restoreOwn,
});

const carePeriodRow = softDelete({
  service: carePeriodService,
  errors: "carePeriodService",
  inline: true,
  fixed: GROUP_RECIPIENT,
  content: {
    ...each("type label place_provider_id place_detail", text),
    started_at: timestamp,
    date_only: flag,
  },
  restore: carePeriodService.restoreOwn,
});
const carePeriod = withUndoAdd("carePeriod", carePeriodRow);

// A status PATCH (resolve, reactivate) is an update. Each write records its
// `conditionChange` entry (id from the condition and the device's
// `updated_at`), so the device's own copy, uploaded next, changes nothing.
// An Undo of one's own delete restores it with the words the device kept,
// and the history's wording from the op's metadata (`parseKeptSummaries`;
// malformed is ignored, and the condition still comes back).
const CONDITION_CONTENT: ColumnMap = {
  ...each("name status note diagnosed_by_id", text),
  ...each("since_year since_month end_year end_month", int),
};

const recipientConditionRow = softDelete({
  service: recipientConditionService,
  errors: "recipientConditionService",
  inline: true,
  fixed: GROUP_RECIPIENT,
  changedAt: true,
  content: CONDITION_CONTENT,
  patch: async (ctx, op, { remove, update }) => {
    const data = op.data ?? {};
    if (data.deleted_at) return remove(ctx, op.id);
    const content = mapped(CONDITION_CONTENT, data);
    if ("deleted_at" in data)
      return outcome(
        await recipientConditionService.restoreOwn(ctx, op.id, content, {
          kept: parseKeptSummaries(op.metadata),
        }),
      );
    return Object.keys(content).length === 0 ? applied : update(ctx, op, content);
  },
});
const recipientCondition = withUndoAdd("condition", recipientConditionRow);

// A series PUT comes before its visits' entry PUTs, which carry `series_id`.
// `topped_up_through` is set on create only: after that, the server tops up.
const appointmentSeries = softDelete({
  service: appointmentSeriesService,
  errors: "appointmentSeriesService",
  inline: true,
  fixed: { ...GROUP_RECIPIENT, kind: text },
  createOnly: { topped_up_through: text },
  content: {
    ...each("rule starts_on start_time time_zone title place", text),
    all_day: flag,
    duration_minutes: int,
    provider_ids: jsonList,
  },
  restore: appointmentSeriesService.restoreOwn,
});

// todo: the done fields map to complete and reopen, so a viewer's offline
// tick uploads; the server sets `done_by` to the uploader. The anchor and
// chain (`repeat_starts_on`, `repeat_id`) follow the rule and due day on the
// server (`repeatColumnsFor`), as on the device. `event_id` is legacy: no
// stream carries it, and an old client's is accepted and ignored (links are
// `timeline_entry_todo` rows).
const TODO_CONTENT = each(
  "title assignee_id assignee_name contact_id due_on due_time provider_id medication_id repeat_rule",
  text,
);

/** `done_at` set → complete (at that time), cleared → reopen. */
const setTodoDone = async (ctx: Ctx, id: string, doneAt: unknown): Promise<Outcome> => {
  const at = timestamp(doneAt);
  return outcome(
    at ? await todoService.complete(ctx, id, { doneAt: at }) : await todoService.reopen(ctx, id),
  );
};

/**
 * A device's release. A todo deleted meanwhile is nobody's to hold, so giving
 * it back is done already: applied, as a delete of a deleted row is.
 */
const releaseTodo = async (ctx: Ctx, id: string): Promise<Outcome> => {
  const res = await todoService.release(ctx, id);
  if (!isError(res) || res.code !== "todoService:notFound") return outcome(res);
  const row = await todoService.getById(ctx, id, { includeDeleted: true });
  if (isError(row)) return row;
  return row?.deletedAt ? applied : res;
};

const todoRow = softDelete({
  service: todoService,
  errors: "todoService",
  fixed: GROUP_RECIPIENT,
  content: TODO_CONTENT,
  // A subtask's parent: on create only; the service checks it. A step's
  // position: on create (none: last), and a PATCH's is its move (`place`).
  createOnly: { parent_id: text, position: int },
  handled: ["done_at", "repeat_id", "repeat_starts_on"],
  serverSet: ["done_by", "via", "event_id", "claimed"],
  // A repeating todo's later occurrence (its chain is another todo's): the
  // twin of the row the server makes on the tick (flagged: it never creates,
  // B-387), or a device's skip.
  put: (ctx, op, input) => {
    const repeatId = text(op.data?.repeat_id);
    if (!repeatId || repeatId === op.id) return todoService.upsert(ctx, input as never);
    const occurrence = { ...input, repeatId, repeatStartsOn: text(op.data?.repeat_starts_on) };
    return todoService.upsertOccurrence(ctx, occurrence as never, {
      fromTick: op.metadata === TICK_NEXT_METADATA,
    });
  },
  afterPut: async (ctx, op) => (op.data?.done_at ? setTodoDone(ctx, op.id, op.data.done_at) : applied),
  patch: async (ctx, op, { remove, update }) => {
    const data = op.data ?? {};
    // A device's rollup of a parent: the server recomputes it
    // from its own rows; an unflagged done PATCH is still a complete or reopen.
    if (op.metadata === ROLLUP_METADATA)
      return outcome(await todoService.rollUpUploaded(ctx, op.id, { doneAt: timestamp(data.done_at) }));
    // An Undo's soft delete of the next occurrence: only an untouched one goes (B-382).
    const undoNext = undoNextOf(op.metadata);
    if (data.deleted_at && undoNext)
      return outcome(await todoService.removeUndoneNext(ctx, op.id, undoNext.reopenedId));
    if (data.deleted_at) return remove(ctx, op.id);
    // A repeating todo's later occurrence brought back (a tick or skip remade
    // one an Undo took away), with its content: the delete scrubbed it
    // of its content. A tick's (flagged) ends there: the server's own tick
    // brought the next back, and the device's copy has nothing newer. It never
    // restores a chain stopped since: nothing is written, and the op is
    // applied so the queue drains (B-1003).
    const content = mapped(TODO_CONTENT, data);
    if ("deleted_at" in data) {
      const fromTick = op.metadata === TICK_NEXT_METADATA;
      const row = fromTick ? null : await todoService.getById(ctx, op.id, { includeDeleted: true });
      if (isError(row)) return row;
      // Any other todo: an Undo of the uploader's own delete, with the
      // content the device kept. Not theirs to bring back: applied, no write.
      if (row && !todoService.isOccurrence(row)) {
        const restored = await todoService.restoreOwn(ctx, op.id, content);
        if (isError(restored)) return restored;
        return restored && "done_at" in data ? setTodoDone(ctx, op.id, data.done_at) : applied;
      }
      const res = await todoService.restoreOccurrence(ctx, op.id, { fromTick, content });
      if (isError(res)) return res;
      if (res === null || fromTick) return applied;
    }
    // A tick or reopen decides the repeat on the server (a reopen whose next
    // was edited stops repeating there too), so a device's copy of it is ignored.
    if ("done_at" in data) delete content.repeatRule;
    // A step's move: its new place, a writer's, as any edit.
    if ("position" in data) {
      const placed = await todoService.place(ctx, op.id, int(data.position));
      if (isError(placed)) return placed;
    }
    if (Object.keys(content).length > 0) {
      const res = await update(ctx, op, content);
      if (isError(res)) return res;
    }
    // A done-only PATCH (a tick or a reopen) is a complete or reopen.
    return "done_at" in data ? setTodoDone(ctx, op.id, data.done_at) : applied;
  },
});

// A flagged claim or release comes before the column checks: whatever
// the PATCH carries, it only takes or gives back the todo for the uploader.
const todo: UploadEntry = {
  columns: todoRow.columns,
  handle: async (ctx, op) => {
    if (op.op === "PATCH" && op.metadata === TODO_CLAIM_METADATA)
      return outcome(await todoService.claim(ctx, op.id));
    if (op.op === "PATCH" && op.metadata === TODO_RELEASE_METADATA) return releaseTodo(ctx, op.id);
    return undoAdd("todo", todoRow, ctx, op);
  },
};

// ---------------------------------------------------------------------------
// Small handlers
// ---------------------------------------------------------------------------

/** What a link table calls. Method syntax, so each service's own input types fit. */
type LinkService = {
  link(ctx: Ctx, input: Record<string, string>): Promise<unknown>;
  unlink(ctx: Ctx, id: string): Promise<unknown>;
};

/** Links are added (PUT) and removed (DELETE), never changed. */
const linkTable = (table: string, ends: string, service: LinkService): UploadEntry => {
  const fixed = ["group_id", ...words(ends)];
  return {
    columns: columnsOf({ fixed }),
    handle: async (ctx, op) => {
      if (op.op === "PATCH") return readOnly(table, op.op);
      if (op.op === "DELETE") return outcome(await service.unlink(ctx, op.id));
      const ids = fixed.map((c): [string, string] => [camel(c), text(op.data?.[c]) ?? ""]);
      return outcome(await service.link(ctx, { id: op.id, ...Object.fromEntries(ids) }));
    },
  };
};

const entryProvider = linkTable("timeline_entry_provider", "entry_id provider_id", entryProviderService);
// The places a provider works at.
const providerPlace = linkTable("provider_place", "provider_id place_id", providerPlaceService);
// What a medication is for.
const medicationCondition = linkTable(
  "medication_condition",
  "medication_id condition_id",
  medicationConditionService,
);
// Which todos a note or event links.
const entryTodo = linkTable("timeline_entry_todo", "entry_id todo_id", entryTodoService);
// Which events an entry belongs to.
const entryEvent = linkTable("timeline_entry_event", "entry_id event_id", entryEventService);
// Which medications a paper names.
const entryMedication = linkTable(
  "timeline_entry_medication",
  "entry_id medication_id",
  entryMedicationService,
);
// The roles an event needs someone in: PUT marks one, DELETE unmarks it.
const entryNeed = linkTable("timeline_entry_need", "entry_id role", {
  link: entryNeedService.need,
  unlink: entryNeedService.unneed,
});

// group_role: a group's own roles, and the built-ins' hidden state. A device
// adds a role (PUT) under the id derived from the group and the name, so a
// replay, or another device's PUT of the name in any case or spacing, or of
// a name the role was renamed from, lands on the one row (writers); a PUT's
// `hidden` is ignored. A PUT with `builtin` is a built-in's first hide or
// show (`setHidden`, under its row's id). A PATCH carries only what changed:
// `name` is a rename, `hidden` a hide or show (owners and admins), both in
// one transaction; the group and the built-in come from the stored row, and
// a PATCH of either is `groupRoleService:immutable`. Never removed.
// A PUT with `entry_id` adds a role for that entry alone (here-only), the
// entry fixed too. A here-only row is never renamed: a PATCH of its `name` is
// its entry's delete blanking it or that delete's Undo (`restoreName`),
// always applied, as `entryMember`'s.
const groupRoleColumns = columnsOf({
  fixed: ["group_id", "builtin", "entry_id"],
  content: ["name", "hidden"],
});
const groupRoleKnown = new Set(Object.values(groupRoleColumns).flat());
/** A built-in's word as the device sent it: one of `HIDEABLE_BUILT_IN_ROLES`, else for the service to refuse. */
const builtInOf = (value: unknown) => text(value) as HideableBuiltInRole | null;

const groupRole: UploadEntry = {
  columns: groupRoleColumns,
  handle: async (ctx, op) => {
    if (op.op === "DELETE") return readOnly("group_role", op.op);
    const data = op.data ?? {};
    const of = (column: string) => text(data[column]) ?? "";
    if (op.op === "PUT") {
      if (data.builtin == null)
        return outcome(
          await groupRoleService.add(ctx, {
            id: op.id,
            groupId: of("group_id"),
            entryId: text(data.entry_id),
            name: of("name"),
          }),
        );
      const builtin = builtInOf(data.builtin);
      // Any other text: `setHidden` refuses it (`groupRoleService:invalid`).
      const hidden = bool(data.hidden) as boolean;
      return outcome(
        await groupRoleService.setHidden(ctx, { id: op.id, groupId: of("group_id"), builtin, hidden }),
      );
    }

    const unknown = Object.keys(data).filter((c) => !groupRoleKnown.has(c));
    if (unknown.length > 0)
      return newError({ code: "sync:unknownColumn", meta: { table: op.table, columns: unknown } });
    if ("group_id" in data || "builtin" in data || "entry_id" in data)
      return newError({ code: "groupRoleService:immutable" });
    const renaming = "name" in data;
    const hiding = "hidden" in data;
    if (!renaming && !hiding) return applied;
    return outcome(
      await withTransaction(async (tx) => {
        const within = { ...ctx, tx };
        const row = await groupRoleService.getById(within, op.id);
        if (isError(row)) return row;
        if (!row) return newError({ code: "groupRoleService:notFound" });
        const { groupId } = row;
        const renamed = !renaming
          ? applied
          : row.entryId
            ? outcome(await groupRoleService.restoreName(within, op.id, text(data.name)))
            : await groupRoleService.rename(within, { id: op.id, groupId, name: of("name") });
        if (isError(renamed) || !hiding) return renamed;
        const hidden = bool(data.hidden) as boolean;
        return groupRoleService.setHidden(within, { id: op.id, groupId, builtin: row.builtin, hidden });
      }, ctx),
    );
  },
};

// Live documents. Devices create a document (its id is the entry's) and
// append Yjs updates; nothing else. Snapshots and text are the server's.
const noteDocument: UploadEntry = {
  columns: columnsOf({
    fixed: ["group_id", "subject"],
    serverSet: words("snapshot text editors entry_id provider_id medication_id care_period_id todo_id"),
  }),
  handle: async (ctx, op) => {
    if (op.op !== "PUT") return readOnly("note_document", op.op);
    const res = await noteDocumentService.create(ctx, {
      id: op.id,
      groupId: text(op.data?.group_id) ?? "",
      // An entry's, unless the device says otherwise (older devices never do).
      subject: (text(op.data?.subject) ?? undefined) as
        "entry" | "provider" | "medication" | "carePeriod" | "todo" | undefined,
    });
    return outcome(res);
  },
};

const noteUpdate: UploadEntry = {
  columns: columnsOf({ fixed: ["group_id", "document_id", "data"] }),
  handle: async (ctx, op) => {
    if (op.op !== "PUT") return readOnly("note_update", op.op);
    const of = (column: string) => text(op.data?.[column]) ?? "";
    const update = { id: op.id, groupId: of("group_id"), documentId: of("document_id"), data: of("data") };
    return outcome(await noteDocumentService.appendUpdate(ctx, update));
  },
};

// symptom_type: a group's symptom catalog. A device adds a
// name (PUT) with the entry that first uses it; the server derives the row's
// id and key from the group and the name, so a replay, or another device's
// PUT of the same name in any case or spacing, lands on the one row. Rows are
// never changed or removed from a device. Loggers only (viewers refused).
// Archiving (`archived_at`) and a merge's tombstone (`replaced_by_id`) are
// the server's (oRPC): a PUT's values are ignored.
const symptomType: UploadEntry = {
  columns: columnsOf({
    fixed: ["group_id", "name"],
    serverSet: ["name_key", "archived_at", "replaced_by_id"],
  }),
  handle: async (ctx, op) => {
    if (op.op !== "PUT") return readOnly("symptom_type", op.op);
    const of = (column: string) => text(op.data?.[column]) ?? "";
    return outcome(
      await symptomTypeService.add(ctx, { id: op.id, groupId: of("group_id"), name: of("name") }),
    );
  },
};

// printed_sheet: what a printed sheet showed (its print made the row). Only
// ever added, by anyone who can open the booklet; `shown` is JSON.
const PRINTED_SHEET: ColumnMap = {
  ...each("group_id kind code", text),
  layout_version: int,
  shown: json,
};
const printedSheet: UploadEntry = {
  columns: columnsOf({ fixed: Object.keys(PRINTED_SHEET) }),
  handle: async (ctx, op) => {
    if (op.op !== "PUT") return readOnly("printed_sheet", op.op);
    // Unchecked here on purpose: the service validates the whole shape.
    const input = { id: op.id, ...mapped(PRINTED_SHEET, op.data ?? {}) };
    return outcome(await printedSheetService.upsert(ctx, input as PrintedSheetCreateInput));
  },
};

// tag: a group's shared tags (tags). A device adds one (PUT) under the id it
// derives from the group, the name and a counter; a replay, or another
// device's PUT of that id, returns the one tag, even renamed. A name another
// tag holds is `tagService:nameTaken`. Loggers only. A PATCH of `name` is a
// rename (the server derives `name_key`; the device's is ignored): an Easy
// helper's of a tag someone else created is `permissions:unauthorized`, as
// `softDelete`'s refused own-row update. `color` is content: a PUT
// passes it to `create` (none: the server picks one no group tag has), a
// PATCH of it is `recolor` under rename's rule (null clears it), and a PATCH of both runs
// them in one transaction. A DELETE is an owner's hard delete (links
// cascade); a deleted tag's is a replay. One flagged as an Undo of adding it
// is its maker's, and leaves a tag used since: sync brings it back there.
const tagColumns = columnsOf({ fixed: ["group_id"], content: ["name", "color"], serverSet: ["name_key"] });
const tagKnown = new Set(Object.values(tagColumns).flat());

const tag: UploadEntry = {
  columns: tagColumns,
  handle: async (ctx, op) => {
    if (op.op === "DELETE") {
      if (op.metadata === TAG_UNDO_ADD_METADATA) return outcome(await tagService.undoAdd(ctx, op.id));
      const res = await tagService.remove(ctx, op.id);
      return isError(res) && res.code === "tagService:notFound" ? applied : outcome(res);
    }
    const data = op.data ?? {};
    if (op.op === "PATCH") {
      const unknown = Object.keys(data).filter((c) => !tagKnown.has(c));
      if (unknown.length > 0)
        return newError({ code: "sync:unknownColumn", meta: { table: op.table, columns: unknown } });
      if ("group_id" in data) return newError({ code: "tagService:immutable" });
      const renaming = "name" in data;
      const recoloring = "color" in data;
      if (!renaming && !recoloring) return applied;
      return outcome(
        await withTransaction(async (tx) => {
          const within = { ...ctx, tx };
          const renamed = renaming ? await tagService.rename(within, op.id, text(data.name) ?? "") : applied;
          if (isError(renamed) || !recoloring) return renamed;
          return tagService.recolor(within, op.id, text(data.color));
        }, ctx),
      );
    }
    const of = (column: string) => text(data[column]) ?? "";
    // Any text: `create` refuses one outside the palette (`tagService:invalid`).
    const color = text(data.color) as TagColor | null;
    return outcome(
      await tagService.create(ctx, { id: op.id, groupId: of("group_id"), name: of("name"), color }),
    );
  },
};

// record_tag: which records carry which tags (tags). Like `linkTable`, but
// with one column per target type, of which a link sets exactly one: a
// null or missing target passes as null, so the service refuses none or two.
const RECORD_TAG_TARGETS = words("entry_id todo_id provider_id medication_id");

const recordTag: UploadEntry = {
  columns: columnsOf({ fixed: ["group_id", "tag_id", ...RECORD_TAG_TARGETS] }),
  handle: async (ctx, op) => {
    if (op.op === "PATCH") return readOnly("record_tag", op.op);
    if (op.op === "DELETE") return outcome(await recordTagService.unlink(ctx, op.id));
    const targets = RECORD_TAG_TARGETS.map((c): [string, string | null] => [camel(c), text(op.data?.[c])]);
    return outcome(
      await recordTagService.link(ctx, {
        id: op.id,
        groupId: text(op.data?.group_id) ?? "",
        tagId: text(op.data?.tag_id) ?? "",
        ...Object.fromEntries(targets),
      }),
    );
  },
};

// timeline_entry_member: who an entry was with, and as what. Like `linkTable`,
// but a person is a member, a saved person or a typed name: a null or missing
// one passes as null, so the service refuses none or several. A PATCH of `name` is a delete's
// blanking or its Undo (`restoreName`), always applied, so neither is refused
// whole; a PATCH of anything else is.
// `claimed` is set on a PUT only (a writer's copy of a claim). A PUT flagged
// as a claim is the uploader taking an open role, whoever its row names; one
// flagged as a fill puts another member there only while the role is open; one
// flagged as an Undo's gives a Gave or Measured back only while nobody else has it.
// A DELETE flagged as an Undo of a fill leaves a row another writer filled too.
const NAME_PATCH_COLUMNS = new Set(["name", "updated_at", "updated_by"]);

const entryMember: UploadEntry = {
  columns: columnsOf({
    fixed: words("group_id entry_id role user_id contact_id"),
    content: ["name", "claimed"],
  }),
  handle: async (ctx, op) => {
    if (op.op === "PATCH") {
      const columns = Object.keys(op.data ?? {});
      if (!columns.includes("name") || !columns.every((c) => NAME_PATCH_COLUMNS.has(c)))
        return readOnly("timeline_entry_member", op.op);
      return outcome(await entryMemberService.restoreName(ctx, op.id, text(op.data?.name)));
    }
    if (op.op === "DELETE")
      return outcome(
        await (
          op.metadata === ENTRY_MEMBER_UNDO_FILL_METADATA
            ? entryMemberService.undoFill
            : entryMemberService.unlink
        )(ctx, op.id),
      );
    const of = (column: string) => text(op.data?.[column]);
    const place = {
      id: op.id,
      groupId: of("group_id") ?? "",
      entryId: of("entry_id") ?? "",
      // Any text: the service refuses one that isn't a role (`entryMemberService:invalid`).
      role: of("role") as EntryRole,
    };
    if (op.metadata === ENTRY_MEMBER_CLAIM_METADATA)
      return outcome(await entryMemberService.claim(ctx, place));
    const copied = op.metadata === ENTRY_MEMBER_COPY_METADATA;
    const fill = op.metadata === ENTRY_MEMBER_FILL_METADATA;
    return outcome(
      await entryMemberService.link(
        ctx,
        {
          ...place,
          userId: of("user_id"),
          contactId: of("contact_id"),
          name: of("name"),
          claimed: flag(op.data?.claimed) as boolean,
        },
        { copied, fill, restored: entryMemberRestoreOf(op.metadata) },
      ),
    );
  },
};

// appointment_series_role: a repeating event's roles on every visit. A PUT
// with no `user_id` or `contact_id` marks a need (writers). One naming a member
// or a saved person is their standing claim (`putOnEveryVisit`): the uploader's
// own, or another's, which only a writer may give. Another's with a `from_series_id` is a writer's copy
// from the series it was split from, which the server checks (`copyHolder`). Rows
// are never changed (PATCH: read-only); a DELETE unmarks a need or ends a
// standing claim, by what the row is.
const seriesRole: UploadEntry = {
  columns: columnsOf({ fixed: words("group_id series_id role user_id contact_id from_series_id") }),
  handle: async (ctx, op) => {
    if (op.op === "PATCH") return readOnly("appointment_series_role", op.op);
    if (op.op === "DELETE") {
      // A need's row isn't a standing claim (`invalid`, nothing written): then it's an unmark.
      const released = await seriesRoleService.releaseEveryVisit(ctx, op.id);
      if (!isError(released) || released.code !== "seriesRoleService:invalid") return outcome(released);
      return outcome(await seriesRoleService.unneedEveryVisit(ctx, op.id));
    }
    const of = (column: string) => text(op.data?.[column]);
    const place = {
      id: op.id,
      groupId: of("group_id") ?? "",
      seriesId: of("series_id") ?? "",
      // Any text: the service refuses one that isn't a role (`seriesRoleService:invalid`).
      role: of("role") as EntryRole,
    };
    const userId = of("user_id");
    const who = { userId, contactId: of("contact_id") };
    if (!userId && !who.contactId) return outcome(await seriesRoleService.needEveryVisit(ctx, place));
    const fromSeriesId = of("from_series_id");
    if (!fromSeriesId || userId?.toLowerCase() === ctx.authUser.id.toLowerCase())
      return outcome(await seriesRoleService.putOnEveryVisit(ctx, { ...place, ...who }));
    // Its series PUT in this request, or (the device's flag) in an earlier one of the same drain.
    const madeInUpload = !!ctx.seriesPut?.has(place.seriesId) || op.metadata === SERIES_SENT_METADATA;
    return outcome(await seriesRoleService.copyHolder(ctx, { ...place, ...who, fromSeriesId, madeInUpload }));
  },
};

// care_recipient: read-only, except "No known allergies" and "No known
// conditions": a PATCH of only one of them sets or clears it.
const NO_KNOWN = {
  no_known_allergies_at: recipientAllergyService.setNoKnownAllergies,
  no_known_conditions_at: recipientConditionService.setNoKnownConditions,
} as const;

const careRecipient: UploadEntry = {
  columns: columnsOf({
    content: Object.keys(NO_KNOWN),
    serverSet: words(
      "group_id name preferred_name time_zone date_of_birth code_status blood_type primary_language pronouns notes " +
        "routine_meals routine_mobility routine_sleep likes dislikes",
    ),
  }),
  handle: async (ctx, op) => {
    const [column, ...rest] = Object.keys(op.data ?? {});
    if (op.op !== "PATCH" || rest.length > 0 || !column || !Object.hasOwn(NO_KNOWN, column))
      return readOnly(op.table, op.op);
    const set = NO_KNOWN[column as keyof typeof NO_KNOWN];
    return outcome(await set(ctx, op.id, timestamp(op.data?.[column])));
  },
};

// condition_manager: who manages a condition. Each link and unlink is
// recorded in the change entry of its save's time (the device's
// `updated_at`), so one save's links are one entry. A DELETE carries no data,
// so the device first PATCHes the link's `updated_at` to the save's time:
// that PATCH is the unlink, and the DELETE after it a replay.
const UNLINK_STAMP_COLUMNS = new Set(["updated_at", "updated_by"]);

const conditionManager: UploadEntry = {
  columns: columnsOf({ fixed: ["group_id", "condition_id", "provider_id"] }),
  handle: async (ctx, op) => {
    const data = op.data ?? {};
    const changedAt = text(data.updated_at);
    if (op.op === "PATCH") {
      const columns = Object.keys(data);
      if (!columns.includes("updated_at") || !columns.every((c) => UNLINK_STAMP_COLUMNS.has(c)))
        return readOnly("condition_manager", op.op);
      return outcome(await recipientConditionService.unlinkManager(ctx, op.id, { changedAt }));
    }
    if (op.op === "DELETE") return outcome(await recipientConditionService.unlinkManager(ctx, op.id));
    const of = (column: string) => text(data[column]) ?? "";
    const link = {
      id: op.id,
      groupId: of("group_id"),
      conditionId: of("condition_id"),
      providerId: of("provider_id"),
    };
    return outcome(
      await recipientConditionService.linkManager(ctx, link, {
        changedAt: changedAt ?? text(data.created_at),
      }),
    );
  },
};

// ---------------------------------------------------------------------------
// The registry. A Map, so only its own keys are tables: `constructor`,
// `__proto__` and any other name are refused as read-only.
// ---------------------------------------------------------------------------

export const UPLOAD_REGISTRY: ReadonlyMap<string, UploadEntry> = new Map([
  ["timeline_entry", timelineEntry],
  ["note_document", noteDocument],
  ["note_update", noteUpdate],
  ["provider", provider],
  ["provider_place", providerPlace],
  ["timeline_entry_provider", entryProvider],
  ["medication", medication],
  ["medication_pass", medicationPass],
  ["recipient_allergy", recipientAllergy],
  ["care_recipient", careRecipient],
  ["care_period", carePeriod],
  ["todo", todo],
  ["recipient_condition", recipientCondition],
  ["medication_condition", medicationCondition],
  ["condition_manager", conditionManager],
  ["appointment_series", appointmentSeries],
  ["symptom_type", symptomType],
  ["timeline_entry_todo", entryTodo],
  ["tag", tag],
  ["record_tag", recordTag],
  ["timeline_entry_member", entryMember],
  ["timeline_entry_need", entryNeed],
  ["group_role", groupRole],
  ["appointment_series_role", seriesRole],
  ["timeline_entry_event", entryEvent],
  ["timeline_entry_medication", entryMedication],
  ["printed_sheet", printedSheet],
]);

/** One op through its table's handler; any other table is read-only. */
export const applyOp = (ctx: Ctx, op: CrudOp): Promise<Outcome> =>
  UPLOAD_REGISTRY.get(op.table)?.handle(ctx, op) ?? Promise.resolve(readOnly(op.table, op.op));
