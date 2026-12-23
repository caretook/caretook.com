import type { ConnectorImportKind, Tx } from "../db";
import type { AppError } from "../errors";
import type { ConnectorImportUse } from "../models";
import type { ServiceContext } from "./types";

import { isManagerRole, isWriterRole, SYSTEM_USER } from "../constants";
import { isClash, withTransaction } from "../db";
import {
  CONNECTOR_IMPORT_KINDS,
  CONNECTOR_IMPORT_UNDO_DAYS,
} from "../db/schema/connectors/connectorImportKey";
import { DAY_MS } from "../domain/core/time";
import { isError, newError } from "../errors";
import {
  careGroupMemberModel,
  connectorImportKeyModel,
  connectorImportModel,
  connectorImportUseModel,
  medicationModel,
  providerModel,
  providerPlaceModel,
} from "../models";
import * as carePeriodService from "./carePeriodService";
import * as careRecipientDetailsService from "./careRecipientDetailsService";
import * as medicationPassService from "./medicationPassService";
import * as medicationService from "./medicationService";
import * as providerService from "./providerService";
import * as recipientAllergyService from "./recipientAllergyService";
import * as recipientConditionService from "./recipientConditionService";
import * as timelineEntryService from "./timelineEntryService";
import * as todoService from "./todoService";

// The undo of one import (connector_import): what it added is deleted for the
// whole group, each kind's records at once through its own service
// (`removeMany`), all in one transaction. A record changed since, or that a live one
// needs, stays (connectorImportUseModel), so nobody's later work is lost. A
// delete wipes the content, so an undo has no undo; it forgets the records'
// keys instead, and the same import can add them again.

/** Why a record stays: changed since the import, named by a live record, or only an owner's or admin's to remove. */
export type UndoKeptReason = "changed" | "neededBy" | "managersOnly";

/** What an undo did with one record the import added; `gone`: deleted before the undo. */
export type UndoAnswer = {
  kind: ConnectorImportKind;
  externalId: string;
  recordId: string;
} & ({ outcome: "removed" | "gone" } | { outcome: "kept"; reason: UndoKeptReason });

export type UndoResult = {
  /** One per record the import still has a key for, in the order they were added. */
  records: UndoAnswer[];
  /** Whether an allergy was removed: "No known allergies", which adding one cleared, isn't set again. */
  allergyRemoved: boolean;
  /** Whether a condition was removed: the same for "No known conditions". */
  conditionRemoved: boolean;
};

/** An import the actor could undo now. */
export type UndoableImport = {
  id: string;
  /** When its first call ran. */
  createdAt: string;
  clientName: string;
  /** Who ran it (`name` null when they gave none), or null once they left the group. */
  importedBy: { name: string | null } | null;
  /** How many records it added and still has keys for, by kind, in CONNECTOR_IMPORT_KINDS' order. */
  counts: { kind: ConnectorImportKind; count: number }[];
};

type TxContext = ServiceContext & { tx: Tx };
/** Outside contacts live in one list of the recipient's details, so a save of that list removes them. */
type RemovedByKind = Exclude<ConnectorImportKind, "outsideContact">;

type RemoveMany = (ctx: TxContext, groupId: string, ids: readonly string[]) => Promise<unknown>;

/** Med times go one by one: each delete rewrites schedules, and a group has few (MEDICATION_PASS_LIMITS). */
const removeMedTimes: RemoveMany = async (ctx, _groupId, ids) => {
  for (const id of ids) {
    const removed = await medicationPassService.remove(ctx, id);
    if (isError(removed)) return removed;
  }
  return null;
};

const REMOVE: Record<RemovedByKind, RemoveMany> = {
  note: timelineEntryService.removeMany,
  event: timelineEntryService.removeMany,
  nutrition: timelineEntryService.removeMany,
  labResults: timelineEntryService.removeMany,
  vitals: timelineEntryService.removeMany,
  symptom: timelineEntryService.removeMany,
  dose: timelineEntryService.removeMany,
  todo: todoService.removeMany,
  allergy: recipientAllergyService.removeMany,
  carePeriod: carePeriodService.removeMany,
  medication: medicationService.removeMany,
  condition: recipientConditionService.removeMany,
  medTime: removeMedTimes,
  provider: providerService.removeMany,
};

/** The kinds other records name, each after every kind that names it. */
const NAMED: readonly RemovedByKind[] = ["event", "medication", "condition", "medTime", "provider"];
/** The order records go in: what names others first (todos before entries, which they can name too). */
const REMOVE_ORDER: readonly RemovedByKind[] = [
  "todo",
  ...CONNECTOR_IMPORT_KINDS.filter(
    (kind): kind is RemovedByKind =>
      kind !== "outsideContact" && kind !== "todo" && !NAMED.some((named) => named === kind),
  ),
  ...NAMED,
];

const notFound = () => newError({ code: "connectorImportUndoService:notFound" });

type Outcome = ConnectorImportUse | "managersOnly";

/**
 * The imports of `groupId` the actor could undo now, newest first: begun
 * within CONNECTOR_IMPORT_UNDO_DAYS and with keys left, a writer's own, and
 * every member's for owners and admins. None for anyone else.
 */
export const list = async (ctx: ServiceContext, groupId: string): Promise<UndoableImport[] | AppError> => {
  if (!ctx.authUser) return [];
  const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx: ctx.tx });
  if (isError(role)) return role;
  if (!isWriterRole(role)) return [];
  const rows = await connectorImportModel.countsByKind(groupId, {
    since: new Date(Date.now() - CONNECTOR_IMPORT_UNDO_DAYS * DAY_MS).toISOString(),
    importedBy: isManagerRole(role) ? undefined : ctx.authUser.id,
    tx: ctx.tx,
  });
  if (isError(rows)) return rows;
  const imports = new Map<string, UndoableImport>();
  for (const { id, createdAt, clientName, memberId, memberName, kind, count } of rows) {
    const found = imports.get(id) ?? {
      id,
      createdAt,
      clientName,
      importedBy: memberId ? { name: memberName } : null,
      counts: [],
    };
    found.counts.push({ kind, count });
    imports.set(id, found);
  }
  const placeOf = (c: { kind: ConnectorImportKind }) => CONNECTOR_IMPORT_KINDS.indexOf(c.kind);
  for (const { counts } of imports.values()) counts.sort((x, y) => placeOf(x) - placeOf(y));
  return [...imports.values()];
};

/** Of the outside `contacts`, what becomes of each: the free ones leave the recipient's list, an owner's or admin's act. */
const removeContacts = async (
  ctx: TxContext,
  groupId: string,
  contacts: readonly { id: string; addedAt: string }[],
  isManager: boolean,
): Promise<Map<string, Outcome> | AppError> => {
  // Read once: removing one changes the details, which is all that dates the others.
  const uses = await connectorImportUseModel.contactUsesOf(groupId, contacts, ctx.tx);
  if (isError(uses)) return uses;
  if (!isManager) return new Map([...uses].map(([id, use]) => [id, use === "gone" ? use : "managersOnly"]));
  const free = new Set([...uses].filter(([, use]) => use === "free").map(([id]) => id));
  if (free.size) {
    const saved = await careRecipientDetailsService.changeOutsideContacts(ctx, groupId, (stored) =>
      stored
        .filter((c) => !free.has(c.id))
        .map(({ id, name, relationship, phone }) => ({ id, name, relationship, phone })),
    );
    if (isError(saved)) return saved;
  }
  return uses;
};

/** One try of `undo`: its whole transaction, keeping nothing outside it. */
const tryUndo = (ctx: ServiceContext, groupId: string, importId: string): Promise<UndoResult | AppError> =>
  withTransaction(async (tx) => {
    if (!ctx.authUser) return notFound();
    // Locked first of all, as a joining call does: the two run one after the other.
    const found = await connectorImportModel.lockForGroup(groupId, importId, tx);
    if (isError(found)) return found;
    // Read after the wait for that lock, during which the role can change.
    const role = await careGroupMemberModel.getRole(groupId, ctx.authUser.id, { tx });
    if (isError(role)) return role;
    if (!isWriterRole(role)) return notFound();
    if (!found || (found.importedBy !== ctx.authUser.id && !isManagerRole(role))) return notFound();
    if (Date.parse(found.createdAt) < Date.now() - CONNECTOR_IMPORT_UNDO_DAYS * DAY_MS)
      return newError({ code: "connectorImportUndoService:tooOld" });

    const keys = await connectorImportKeyModel.keysOfImport(importId, tx);
    if (isError(keys)) return keys;
    // All a call wrote, its keys too, carries one time.
    const times = [...new Set(keys.map((k) => k.createdAt))];
    const idsOf = (kind: ConnectorImportKind) => keys.filter((k) => k.kind === kind).map((k) => k.recordId);
    const txCtx = { authUser: ctx.authUser, tx };
    const outcomes = new Map<string, Outcome>();

    // Before any record, and so before any row lock: a dose being written now is then seen to need its medication.
    if (idsOf("medication").length) {
      const locked = await medicationModel.lockForDoses(groupId, "exclusive", tx);
      if (isError(locked)) return locked;
    }

    // Before any record: their list is under the members' locks, which other writes take first.
    const contacts = keys
      .filter((k) => k.kind === "outsideContact")
      .map((k) => ({ id: k.recordId, addedAt: k.createdAt }));
    if (contacts.length) {
      const uses = await removeContacts(txCtx, groupId, contacts, isManagerRole(role));
      if (isError(uses)) return uses;
      for (const [id, outcome] of uses) outcomes.set(id, outcome);
    }

    /** Ask about records of one kind, now that what named them is gone, and remove the free ones. */
    const removeFree = async (kind: RemovedByKind, ids: readonly string[]) => {
      const uses = await connectorImportUseModel.useOf(groupId, kind, ids, times, tx);
      if (isError(uses)) return uses;
      const freeIds = () => [...uses].filter(([, use]) => use === "free").map(([id]) => id);
      if (freeIds().length && (kind === "medication" || kind === "condition")) {
        const changes = await connectorImportUseModel.changeEntriesOf(groupId, kind, freeIds(), times, tx);
        if (isError(changes)) return changes;
        // Its own "started" or "added" entry goes with the record, so work on that entry since keeps both.
        const changeIds = changes.map((c) => c.id);
        const changeUses = await connectorImportUseModel.useOf(groupId, "note", changeIds, times, tx);
        if (isError(changeUses)) return changeUses;
        for (const { id, recordId } of changes) {
          const use = changeUses.get(id);
          if (use === "changed" || use === "neededBy") uses.set(recordId, "changed");
        }
        const going = changes.filter(
          ({ id, recordId }) => uses.get(recordId) === "free" && changeUses.get(id) === "free",
        );
        const goingIds = going.map((c) => c.id);
        const removed = await timelineEntryService.removeMany(txCtx, groupId, goingIds);
        if (isError(removed)) return removed;
      }
      if (freeIds().length) {
        const removed = await REMOVE[kind](txCtx, groupId, freeIds());
        if (isError(removed)) return removed;
      }
      for (const [id, use] of uses) outcomes.set(id, use);
      return null;
    };

    for (const kind of REMOVE_ORDER) {
      const ids = idsOf(kind);
      if (!ids.length) continue;
      let batches = [ids];
      if (kind === "provider") {
        // Those at a place before the places they name: people, then labs, then the rest.
        const inGroup = { groupId: { type: "eq" as const, value: groupId } };
        const links = await providerPlaceModel.list({
          authUser: SYSTEM_USER,
          tx,
          filter: { ...inGroup, providerId: { type: "inArray", value: ids } },
        });
        if (isError(links)) return links;
        const labs = await providerModel.list({
          authUser: SYSTEM_USER,
          tx,
          filter: { ...inGroup, id: { type: "inArray", value: ids }, type: { type: "eq", value: "lab" } },
        });
        if (isError(labs)) return labs;
        const atPlace = new Set(links.data.map((l) => l.providerId));
        const isLab = new Set(labs.data.map((p) => p.id));
        const batchOf = (id: string) => (!atPlace.has(id) ? 2 : isLab.has(id) ? 1 : 0);
        batches = [0, 1, 2].map((batch) => ids.filter((id) => batchOf(id) === batch));
      }
      for (const batch of batches) {
        const failed = await removeFree(kind, batch);
        if (failed) return failed;
      }
    }

    const records = keys.map(({ kind, externalId, recordId }): UndoAnswer => {
      const outcome = outcomes.get(recordId) ?? "gone";
      const record = { kind, externalId, recordId };
      if (outcome === "gone") return { ...record, outcome };
      return outcome === "free"
        ? { ...record, outcome: "removed" }
        : { ...record, outcome: "kept", reason: outcome };
    });
    const forgotten = await connectorImportKeyModel.removeKeysOf(
      groupId,
      records.filter((r) => r.outcome !== "kept").map((r) => r.recordId),
      tx,
    );
    if (isError(forgotten)) return forgotten;
    const removedOne = (kind: ConnectorImportKind) =>
      records.some((r) => r.kind === kind && r.outcome === "removed");
    return { records, allergyRemoved: removedOne("allergy"), conditionRemoved: removedOne("condition") };
  }, ctx);

/**
 * Delete what the import `importId` added to `groupId`, for the whole group:
 * for the member who ran it while they are a writer, and for the group's
 * owners and admins. Anyone else, and another group's import, gets
 * `notFound`; one begun over CONNECTOR_IMPORT_UNDO_DAYS ago `tooOld`.
 * Returns what became of each record (UndoAnswer). A kept one keeps its key,
 * so a later undo can remove it once it is free; the others' keys go.
 *
 * A deadlock with another write runs it once more, from the start, unless it
 * is in a caller's transaction, whose own locks may be what clashed.
 */
export const undo = async (
  ctx: ServiceContext,
  groupId: string,
  importId: string,
): Promise<UndoResult | AppError> => {
  const res = await tryUndo(ctx, groupId, importId);
  return !ctx.tx && isClash(res) ? tryUndo(ctx, groupId, importId) : res;
};
