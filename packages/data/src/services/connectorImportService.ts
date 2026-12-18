import type { ConnectorImportKind, Tx } from "../db";
import type { AppError } from "../errors";
import type { ServiceContext } from "./types";

import { isWriterRole, SYSTEM_USER } from "../constants";
import { isUniqueRefusal, withTransaction } from "../db";
import { isError, newError } from "../errors";
import { careGroupMemberModel, connectorImportKeyModel } from "../models";
import { rejectError } from "../permissions";

// An assistant's import of records into one care group, each under the id
// it gave the record (its key, per group and kind). It knows nothing of
// kinds: the caller gives it the writer for each record. A known key adds
// nothing and answers with its record; an unknown one runs the writer and
// stores the key in one savepoint, so a refused record leaves neither and a
// re-run picks up exactly what's missing. Keys are the system's: the actor's
// right to write in the group is checked before any key is read.

/** A record to import: its kind and the assistant's id for it, plus whatever the writer needs. */
export type ImportItem = {
  kind: ConnectorImportKind;
  externalId: string;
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
  error?: AppError;
};

export type ImportOptions<T extends ImportItem> = {
  /** Add one record in `txCtx` (a savepoint of the import); an error refuses it alone. */
  write: (txCtx: ServiceContext & { tx: Tx }, item: T) => Promise<ImportWritten | AppError>;
  /** Of `ids` of one kind, those whose records are still live. */
  isLive: (
    txCtx: ServiceContext & { tx: Tx },
    kind: ConnectorImportKind,
    ids: string[],
  ) => Promise<Iterable<string> | AppError>;
};

const keyOf = (kind: ConnectorImportKind, externalId: string) => `${kind}\u0000${externalId}`;

const at = (error: AppError, index: number | null): AppError => {
  error.meta = { ...error.meta, index };
  return error;
};

/**
 * Import `items` into `groupId` as the member in `ctx`, in one transaction.
 * Refused as a whole (`meta.index` null) unless the member may write there.
 * Returns one answer per item, in order: `added` (written, key stored),
 * `alreadyThere` (a known key, or the writer's own duplicate, or a key a
 * racing run stored first; `deleted` when its record is gone) or `refused`
 * (the writer's error, `meta.index` the item's index; nothing kept).
 */
export const importEach = <T extends ImportItem>(
  ctx: ServiceContext,
  groupId: string,
  items: readonly T[],
  { write, isLive }: ImportOptions<T>,
): Promise<ImportAnswer[] | AppError> =>
  withTransaction(async (tx) => {
    if (!ctx.authUser) return at(rejectError(ctx.authUser), null);
    const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
    if (isError(role)) return role;
    if (!isWriterRole(role)) return at(rejectError(ctx.authUser), null);

    const txCtx = { authUser: ctx.authUser, tx };
    const answers: ImportAnswer[] = items.map(({ kind, externalId, error }, index) =>
      error
        ? { index, kind, externalId, outcome: "refused", error: at(error, index) }
        : { index, kind, externalId, outcome: "added" },
    );
    const open = answers.filter((a) => a.outcome !== "refused");
    if (!open.length) return answers;

    // Every key at once; then which known records are still live, per kind.
    const found = await connectorImportKeyModel.findKeys(
      groupId,
      [...new Set(open.map((a) => a.externalId))],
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

    // Written in key order, whatever the items' order: two runs storing the
    // same keys then wait on each other in one order and never deadlock.
    const inKeyOrder = [...open].sort((x, y) =>
      x.kind !== y.kind
        ? x.kind < y.kind
          ? -1
          : 1
        : x.externalId !== y.externalId
          ? x.externalId < y.externalId
            ? -1
            : 1
          : x.index - y.index,
    );
    for (const a of inKeyOrder) {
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
          const res = await write({ authUser: ctx.authUser, tx: sp }, items[a.index]!);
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
        a.error = at(refusal, a.index);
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
    return answers;
  }, ctx);
