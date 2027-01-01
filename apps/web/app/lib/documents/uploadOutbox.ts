import type { FileOwner, FileText } from "@caretook/data/domain";
import type { SyncDb } from "../sync/index";
import type { WaitingFile } from "./deviceFiles";
import type { WaitingEntry } from "./waitingFiles";

import { fileOwnerKey } from "@caretook/data/domain";
import { useMemo } from "react";
import { asksToWait, oneAtATime, refusalCode, refuses } from "../core/outboxRules";
import { rpc } from "../core/rpc";
import { getSync, syncUserId } from "../sync/index";
import { beginFields, ownerOf, upload, UploadFailed } from "./addDocument";
import {
  clearRefused,
  markBegun,
  markConfirmed,
  markConfirming,
  markRefused,
  markRemovalAsked,
  markRemovedThere,
  markRestored,
  markStoreForbidden,
  markUndone,
  markUploaded,
  mayBeThere,
  owedRemovals,
  putBackWaiting,
  settle,
  settleConfirmed,
  takeWaiting,
  TEXT_AAD,
  waiting,
  waitingFile,
  waitingFileKey,
} from "./deviceFiles";
import { open, PREVIEW_AAD, wrapFileKey } from "./documentFile";
import { documentOnDevice, ownerOnItsWay } from "./documents.sync";
import { groupKeyFor } from "./groupKey";
import { inTime } from "./inTime";
import { useAllWaiting } from "./waitingFiles";
import { isNetworkError } from "../sync/networkError";

// The outbox: files added offline (`addDocument`'s `whenOffline: "wait"`), or
// held while the entry or record they're on is on its way up (`addEntryFile`), stored sealed in `deviceFiles` until they upload. The drain takes the open
// user's entries oldest first: the group key, the file key wrapped under it
// (once, kept with the entry, so a repeat `begin` is the same document's),
// `begin`, the PUTs, `confirm`, then the entry is marked confirmed and stays,
// still shown, until its ready row is on the device (or a day has passed): the
// kept-files runner's watch on ready rows settles it as the row arrives
// (`settleArrived`), a drain does too as a fallback, and never begins a
// confirmed entry again. One with a text (what was read from the file) sends it between
// `confirm` and that mark; while it can't, the entry is `uploaded`, never settled, and
// the next drain sends the text alone. It is the file's first text only (`first`): a newer reading
// stored meanwhile stands. A refused text is let go, its file kept; so is one the server
// still fails a day on. An entry keeps its id however long it waits (the server
// holds an unfinished one anew on a repeat `begin`), so a note can place it before
// it uploads. One answered `exists` asks `confirm`, so one whose
// mark failed after its confirm is known to be uploaded; else it's refused. A file on
// an entry or a record waits while that may still be on its way (`ownerOnItsWay`:
// PowerSync's upload queue isn't empty, or its create was set aside), so it
// reaches the server first. No connection, a "slow down" (408, 429), a store
// fault, a store 403 (an expired link; up to `STORE_FORBIDDEN_TRIES`) or a
// server fault leave the entry for the next drain; any other
// refusal, the store's 4xx too (`storeRefused`), stays on it (`refused`, its
// code) until a retry (`retryWaiting`, a press: nothing retries by itself) or
// a removal. A removal by hand is kept on the device too (`takeWaiting`), so every
// tab's drain meets it and one the server is still to hear of outlives a reload; so is
// the restore its Undo asks for (`restore`). Sign-out, and a session ended elsewhere, close
// the database under a drain: once it's closing the drain ends there, starting no
// other entry and saying nothing; the file it was on is neither refused nor
// settled, so it waits (or stays confirmed) for the next sign-in's drain. Logs name the document id and the error
// object, never a key or byte.

/** Where screens list waiting files: the profile's documents, or the Files of one entry or record. */
export type WaitingTarget = "profile" | FileOwner;

/**
 * How many store 403s a waiting file takes before it's refused for good: a
 * presigned link can expire during a very slow upload, and the next drain's
 * `begin` hands out fresh ones.
 */
export const STORE_FORBIDDEN_TRIES = 3;

/** How long a confirmed entry waits for its row before it goes anyway. */
const CONFIRMED_KEEP_MS = 24 * 60 * 60 * 1000;

/** Whether it is over a day since `at` (an ISO time). */
const overADay = (at: string) => Date.now() - Date.parse(at) > CONFIRMED_KEEP_MS;

/** What a drain runs on: whose files, their open database, and `closing`, aborted as that database closes. */
type Drain = {
  db: SyncDb;
  userId: string;
  closing: AbortSignal;
  /** A file was left to wait by a fault that may pass by itself (`tryAgain`). */
  left?: boolean;
};

/** Settle the entry `id` if its row is on the device; not once the database is closing. Says whether it did. */
const settleOnDevice = async ({ db, userId, closing }: Drain, id: string) => {
  if (!(await documentOnDevice(db, id)) || closing.aborted) return false;
  await settle(userId, id);
  return true;
};

/** Settle the confirmed entry `id` once its row is on the device, or `confirmed` is over a day ago. */
const settleIfArrived = async (drain: Drain, id: string, confirmed: string) => {
  if (overADay(confirmed)) await settle(drain.userId, id);
  else await settleOnDevice(drain, id);
};

/**
 * Settle `userId`'s confirmed entries whose ready row is now on the device
 * (`readyIds`, from the device query watching documents), so their sealed
 * bytes go when the row arrives rather than at the next drain. Reads keys
 * only, never the waiting files' bytes: it runs on every ready-rows result.
 */
export const settleArrived = async (userId: string, readyIds: ReadonlySet<string>) => {
  await settleConfirmed(userId, readyIds);
};

/**
 * Whether the server has `id` ready as this user's upload: `confirm` answers
 * a ready document as is. False when it refuses (not theirs, gone, or a
 * pending one it drops), null when it can't say now (no connection, a fault).
 */
const readyOnServer = async ({ userId, closing }: Drain, id: string): Promise<boolean | null> => {
  try {
    await inTime((signal) => rpc.documents.confirm({ id }, { context: { forUser: userId }, signal }));
    return true;
  } catch (error) {
    if (refusalCode(error)) return false;
    if (!closing.aborted)
      console.warn(`Outbox: couldn't ask whether document ${id} is uploaded; it waits`, error);
    return null;
  }
};

/**
 * What became of one entry: `next` goes on to the next entry, and so does `later`, this one waiting on a fault that
 * may pass; `unreachable` (no connection), `slow` (a "slow down") and `stop` (no session, the database closing) end
 * the drain.
 */
type Outcome = "unreachable" | "stop" | "slow" | "next" | "later";

/** A failed send that is no refusal: the file waits as it is, and the drain goes on or ends. */
const waits = (id: string, error: unknown): Outcome => {
  console.warn(`Outbox: document ${id} waits for the next drain`, error);
  // No connection, no session or a "slow down": nothing else gets through either.
  if (isNetworkError(error)) return "unreachable";
  if (!asksToWait(error)) return "later";
  return (error as { code?: unknown }).code === "UNAUTHORIZED" ? "stop" : "slow";
};

/** Remove on the server the file `id`, taken off this device; one it can't be told of now stays owed, for the next drain. */
const takeBack = async ({ userId, closing }: Drain, id: string) => {
  // Put back meanwhile: it stays there too.
  if (!(await markRemovalAsked(userId, id))) return;
  try {
    await inTime((signal) => rpc.documents.remove({ id }, { context: { forUser: userId }, signal }));
  } catch (error) {
    // Refused: gone already, by an earlier ask whose answer was lost, with its entry or by somebody.
    if (!refusalCode(error)) {
      if (!closing.aborted) console.warn(`Outbox: document ${id} was taken back; its removal waits`, error);
      return;
    }
  }
  await markRemovedThere(userId, id);
};

/** The server has the file: its text is sent where it has one, and only then is it done (`uploaded`). */
const finish = async (drain: Drain, entry: WaitingFile): Promise<Outcome> => {
  const { userId, closing } = drain;
  const { id } = entry;
  if (entry.text)
    try {
      if (!entry.uploaded) await markUploaded(userId, id);
      const opened = await open(await waitingFileKey(entry), entry.text, TEXT_AAD(id));
      const text = JSON.parse(new TextDecoder().decode(opened)) as FileText;
      await inTime((signal) =>
        rpc.documents.setText({ id, ...text, first: true }, { context: { forUser: userId }, signal }),
      );
    } catch (error) {
      if (closing.aborted) return "stop";
      const code = refusalCode(error);
      if (!code) {
        const outcome = waits(id, error);
        // Only a fault of the server's own ends the wait: with no connection it was never really tried.
        if (outcome !== "later" || !entry.uploaded || !overADay(entry.uploaded)) return outcome;
      }
      console.warn(`Outbox: the text of document ${id} is let go (${code ?? "it failed for a day"})`);
    }
  // It stays, shown, until its row arrives, and never begins again; taken off by hand meanwhile, it goes there too.
  if (await markConfirmed(userId, id)) await settleOnDevice(drain, id);
  else await takeBack(drain, id);
  return "next";
};

/** Taken off here and maybe on the server, then put back here: the server restores it, or leaves it as it is. */
const restoreThere = async (drain: Drain, entry: WaitingFile): Promise<Outcome> => {
  const { userId, closing } = drain;
  try {
    await inTime((signal) =>
      rpc.documents.restore({ id: entry.id }, { context: { forUser: userId }, signal }),
    );
  } catch (error) {
    if (closing.aborted) return "stop";
    const code = refusalCode(error);
    if (!code) return waits(entry.id, error);
    if (entry.uploaded || code !== "documentService:notFound") {
      await markRefused(userId, entry.id, code);
      return "next";
    }
    // One it was never known to have may not have got there, or what it's on is gone: it uploads, still to be
    // restored until the server takes it.
    return uploadOne(drain, entry);
  }
  await markRestored(userId, entry.id);
  return (entry.uploaded ? finish : uploadOne)(drain, { ...entry, restore: undefined });
};

const uploadOne = async (drain: Drain, entry: WaitingFile): Promise<Outcome> => {
  const { db, userId, closing } = drain;
  const { id, groupId } = entry;
  const context = { context: { forUser: userId } };
  try {
    const groupKey = await groupKeyFor(groupId);
    let begun = entry.begun;
    if (!begun) {
      begun = { at: Date.now(), wrappedKey: await wrapFileKey(groupKey, await waitingFileKey(entry), id) };
      await markBegun(userId, id, begun);
    }
    const links = await inTime((signal) =>
      rpc.documents.begin(
        {
          ...beginFields(entry),
          mime: entry.mime,
          fileBytes: entry.file.byteLength,
          previewBytes: entry.preview?.byteLength ?? null,
          wrappedKey: begun.wrappedKey,
        },
        { ...context, signal },
      ),
    );
    // The server takes it as new, so it has no removed copy to bring back.
    if (entry.restore) await markRestored(userId, id);
    await upload(links.fileUploadUrl, links.uploadHeaders, entry.file);
    if (entry.preview && links.previewUploadUrl)
      await upload(links.previewUploadUrl, links.uploadHeaders, entry.preview);
    // Taken back while it went up: never confirmed, it is nobody's file, and the server drops it.
    if (!(await markConfirming(userId, id))) return "next";
    await inTime((signal) => rpc.documents.confirm({ id }, { ...context, signal }));
    return await finish(drain, entry);
  } catch (error) {
    // Whatever failed, the file waits as it is; a refusal is answered again next time.
    if (closing.aborted) return "stop";
    if (error instanceof UploadFailed) {
      const forbidden = error.status === 403 ? (entry.storeForbidden ?? 0) + 1 : 0;
      if (forbidden > 0 && forbidden < STORE_FORBIDDEN_TRIES) {
        console.warn(`Outbox: the store answered 403 for document ${id}; it waits for fresh links`, error);
        await markStoreForbidden(userId, id, forbidden);
        return "later";
      }
      if (refuses(error.status)) {
        console.warn(`Outbox: the store refused document ${id}`, error);
        await markRefused(userId, id, "storeRefused");
        return "next";
      }
      console.warn(`Outbox: the store answered ${error.status} for document ${id}; it waits`, error);
      return "later";
    }
    const code = refusalCode(error);
    if (!code) return waits(id, error);
    // One still to be restored is there, but removed: refused, below, and a retry asks for it back first.
    if (code === "documentService:exists" && !entry.restore) {
      const here = await documentOnDevice(db, id);
      if (closing.aborted) return "stop";
      if (here) return finish(drain, entry);
      // The server may have it ready: a confirm that went through, its mark failing after.
      const ready = await readyOnServer(drain, id);
      if (ready === null) return "later";
      if (ready) return finish(drain, entry);
      // Removed there, or not this upload's: refused, below.
    }
    // A partial upload the server dropped: the next `begin` starts it afresh.
    if (code === "documentService:sizeMismatch") return "later";
    // What it's on may still be on its way up.
    if (code === "documentService:notFound" && (await ownerWaits(db, entry))) return "next";
    if (closing.aborted) return "stop";
    // Its save was undone, and the server let the entry go: so does this.
    if (code === "documentService:notFound" && (await waitingFile(userId, id))?.undone) {
      console.warn(`Outbox: document ${id} is let go: the save that added it was undone`);
      await settle(userId, id);
      return "next";
    }
    console.warn(`Outbox: document ${id} was refused (${code})`);
    await markRefused(userId, id, code);
    return "next";
  }
};

/** Whether what the file is on may still be on its way up; never for a profile's document. */
const ownerWaits = async (db: SyncDb, { target }: WaitingFile) => {
  const owner = ownerOf(target);
  return !!owner && ownerOnItsWay(db, owner);
};

/** One pass over the drain's waiting files; false when it ended for want of a connection. */
const drainOnce = async (drain: Drain): Promise<boolean> => {
  const { db, userId, closing } = drain;
  for (const id of await owedRemovals(userId))
    if (navigator.onLine && !closing.aborted) await takeBack(drain, id);
  for (const entry of await waiting(userId)) {
    if (closing.aborted || syncUserId() !== userId) return true;
    if (!navigator.onLine) return false;
    // Its refusal stays, and is shown, until a retry or a removal.
    if (entry.refused) continue;
    if (entry.restore) {
      const outcome = await restoreThere(drain, entry);
      if (outcome === "later" || outcome === "slow") drain.left = true;
      if (outcome !== "later" && outcome !== "next") return outcome !== "unreachable";
      continue;
    }
    if (entry.confirmed) {
      await settleIfArrived(drain, entry.id, entry.confirmed);
      continue;
    }
    if (!entry.uploaded && (await ownerWaits(db, entry))) continue;
    // Removed meanwhile (its Remove, or another tab's drain).
    const current = await waitingFile(userId, entry.id);
    if (!current || current.refused || current.confirmed) continue;
    if (closing.aborted) return true;
    const outcome = await (current.uploaded ? finish : uploadOne)(drain, current);
    if (outcome === "later" || outcome === "slow") drain.left = true;
    if (outcome !== "later" && outcome !== "next") return outcome !== "unreachable";
  }
  return true;
};

/** The first wait before a drain that left files is tried again, and the longest: each one after doubles. */
export const AGAIN_MS = { first: 30_000, longest: 10 * 60_000 };
let again: ReturnType<typeof setTimeout> | undefined;
let pause = AGAIN_MS.first;

/**
 * After a drain: where it `left` a file to a fault that may pass, one more by itself after a while, as a connection
 * that is weak rather than gone may bring no event to start one. Offline, its return does.
 */
const tryAgain = (db: SyncDb, userId: string, left: boolean) => {
  clearTimeout(again);
  if (!left) {
    pause = AGAIN_MS.first;
    return;
  }
  again = setTimeout(() => {
    if (navigator.onLine && !db.powersync.closed && syncUserId() === userId) void drainOutbox(db, userId);
  }, pause);
  pause = Math.min(pause * 2, AGAIN_MS.longest);
};

/** `drainOnce` in its turn, ending quietly if `db` closes; it listens for that only while it runs. */
const drainWhileOpen = async (db: SyncDb, userId: string): Promise<boolean> => {
  const controller = new AbortController();
  const closing = controller.signal;
  const unlisten = db.powersync.registerListener({ closing: () => controller.abort() });
  // Asked for before it closed, its turn come after.
  if (db.powersync.closed) controller.abort();
  try {
    const drain: Drain = { db, userId, closing };
    const reached = await oneAtATime("caretook-outbox", () => drainOnce(drain));
    if (!closing.aborted) tryAgain(db, userId, !reached || !!drain.left);
    return reached;
  } catch (error) {
    if (closing.aborted) return true;
    throw error;
  } finally {
    unlisten();
  }
};

let tail: Promise<unknown> = Promise.resolve();
/** The drain waiting its turn, and the database it's for. */
let next: { db: SyncDb; drain: Promise<boolean> } | null = null;

/**
 * Upload `userId`'s waiting files, oldest first. One drain runs at a time;
 * asked while one runs, one more follows it (asks meanwhile on the same
 * database share it: one for a closed database uploads nothing). Resolves to
 * false when it ended because the server or store couldn't be reached.
 */
export const drainOutbox = (db: SyncDb, userId: string): Promise<boolean> => {
  if (next?.db === db) return next.drain;
  const drain = tail
    .then(() => {
      if (next?.db === db) next = null;
      return drainWhileOpen(db, userId);
    })
    .catch((error: unknown) => {
      console.warn("Outbox: the drain failed", error);
      return true;
    });
  next = { db, drain };
  tail = drain;
  return drain;
};

/** The open user's files waiting to upload to `groupId` at `target` (refused ones too), oldest first, live. */
export const useWaiting = (groupId: string, target: WaitingTarget) => {
  const all = useAllWaiting();
  const key = fileOwnerKey(target === "profile" ? null : target);
  return useMemo(
    () => all.filter((entry) => entry.groupId === groupId && fileOwnerKey(ownerOf(entry.target)) === key),
    [all, groupId, key],
  );
};

/**
 * Remove the open user's waiting file `id` (refused, say): resolves to what
 * was removed, for `rewait`, or null when it was gone already. One uploading at
 * that moment is taken back from the server too, as the upload ends; one it has already, by a drain.
 */
export const discardWaiting = async (id: string): Promise<WaitingFile | null> => {
  const userId = syncUserId();
  if (!userId) return null;
  const entry = await takeWaiting(userId, id);
  if (entry && mayBeThere(entry)) void drainOutbox(getSync(), userId);
  return entry;
};

/**
 * The save that added the open user's waiting files `ids` to a new entry is being undone. They wait on, for the server
 * may keep an entry somebody changed: it takes them then, and one it let go has them dropped here.
 */
export const undoWaiting = async (ids: readonly string[]) => {
  const userId = syncUserId();
  if (userId) for (const id of ids) await markUndone(userId, id);
};

/**
 * Try the refused waiting file `entry` again, as `db`'s user: its refusal
 * goes, the outbox drains, and it resolves to whether the file still waits
 * (there, neither uploaded nor refused: no connection, say). Throws,
 * doing nothing, when `db` isn't the open user's database.
 */
export const retryWaiting = async (db: SyncDb, entry: Pick<WaitingEntry, "id">) => {
  const userId = syncUserId();
  if (!userId || userId !== db.userId)
    throw new Error(`Outbox: document ${entry.id} wasn't retried: its database isn't the open user's`);
  await clearRefused(userId, entry.id);
  await drainOutbox(db, userId);
  const now = await waitingFile(userId, entry.id);
  return !!now && !now.refused && !now.confirmed && (!now.uploaded || !!now.restore);
};

/** The Undo of `discardWaiting`: the file waits again, as it was, and the outbox drains. False once its user's files were wiped. */
export const rewait = async (entry: WaitingFile) => {
  const back = await putBackWaiting(entry);
  if (back && syncUserId() === entry.userId) void drainOutbox(getSync(), entry.userId);
  return back;
};

/** The open user's waiting file `id`'s preview, opened on this device; null when it has none or is gone. */
export const openWaitingPreview = async (id: string): Promise<Uint8Array<ArrayBuffer> | null> => {
  const userId = syncUserId();
  const entry = userId ? await waitingFile(userId, id) : null;
  if (!entry?.preview) return null;
  return open(await waitingFileKey(entry), entry.preview, PREVIEW_AAD(id));
};
