import type { ConnectorImportKind, Tx } from "../db";
import type { AppError } from "../errors";
import type { ServiceContext } from "./types";

import { isWriterRole, SYSTEM_USER } from "../constants";
import { isClash, isUniqueRefusal, withTransaction } from "../db";
import {
  CONNECTOR_IMPORT_RECORDS_MAX,
  CONNECTOR_IMPORT_UNDO_DAYS,
} from "../db/schema/connectors/connectorImportKey";
import { DAY_MS } from "../domain/core/time";
import { atIndex, isError, newError } from "../errors";
import {
  careGroupMemberModel,
  connectorImportKeyModel,
  connectorImportModel,
  medicationModel,
} from "../models";
import { rejectError } from "../permissions";

// An assistant's import of records into one care group, each under the id
// it gave the record (its key, per group and kind). Of kinds it knows only
// which are written first, so that records can name each other by key in any
// order: the caller gives it the writer for each record. A known key adds
// nothing and answers with its record; an unknown one runs the writer and
// stores the key in one savepoint, so a refused record leaves neither and a
// re-run picks up exactly what's missing. Keys are the system's: the actor's
// right to write in the group is checked before any key is read.
// What a call adds is tied to an import (connector_import), which the first
// call that adds something makes and the same member's later calls can join.

/** The key of a record another one names: its kind and the assistant's id for it. */
export type ImportLink = { kind: ConnectorImportKind; externalId: string };

/** A record to import: its kind and the assistant's id for it, plus whatever the writer needs. */
export type ImportItem = {
  kind: ConnectorImportKind;
  externalId: string;
  /** The records it names by key: the writer asks `idOf` for their ids. */
  links?: readonly ImportLink[];
  /**
   * Its place among the others of its kind, which it can name: those of a
   * lower rank are written first. Read from the record alone; none is 0.
   */
  after?: number;
  /** Set when the caller already refused the item (its shape): answered as is, nothing written. */
  error?: AppError;
};

/** What a writer did: the record's id, and whether it was already there (today's duplicate answer). */
export type ImportWritten = { id: string; alreadyThere?: boolean };

export type ImportAnswer = {
  index: number;
  kind: ConnectorImportKind;
  externalId: string;
  outcome: "added" | "alreadyThere" | "refused";
  id?: string;
  /** A known key whose record is no longer live. */
  deleted?: boolean;
  /** In a trial: already there only as a record this same call would add, so it has no id. */
  repeatInCall?: boolean;
  error?: AppError;
};

/** An import's answers, one per item in order, and the id of the import its added records are tied to. */
export type ImportResult = {
  /** Null when nothing was added and no import was joined, and always in a trial. */
  importId: string | null;
  answers: ImportAnswer[];
};

export type ImportOptions<T extends ImportItem> = {
  /** The assistant's name, kept with the import this call makes. */
  clientName: string;
  /**
   * The import to join, from an earlier call's answer: the member's own, begun
   * within CONNECTOR_IMPORT_UNDO_DAYS and with room for this call's new records.
   */
  importId?: string;
  /**
   * A trial: the same import, undone at its end. It answers as the import
   * would, but with no id of a record it wrote, since none is kept.
   */
  dryRun?: boolean;
  /**
   * Called as each try starts, the first one too: an import that clashed with
   * another runs again, and what `write` noted in the undone try no longer holds.
   */
  onStart?: () => void;
  /**
   * Add one record in `txCtx` (a savepoint of the import); an error refuses it alone.
   * `idOf` is the record a key names, of those stored before and so far in this
   * import (live or not), or undefined: among the item's `links`, or the import's own.
   */
  write: (
    txCtx: ServiceContext & { tx: Tx },
    item: T,
    idOf: (kind: ConnectorImportKind, externalId: string) => string | undefined,
  ) => Promise<ImportWritten | AppError>;
  /** Of `ids` of one kind, those whose records are still live. */
  isLive: (
    txCtx: ServiceContext & { tx: Tx },
    kind: ConnectorImportKind,
    ids: string[],
  ) => Promise<Iterable<string> | AppError>;
};

const keyOf = (kind: ConnectorImportKind, externalId: string) => `${kind}\u0000${externalId}`;

/** The kinds others name, in the order they're written; every other kind comes after, all alike. */
const WRITTEN_FIRST: readonly ConnectorImportKind[] = [
  "provider",
  "medTime",
  "condition",
  "medication",
  "event",
];
const rankOf = (kind: ConnectorImportKind) => {
  const rank = WRITTEN_FIRST.indexOf(kind);
  return rank === -1 ? WRITTEN_FIRST.length : rank;
};

const compareText = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);

/** A trial's answers: the ids of records it wrote, which its rollback takes away, left out. */
const trialAnswers = (answers: readonly ImportAnswer[]) => {
  const wrote = new Set(answers.filter((a) => a.outcome === "added").map((a) => keyOf(a.kind, a.id!)));
  return answers.map(({ id, ...a }): ImportAnswer => {
    if (id === undefined) return a;
    if (!wrote.has(keyOf(a.kind, id))) return { ...a, id };
    return a.outcome === "alreadyThere" ? { ...a, repeatInCall: true } : a;
  });
};

/**
 * The import `importId` the member may join, locked first of all, so this call
 * and another on the same import (or its undo) run one after the other.
 */
const lockOwnImport = async (groupId: string, importId: string, userId: string, tx: Tx) => {
  const joined = await connectorImportModel.lockForGroup(groupId, importId, tx);
  if (isError(joined)) return joined;
  if (joined?.importedBy !== userId)
    return atIndex(newError({ code: "connectorImportService:importNotFound" }), null);
  if (Date.parse(joined.createdAt) < Date.now() - CONNECTOR_IMPORT_UNDO_DAYS * DAY_MS)
    return atIndex(newError({ code: "connectorImportService:importTooOld" }), null);
  return joined;
};

/** One try of `importEach`: its whole transaction, keeping nothing outside it. */
const tryImport = async <T extends ImportItem>(
  ctx: ServiceContext,
  groupId: string,
  items: readonly T[],
  { clientName, importId, dryRun, onStart, write, isLive }: ImportOptions<T>,
): Promise<ImportResult | AppError> => {
  // A trial's own end: returning an error is what rolls a transaction back and drops its after-commit work.
  const undone = newError({ code: "connectorImportService:trialRun" });
  let tried: ImportAnswer[] = [];
  const res = await withTransaction(async (tx) => {
    onStart?.();
    if (!ctx.authUser) return atIndex(rejectError(ctx.authUser), null);
    const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
    if (isError(role)) return role;
    if (!isWriterRole(role)) return atIndex(rejectError(ctx.authUser), null);

    const joined = importId ? await lockOwnImport(groupId, importId, ctx.authUser.id, tx) : undefined;
    if (isError(joined)) return joined;

    const txCtx = { authUser: ctx.authUser, tx };
    const answers: ImportAnswer[] = items.map(({ kind, externalId, error }, index) =>
      error
        ? { index, kind, externalId, outcome: "refused", error: atIndex(error, index) }
        : { index, kind, externalId, outcome: "added" },
    );
    const open = answers.filter((a) => a.outcome !== "refused");
    if (!open.length) return { importId: dryRun ? null : (joined?.id ?? null), answers };

    // A dose's write takes this too, but by then the import holds other records' locks, which an
    // undo or a delete holding this one could want. Before the keys, so those an undo forgot are gone.
    if (open.some((a) => a.kind === "dose")) {
      const locked = await medicationModel.lockForDoses(groupId, "shared", tx);
      if (isError(locked)) return locked;
    }

    // Every key at once, the named records' too; then which known records are still live, per kind.
    const found = await connectorImportKeyModel.findKeys(
      groupId,
      [
        ...new Set(
          open.flatMap((a) => [a.externalId, ...(items[a.index]!.links ?? []).map((l) => l.externalId)]),
        ),
      ],
      tx,
    );
    if (isError(found)) return found;
    const known = new Map(found.map((k) => [keyOf(k.kind, k.externalId), k.recordId]));
    // Keys stored before this call: only their records may since have gone.
    const before = new Set(known.keys());
    const knownByKind = new Map<ConnectorImportKind, string[]>();
    for (const a of open) {
      const id = known.get(keyOf(a.kind, a.externalId));
      if (id !== undefined) knownByKind.set(a.kind, [...(knownByKind.get(a.kind) ?? []), id]);
    }
    const live = new Set<string>();
    for (const [kind, ids] of knownByKind) {
      const res = await isLive(txCtx, kind, [...new Set(ids)]);
      if (isError(res)) return res;
      for (const id of res) live.add(keyOf(kind, id));
    }
    const thereAs = (a: ImportAnswer, id: string) => {
      a.outcome = "alreadyThere";
      a.id = id;
      if (before.has(keyOf(a.kind, a.externalId)) && !live.has(keyOf(a.kind, id))) a.deleted = true;
    };

    const idOf = (kind: ConnectorImportKind, externalId: string) => known.get(keyOf(kind, externalId));

    // Written in one order, whatever the items' order: what others name
    // first, then by key. A record's place comes from the record alone (its
    // kind, its rank among its own kind, its key), never from where
    // it was sent or what is stored, so two runs of the same records wait on
    // each other's keys in one order and don't deadlock.
    const inWriteOrder = [...open].sort(
      (x, y) =>
        rankOf(x.kind) - rankOf(y.kind) ||
        (items[x.index]!.after ?? 0) - (items[y.index]!.after ?? 0) ||
        compareText(x.kind, y.kind) ||
        compareText(x.externalId, y.externalId) ||
        x.index - y.index,
    );
    for (const a of inWriteOrder) {
      const key = keyOf(a.kind, a.externalId);
      const knownId = known.get(key);
      if (knownId !== undefined) {
        // Known before this call, or stored earlier in it (the same key twice).
        thereAs(a, knownId);
        continue;
      }

      let refusal: AppError | undefined;
      const written = await withTransaction(
        async (sp) => {
          const res = await write({ authUser: ctx.authUser, tx: sp }, items[a.index]!, idOf);
          if (isError(res)) {
            refusal = res;
            return res;
          }
          const stored = await connectorImportKeyModel.create({
            authUser: SYSTEM_USER,
            tx: sp,
            data: { groupId, kind: a.kind, externalId: a.externalId, recordId: res.id },
          });
          if (isError(stored)) return stored;
          return res;
        },
        { tx },
      );

      if (!isError(written)) {
        known.set(key, written.id);
        if (written.alreadyThere) thereAs(a, written.id);
        else a.id = written.id;
        continue;
      }
      if (refusal) {
        a.outcome = "refused";
        a.error = atIndex(refusal, a.index);
        continue;
      }
      if (!isUniqueRefusal(written, [connectorImportKeyModel.UNIQUE_KEY])) return written;
      // A racing run stored this key first: its record stands, this one's write is undone.
      const winner = await connectorImportKeyModel.findKey(groupId, a.kind, a.externalId, tx);
      if (isError(winner)) return winner;
      if (!winner) return newError({ code: "connectorImportService:keyLost" });
      known.set(key, winner);
      thereAs(a, winner);
    }
    const added = answers.filter((a) => a.outcome === "added");
    if (joined && added.length) {
      // Counted once written: only what this call added takes room, so one can always be sent again.
      const tied = await connectorImportKeyModel.keysOfImport(joined.id, tx);
      if (isError(tied)) return tied;
      if (tied.length + added.length > CONNECTOR_IMPORT_RECORDS_MAX)
        return atIndex(newError({ code: "connectorImportService:importFull" }), null);
    }
    if (dryRun) {
      tried = trialAnswers(answers);
      return undone;
    }
    if (!added.length) return { importId: joined?.id ?? null, answers };
    const into =
      joined ??
      (await connectorImportModel.create({
        authUser: SYSTEM_USER,
        tx,
        data: { groupId, importedBy: ctx.authUser.id, clientName },
      }));
    if (isError(into)) return into;
    if (!into) return newError({ code: "baseModel:create:nothingCreated" });
    const tiedNow = await connectorImportKeyModel.setImport(into.id, added, tx);
    if (isError(tiedNow)) return tiedNow;
    return { importId: into.id, answers };
  }, ctx);
  // Only that very error stands for the answers: any other failure is one.
  return res === undone ? { importId: null, answers: tried } : res;
};

/**
 * Import `items` into `groupId` as the member in `ctx`, in one transaction.
 * Refused as a whole (`meta.index` null) unless the member may write there.
 * With an `importId` it joins that import, and is refused as a whole when it
 * can't (`importNotFound`, `importTooOld`, `importFull`); without one, a call
 * that adds something begins an import. Only added records are tied to it.
 * Returns the import's id and one answer per item, in order: `added` (written, key stored),
 * `alreadyThere` (a known key, or the writer's own duplicate, or a key a
 * racing run stored first; `deleted` when its record is gone) or `refused`
 * (the writer's error, `meta.index` the item's index; nothing kept).
 * With `dryRun` it answers the same and keeps nothing at all (ImportOptions).
 *
 * Overlapping imports can still take each other's keys in opposite orders (one
 * names a record by key, the other by id, which moves the records naming it):
 * the one Postgres stops is run once more, from the start. Not in a caller's
 * transaction, whose own locks may be what clashed.
 */
export const importEach = async <T extends ImportItem>(
  ctx: ServiceContext,
  groupId: string,
  items: readonly T[],
  options: ImportOptions<T>,
): Promise<ImportResult | AppError> => {
  const res = await tryImport(ctx, groupId, items, options);
  return !ctx.tx && isClash(res) ? tryImport(ctx, groupId, items, options) : res;
};
