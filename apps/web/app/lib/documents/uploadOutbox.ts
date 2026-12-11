import type { Computed } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { DeviceRow, recipientDocuments } from "../sync/schema";
import type { DocumentTarget } from "./addDocument";
import type { WaitingFile } from "./deviceFiles";

import { ORPCError } from "@orpc/client";
import { useMemo, useSyncExternalStore } from "react";
import { rpc } from "../core/rpc";
import { syncUserId } from "../sync/index";
import { beginFields, noConnection, upload, UploadFailed } from "./addDocument";
import {
  markBegun,
  markRefused,
  onWaitingChange,
  restoreWaiting,
  settle,
  wait,
  waiting,
  waitingFile,
  waitingFileKey,
} from "./deviceFiles";
import { FILE_AAD, open, PREVIEW_AAD, seal, wrapFileKey } from "./documentFile";
import { groupKeyFor } from "./groupKey";

// The outbox: files added offline (`addDocument`'s `whenOffline: "wait"`),
// stored sealed in `deviceFiles` until they upload. The drain takes the open
// user's entries oldest first: the group key, the file key wrapped under it
// (once, kept with the entry, so a repeat `begin` is the same document's),
// `begin`, the PUTs, `confirm`, then the entry goes. A file on a note or
// event waits until PowerSync's upload queue is empty, so the entry it's on
// reaches the server first. No connection, a store that says no or a server
// fault leave the entry for the next drain; any other refusal stays on it
// (`refused`, its code) until someone removes it. Logs name the document id
// only, never a key or byte.

/** How long the server holds a pending row for its adder's repeat `begin` (`PENDING_HOLD_MINUTES`). */
export const BEGIN_HOLD_MS = 60 * 60 * 1000;

/** A waiting file as screens show it: no bytes, no key. */
export type WaitingEntry = {
  id: string;
  groupId: string;
  target: DocumentTarget;
  name: string;
  mime: WaitingFile["mime"];
  addedAt: number;
  /** The server's refusal code (`documentService:groupFull`, say), once it refused it. */
  refused?: string;
};

/** Where screens list waiting files: the profile's documents, or one note's or event's Files. */
export type WaitingTarget = "profile" | { entryId: string };

/** The refusal code of a server answer that won't change by asking again; null for no connection or a fault. */
const refusalCode = (error: unknown): string | null => {
  if (!(error instanceof ORPCError) || error.code === "UNAUTHORIZED") return null;
  if (error.status < 400 || error.status >= 500) return null;
  const code = (error.data as { code?: unknown } | undefined)?.code;
  return typeof code === "string" ? code : String(error.code);
};

/** How many changes wait in PowerSync's upload queue. */
const queueLength = (db: SyncDb) =>
  db.powersync.get<Computed<{ n: number }>>("SELECT count(*) AS n FROM ps_crud").then((row) => Number(row.n));

/** Whether document `id`'s row has reached this device: it was added, its answer lost on the way back. */
const arrived = async (db: SyncDb, id: string) =>
  (
    await db.powersync.getAll<DeviceRow<typeof recipientDocuments, "id">>(
      "SELECT id FROM recipient_document WHERE id = ?",
      [id],
    )
  ).length > 0;

/** The entry's file and preview sealed again under a new id, with the file key they already have. */
const resealed = async (userId: string, entry: WaitingFile) => {
  const id = crypto.randomUUID();
  const fileKey = await waitingFileKey(entry);
  const reseal = async (sealed: Uint8Array<ArrayBuffer>, from: string, to: string) =>
    seal(fileKey, await open(fileKey, sealed, from), to);
  const file = await reseal(entry.file, FILE_AAD(entry.id), FILE_AAD(id));
  const preview = entry.preview && (await reseal(entry.preview, PREVIEW_AAD(entry.id), PREVIEW_AAD(id)));
  const { target, name, audience, groupId, mime } = entry;
  const stored = await wait(
    { userId, id, groupId, mime, target, name, ...(audience ? { audience } : {}), file, preview, fileKey },
    { addedAt: entry.addedAt },
  );
  if (!stored) return null;
  await settle(userId, entry.id);
  return waitingFile(userId, id);
};

/** What became of one entry: `stop` ends the drain (no connection), `next` goes on to the next entry. */
type Outcome = "stop" | "next";

const uploadOne = async (db: SyncDb, userId: string, entry: WaitingFile, again = true): Promise<Outcome> => {
  const { id, groupId } = entry;
  const context = { context: { forUser: userId } };
  try {
    const groupKey = await groupKeyFor(groupId);
    let begun = entry.begun;
    if (!begun) {
      begun = { at: Date.now(), wrappedKey: await wrapFileKey(groupKey, await waitingFileKey(entry), id) };
      await markBegun(userId, id, begun);
    }
    const links = await rpc.documents.begin(
      {
        ...beginFields(entry),
        mime: entry.mime,
        fileBytes: entry.file.byteLength,
        previewBytes: entry.preview?.byteLength ?? null,
        wrappedKey: begun.wrappedKey,
      },
      context,
    );
    await upload(links.fileUploadUrl, links.uploadHeaders, entry.file);
    if (entry.preview && links.previewUploadUrl)
      await upload(links.previewUploadUrl, links.uploadHeaders, entry.preview);
    await rpc.documents.confirm({ id }, context);
    await settle(userId, id);
    return "next";
  } catch (error) {
    if (error instanceof UploadFailed) {
      console.warn(`Outbox: the store answered ${error.status} for document ${id}; it waits`);
      return "next";
    }
    const code = refusalCode(error);
    if (!code) {
      // No connection, or no session: nothing else gets through either.
      const blocked = noConnection(error) || (error instanceof ORPCError && error.code === "UNAUTHORIZED");
      console.warn(`Outbox: document ${id} waits for the next drain`, blocked ? "" : error);
      return blocked ? "stop" : "next";
    }
    if (code === "documentService:exists") {
      if (await arrived(db, id)) {
        await settle(userId, id);
        return "next";
      }
      // Past the hold the server's pending row isn't this entry's any more: it goes as a new document.
      if (again && entry.begun && Date.now() - entry.begun.at > BEGIN_HOLD_MS) {
        const next = await resealed(userId, entry);
        return next ? uploadOne(db, userId, next, false) : "next";
      }
      return "next";
    }
    // A partial upload the server dropped: the next `begin` starts it afresh.
    if (code === "documentService:sizeMismatch") return "next";
    // The note or event it's on may still be on its way up.
    if (code === "documentService:notFound" && (await queueLength(db)) > 0) return "next";
    console.warn(`Outbox: document ${id} was refused (${code})`);
    await markRefused(userId, id, code);
    return "next";
  }
};

const drainOnce = async (db: SyncDb, userId: string) => {
  for (const entry of await waiting(userId)) {
    if (!navigator.onLine || syncUserId() !== userId) return;
    if (entry.refused) continue;
    if ("entryId" in entry.target && (await queueLength(db)) > 0) continue;
    // Removed meanwhile (its Remove, or another tab's drain).
    const current = await waitingFile(userId, entry.id);
    if (!current || current.refused) continue;
    if ((await uploadOne(db, userId, current)) === "stop") return;
  }
};

/** One drain at a time across this device's tabs, where the browser can say so. */
const oneAtATime = async (work: () => Promise<void>): Promise<void> => {
  if (typeof navigator.locks?.request === "function") await navigator.locks.request("caretook-outbox", work);
  else await work();
};

let tail: Promise<void> = Promise.resolve();
let next: Promise<void> | null = null;

/**
 * Upload `userId`'s waiting files, oldest first. One drain runs at a time;
 * asked while one runs, one more follows it (asks meanwhile share it).
 */
export const drainOutbox = (db: SyncDb, userId: string): Promise<void> => {
  if (next) return next;
  const drain = tail
    .then(() => {
      next = null;
      return oneAtATime(() => drainOnce(db, userId));
    })
    .catch((error: unknown) => console.warn("Outbox: the drain failed", error));
  next = drain;
  tail = drain;
  return drain;
};

// The open user's waiting files, for screens: read on first use and after each change.
type Snapshot = { userId: string | null; entries: readonly WaitingEntry[] };
const NONE: readonly WaitingEntry[] = [];
let snapshot: Snapshot = { userId: null, entries: NONE };
const readers = new Set<() => void>();
let loads = 0;

const toEntry = ({ id, groupId, target, name, mime, addedAt, refused }: WaitingFile): WaitingEntry => ({
  id,
  groupId,
  target,
  name,
  mime,
  addedAt,
  ...(refused ? { refused } : {}),
});

const refresh = async () => {
  const userId = syncUserId();
  const load = ++loads;
  const entries = userId ? (await waiting(userId)).map(toEntry) : NONE;
  if (load !== loads) return;
  snapshot = { userId, entries };
  for (const reader of readers) reader();
};

const loadFailed = (error: unknown) => console.warn("Outbox: couldn't read the waiting files", error);

let unwatch: (() => void) | null = null;

const subscribe = (reader: () => void) => {
  readers.add(reader);
  unwatch ??= onWaitingChange(() => void refresh().catch(loadFailed));
  if (snapshot.userId !== syncUserId()) refresh().catch(loadFailed);
  return () => {
    readers.delete(reader);
    if (readers.size === 0) {
      unwatch?.();
      unwatch = null;
      snapshot = { userId: null, entries: NONE };
    }
  };
};

const entriesNow = () =>
  snapshot.userId !== null && snapshot.userId === syncUserId() ? snapshot.entries : NONE;

/** The open user's waiting files, oldest first, live. */
const useAllWaiting = () => useSyncExternalStore(subscribe, entriesNow, () => NONE);

const atTarget = (entry: WaitingEntry, target: WaitingTarget) =>
  target === "profile"
    ? !("entryId" in entry.target)
    : "entryId" in entry.target && entry.target.entryId === target.entryId;

/** The open user's files waiting to upload to `groupId` at `target` (refused ones too), oldest first, live. */
export const useWaiting = (groupId: string, target: WaitingTarget) => {
  const all = useAllWaiting();
  const entryId = target === "profile" ? null : target.entryId;
  return useMemo(
    () =>
      all.filter((entry) => entry.groupId === groupId && atTarget(entry, entryId ? { entryId } : "profile")),
    [all, groupId, entryId],
  );
};

/** How many files wait to upload for the open user, live (refused ones too: sign-out deletes them all the same). */
export const useWaitingCount = () => useAllWaiting().length;

/**
 * Remove the open user's waiting file `id` (refused, say): resolves to what
 * was removed, for `rewait`, or null when it was gone already.
 */
export const discardWaiting = async (id: string): Promise<WaitingFile | null> => {
  const userId = syncUserId();
  if (!userId) return null;
  const entry = await waitingFile(userId, id);
  if (entry) await settle(userId, id);
  return entry;
};

/** The Undo of `discardWaiting`: the file waits again, as it was. False once its user's files were wiped. */
export const rewait = (entry: WaitingFile) => restoreWaiting(entry);
