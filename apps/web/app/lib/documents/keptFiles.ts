import type { StoredDocumentKind } from "@caretook/data/domain";
import type { SyncDb } from "../sync/index";
import type { DocumentRow, LocalDocument } from "./documents.sync";

import { useEffect, useSyncExternalStore } from "react";
import { downloadQueue } from "../core/downloadQueue";
import { rpc } from "../core/rpc";
import { getSync, syncUserId } from "../sync/index";
import { changeKeepList, drop, keep, keepList, keptIds } from "./deviceFiles";
import { unwrapFileKey } from "./documentFile";
import { readyDocumentsQuery, toDocuments, uploadQueueLength } from "./documents.sync";
import { groupKeyFor } from "./groupKey";
import { drainOutbox, settleArrived } from "./uploadOutbox";

// Which documents this device keeps for opening offline, and the runner that
// keeps them. Wanted: every ready row of a kept-by-default kind (the person's
// ID, insurance card and directive) the user's device has, plus the ids on
// this device's keep list ("Keep on this device", per user, never synced)
// that still have a ready row. While online the runner fetches each wanted
// file not yet kept, one at a time through the shared `downloadQueue`, and
// stores it sealed as the server's store holds it, its file key unwrapped
// with the group key and sealed under the device key (`deviceFiles`); it
// drops a kept file no longer wanted (removed, or gone from the device).
// A file the store answers 404 or 410 for (deleted, or an upload refused or
// never finished) is skipped without a warning until its row names another
// file; a pass while a file's fetch runs doesn't queue it again. Before its downloads it drains the outbox (`uploadOutbox`): on start, on
// going online, each time PowerSync's upload queue empties and each time its
// connection comes up (a server out of reach sends no `online`). As ready rows
// arrive it settles the outbox's confirmed entries among them.
// Logs name the document id only, never a key or byte.

/** The kinds every device keeps without asking. */
export const KEPT_BY_DEFAULT: readonly StoredDocumentKind[] = ["id", "insurance", "directive"];

/** Whether `document` is kept on every device without the keep list. */
export const keptByDefault = (document: Pick<LocalDocument, "kind">) =>
  KEPT_BY_DEFAULT.includes(document.kind);

/** The documents a device keeps: of a kept-by-default kind, or on its keep list. */
export const wantedDocuments = (documents: readonly LocalDocument[], list: ReadonlySet<string>) =>
  documents.filter((document) => keptByDefault(document) || list.has(document.id));

// What screens read, for the user whose database is open: their keep list and
// the ids kept on this device. Loaded on first use, then kept up to date by
// `setKept` and the runner.
type Snapshot = { userId: string | null; list: ReadonlySet<string>; kept: ReadonlySet<string> };
const NONE: ReadonlySet<string> = new Set();
let snapshot: Snapshot = { userId: null, list: NONE, kept: NONE };
const readers = new Set<() => void>();
/** The runners' ears for keep list changes. */
const listWatchers = new Set<(userId: string, list: ReadonlySet<string>) => void>();
let loads = 0;

const publish = (next: Snapshot) => {
  snapshot = next;
  for (const reader of readers) reader();
};

/** Read `userId`'s keep list and kept ids again; a later load wins over an earlier one. */
const refresh = async (userId: string) => {
  const load = ++loads;
  const [list, kept] = await Promise.all([keepList(userId), keptIds(userId)]);
  if (load !== loads || syncUserId() !== userId) return;
  publish({ userId, list: new Set(list), kept: new Set(kept) });
};

const loadFailed = (error: unknown) => console.warn("Kept files: couldn't read what's kept", error);

const subscribe = (reader: () => void) => {
  readers.add(reader);
  const userId = syncUserId();
  if (userId && snapshot.userId !== userId) refresh(userId).catch(loadFailed);
  return () => {
    readers.delete(reader);
  };
};

/** The snapshot's sets, or none while it's another user's (or no one's). */
const current = () => (snapshot.userId === syncUserId() ? snapshot : null);

/**
 * Switch "Keep on this device" for the open user's document `id`. The runner
 * fetches it while online, or drops it once it's off (a default kind stays).
 */
export const setKept = async (id: string, on: boolean) => {
  const userId = syncUserId();
  if (!userId) throw new Error("No one's database is open");
  const list = new Set(await changeKeepList(userId, id, on));
  if (syncUserId() !== userId) return;
  publish({ ...(snapshot.userId === userId ? snapshot : { kept: NONE }), userId, list });
  for (const watcher of listWatchers) watcher(userId, list);
};

/** Whether the open user switched "Keep on this device" on for `id`, live. */
export const useKept = (id: string) =>
  useSyncExternalStore(
    subscribe,
    () => current()?.list.has(id) ?? false,
    () => false,
  );

/** The ids of the open user's documents kept on this device, live. */
export const useKeptIds = (): ReadonlySet<string> =>
  useSyncExternalStore(
    subscribe,
    () => current()?.kept ?? NONE,
    () => NONE,
  );

let persistAsked = false;

/** Ask the browser, once per page, not to clear the device's stored data. */
const askPersist = () => {
  if (persistAsked) return;
  persistAsked = true;
  navigator.storage?.persist?.().catch((error: unknown) => console.warn("storage.persist failed", error));
};

/** The store has no such file (404 or 410): deleted, or its upload never arrived. */
class FileGone extends Error {}

const download = async (url: string) => {
  const response = await fetch(url);
  if (response.status === 404 || response.status === 410)
    throw new FileGone(`The download answered ${response.status}`);
  if (!response.ok) throw new Error(`The download answered ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
};

/** A running `runKeptFiles`. */
export type KeptFilesRun = {
  stop: () => void;
  /** Resolves once the rows and keep list are read, every check and drain asked so far has run and no download is running. */
  settled: () => Promise<void>;
};

/**
 * Keep `userId`'s wanted documents on this device while it runs: watches
 * their rows and keep list, fetches what's missing (only while online), drops
 * what's no longer wanted. It stops by itself as `db` closes.
 */
export const runKeptFiles = (db: SyncDb, userId: string): KeptFilesRun => {
  const queue = downloadQueue("Kept files");
  const controller = new AbortController();
  const { signal } = controller;
  // Both unknown until first read: nothing is dropped on a guess.
  let documents: LocalDocument[] | null = null;
  let list: ReadonlySet<string> | null = null;
  let wanted = new Map<string, LocalDocument>();
  // Ids whose file the store doesn't have, by the file key asked for: skipped
  // quietly until the row names another file (or the next page load).
  const gone = new Map<string, string>();
  // The document whose fetch is running, by id: a pass while it runs queues
  // it again only once its row names another file (else it's asked for twice).
  const fetching = new Map<string, LocalDocument>();

  const changedKept = () => {
    if (!signal.aborted) refresh(userId).catch(loadFailed);
  };

  /** Fetch, unwrap and store one document while `stillWanted` says so. */
  const fetchOne = async (document: LocalDocument, stillWanted: () => boolean) => {
    const { id, groupId, mime, wrappedKey, fileBytes } = document;
    const [groupKey, links] = await Promise.all([groupKeyFor(groupId), rpc.documents.links({ id })]);
    let file: Uint8Array<ArrayBuffer>;
    let preview: Uint8Array<ArrayBuffer> | null;
    try {
      file = await download(links.fileUrl);
      preview = links.previewUrl ? await download(links.previewUrl) : null;
    } catch (error) {
      if (!(error instanceof FileGone)) throw error;
      gone.set(id, document.fileKey);
      return;
    }
    if (file.byteLength !== fileBytes) throw new Error("The download's size isn't the file's");
    const fileKey = await unwrapFileKey(groupKey, wrappedKey, id);
    if (!stillWanted()) return;
    await keep({ userId, id, groupId, mime, file, preview, fileKey });
    // Removed while it was being stored: the check that drops it may have looked already.
    if (!stillWanted()) await drop(userId, id);
    else askPersist();
    changedKept();
  };

  /** Fetch, unwrap and store one document; a no-op once it's no longer wanted. */
  const fetchAndKeep = async (document: LocalDocument) => {
    const stillWanted = () => !signal.aborted && wanted.has(document.id);
    if (!stillWanted()) return;
    fetching.set(document.id, document);
    try {
      await fetchOne(document, stillWanted);
    } finally {
      fetching.delete(document.id);
    }
  };

  /** Bring the device in line with what's wanted. */
  const reconcile = async () => {
    if (signal.aborted || !documents || !list) return;
    wanted = new Map(wantedDocuments(documents, list).map((document) => [document.id, document]));
    const have = new Set(await keptIds(userId));
    if (signal.aborted) return;
    for (const key of queue.keys()) if (!wanted.has(key) || have.has(key)) queue.remove(key);
    let dropped = false;
    for (const id of have) {
      if (wanted.has(id)) continue;
      await drop(userId, id);
      dropped = true;
    }
    if (dropped) changedKept();
    for (const [id, document] of wanted) {
      if (have.has(id) || gone.get(id) === document.fileKey) continue;
      const running = fetching.get(id);
      if (running?.fileKey === document.fileKey && running.wrappedKey === document.wrappedKey) continue;
      queue.add(id, () => fetchAndKeep(document));
    }
  };

  // The outbox drains first: a pass waits for the drain under way.
  let drained: Promise<unknown> = Promise.resolve();
  const drain = () => {
    if (signal.aborted || !navigator.onLine) return;
    drained = drainOutbox(db, userId);
  };
  drain();
  const onOnline = () => drain();
  window.addEventListener("online", onOnline);
  // The upload queue's length, read on each change of PowerSync's status (an
  // upload ends with one): each time it reaches none, files on notes and
  // events made offline may go. (A watch on `ps_crud` hears no upload.)
  let queued: number | null = null;
  let counting: Promise<void> = Promise.resolve();
  const countQueue = () => {
    counting = counting
      .then(async () => {
        if (signal.aborted) return;
        const now = await uploadQueueLength(db);
        if (queued !== null && queued > 0 && now === 0) drain();
        queued = now;
      })
      .catch((error: unknown) => {
        // Stopped with the count under way: its database may have closed.
        if (!signal.aborted) console.warn("Kept files: couldn't count the upload queue", error);
      });
  };
  let connected = db.powersync.currentStatus.connected;
  const unlisten = db.powersync.registerListener({
    statusChanged: (status) => {
      const cameUp = status.connected && !connected;
      connected = status.connected;
      if (cameUp) drain();
      countQueue();
    },
    // Sign-out, and a session ended elsewhere, close the database before the
    // /app layout unmounts. PowerSync waits for this before it closes the connection.
    closing: () => stop(),
  });
  countQueue();

  // One pass at a time, in order; the first once the rows and the keep list are both read.
  let firstRead: () => void = () => undefined;
  const read = new Promise<void>((resolve) => (firstRead = resolve));
  let passes = Promise.resolve();
  const check = () => {
    if (documents && list) firstRead();
    passes = passes
      .then(() => drained)
      .then(reconcile)
      .catch((error: unknown) => console.warn("Kept files: couldn't check what's kept", error));
  };

  const ready = readyDocumentsQuery();
  db.powersync.watch(
    ready.sql,
    ready.params,
    {
      onResult: (result) => {
        documents = toDocuments((result.rows?._array ?? []) as DocumentRow[]);
        check();
        // An uploaded file's sealed bytes go as its ready row arrives.
        if (!signal.aborted)
          settleArrived(userId, new Set(documents.map((document) => document.id))).catch((error: unknown) =>
            console.warn("Kept files: couldn't settle uploaded files", error),
          );
      },
      onError: (error) => console.warn("Kept files: the documents' query failed", error),
    },
    { signal, throttleMs: 30 },
  );
  const onList = (whose: string, ids: ReadonlySet<string>) => {
    if (whose !== userId) return;
    list = ids;
    check();
  };
  listWatchers.add(onList);
  keepList(userId)
    .then((ids) => {
      // A change made meanwhile is newer.
      list ??= new Set(ids);
      check();
    })
    .catch(loadFailed);

  // Safe to call again: the layout unmounts after its database has closed.
  const stop = () => {
    controller.abort();
    window.removeEventListener("online", onOnline);
    unlisten();
    queue.stop();
    listWatchers.delete(onList);
    firstRead();
  };

  return {
    stop,
    settled: async () => {
      await read;
      let seen: Promise<void> | null = null;
      let drainSeen: Promise<unknown> | null = null;
      while (seen !== passes || drainSeen !== drained) {
        seen = passes;
        drainSeen = drained;
        await Promise.all([seen, drainSeen]);
        await queue.idle();
      }
    },
  };
};

/**
 * Run `runKeptFiles` for `userId` on the open database while the caller is mounted (the /app frame's
 * `KeptFilesRunner`). Its code can arrive during a sign-out, the database already closed: then nothing runs.
 */
export const useKeptFilesRunner = (userId: string) => {
  useEffect(() => {
    if (syncUserId() === userId) return runKeptFiles(getSync(), userId).stop;
  }, [userId]);
};
