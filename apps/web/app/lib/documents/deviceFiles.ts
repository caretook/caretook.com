import type { DocumentMime, FileAudience } from "@caretook/data/domain";
import type { DocumentTarget } from "./addDocument";

import { FILE_AAD, open, PREVIEW_AAD } from "./documentFile";

// The device's file store: documents kept for opening offline, and files
// added offline waiting to upload (the outbox), in one IndexedDB database.
// Files and previews stay sealed under their own file key, exactly as the
// server's store holds them; each file key is stored only sealed under the
// device key, an AES-GCM key made here once, never extractable, and held as
// a `CryptoKey` in the same database. The group key is never stored, so a
// kept file opens with no connection. Every record carries its user id, and
// each read answers for one user only. Sign-out forgets the files
// (`forgetUserData`); the device key stays, opening nothing once they're gone.
// Version 2 adds the outbox's `confirmed` index (user id, confirmed time), so
// settling reads keys only, never a file's bytes.

/** The IndexedDB database's name. */
export const DEVICE_FILES_DB = "caretook-device-files";
const VERSION = 2;
const DEVICE = "device";
const KEPT = "kept";
const WAITING = "waiting";
const DEVICE_KEY = "key";
/** The outbox's index of confirmed entries: `[userId, confirmed]`; an unconfirmed entry isn't in it. */
const CONFIRMED = "confirmed";

/** A file as the device has it, before it's stored: the sealed bytes and the plain file key. */
type FileIn = {
  userId: string;
  id: string;
  groupId: string;
  mime: DocumentMime;
  /** The file sealed under `fileKey` (`FILE_AAD`). */
  file: Uint8Array<ArrayBuffer>;
  /** Its preview sealed under `fileKey` (`PREVIEW_AAD`); null for a PDF. */
  preview: Uint8Array<ArrayBuffer> | null;
  fileKey: Uint8Array<ArrayBuffer>;
};

/** What's stored: the plain file key swapped for `sealedKey`, sealed under the device key. */
type Stored<T extends FileIn> = Omit<T, "fileKey"> & { sealedKey: Uint8Array<ArrayBuffer> };

/** A document kept on this device for opening offline. */
export type KeptFileIn = FileIn;
export type KeptFile = Stored<KeptFileIn>;

/** A file added offline, waiting to upload: what `begin` needs, besides the wrapped key made then. */
export type WaitingFileIn = FileIn & {
  target: DocumentTarget;
  name: string;
  audience?: FileAudience;
};
export type WaitingFile = Stored<WaitingFileIn> & {
  /** When it was added (ms); entries upload in this order. */
  addedAt: number;
  /** The server's refusal code, once it refused it; it stays until a retry (`clearRefused`) or a removal. */
  refused?: string;
  /**
   * Set before its first `begin`: when (ms), and the file key wrapped then.
   * A repeat `begin` sends the same wrapped key, so the server answers it as
   * the same document's (fresh links) while it holds the pending row.
   */
  begun?: { at: number; wrappedKey: string };
  /** How many times the store answered its upload 403 (a link that may have expired); it waits until a bound. */
  storeForbidden?: number;
  /**
   * When the server confirmed its upload (an ISO time): it stays, never begun
   * again, until its row is on the device (or a day has passed), so it shows
   * until the ready row does. Not counted as waiting: its bytes are uploaded.
   */
  confirmed?: string;
  /**
   * The id it was first stored under, once it's sealed again under a new one
   * (`replaceWaiting`); unset, it is still its first id.
   */
  firstId?: string;
};

/** A kept or waiting file opened: the plain bytes. */
export type OpenedFile = {
  mime: DocumentMime;
  file: Uint8Array<ArrayBuffer>;
  preview: Uint8Array<ArrayBuffer> | null;
};

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });

const finished = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });

let opened: Promise<IDBDatabase> | null = null;

const openDb = () => {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DEVICE_FILES_DB, VERSION);
    request.onupgradeneeded = ({ oldVersion }) => {
      const db = request.result;
      if (oldVersion < 1) {
        db.createObjectStore(DEVICE);
        db.createObjectStore(KEPT, { keyPath: ["userId", "id"] });
        db.createObjectStore(WAITING, { keyPath: ["userId", "id"] });
      }
      // Records already waiting are indexed as it's made.
      if (oldVersion < 2)
        request.transaction?.objectStore(WAITING).createIndex(CONFIRMED, ["userId", "confirmed"]);
    };
    request.onsuccess = () => {
      const db = request.result;
      // A newer version opened in another tab: let it upgrade, and reopen next time.
      db.onversionchange = () => {
        db.close();
        opened = null;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error("Couldn't open the device's files"));
  });
  opened.catch(() => (opened = null));
  return opened;
};

/** Every key of one user's records: arrays sort after strings, so `[userId, []]` bounds them. */
const ofUser = (userId: string) => IDBKeyRange.bound([userId], [userId, []]);

let deviceKey: Promise<CryptoKey> | null = null;

/** The device key: read from the database, else made and stored (another tab's, if it stored one first). */
const deviceKeyOf = (db: IDBDatabase) => {
  deviceKey ??= (async () => {
    const read = async () =>
      (await done(db.transaction(DEVICE).objectStore(DEVICE).get(DEVICE_KEY))) as CryptoKey | undefined;
    const existing = await read();
    if (existing) return existing;
    const made = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ]);
    const tx = db.transaction(DEVICE, "readwrite");
    tx.objectStore(DEVICE).add(made, DEVICE_KEY);
    try {
      await finished(tx);
      return made;
    } catch (error) {
      const theirs = await read();
      if (!theirs) throw new Error("Couldn't store the device key", { cause: error });
      return theirs;
    }
  })();
  deviceKey.catch(() => (deviceKey = null));
  return deviceKey;
};

const KEY_IV_BYTES = 12;
const utf8 = (text: string) => new TextEncoder().encode(text);
const keyAad = (userId: string, id: string) => utf8(`${userId}:${id}:key`);

const sealKey = async (db: IDBDatabase, { userId, id, fileKey }: FileIn) => {
  const iv = crypto.getRandomValues(new Uint8Array(KEY_IV_BYTES));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: keyAad(userId, id) },
    await deviceKeyOf(db),
    fileKey,
  );
  const sealed = new Uint8Array(KEY_IV_BYTES + cipher.byteLength);
  sealed.set(iv);
  sealed.set(new Uint8Array(cipher), KEY_IV_BYTES);
  return sealed;
};

const openKey = async (db: IDBDatabase, { userId, id, sealedKey }: KeptFile | WaitingFile) =>
  new Uint8Array(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: sealedKey.slice(0, KEY_IV_BYTES), additionalData: keyAad(userId, id) },
      await deviceKeyOf(db),
      sealedKey.slice(KEY_IV_BYTES),
    ),
  );

const toStored = async <T extends FileIn>(db: IDBDatabase, record: T): Promise<Stored<T>> => {
  const { fileKey: _plain, ...rest } = record;
  return { ...rest, sealedKey: await sealKey(db, record) };
};

/** What hears of a change to the waiting files (`onWaitingChange`). */
const waitingWatchers = new Set<() => void>();
const waitingChanged = () => {
  for (const watcher of waitingWatchers) watcher();
};

/** Call `watcher` after each change to the waiting files (anyone's); returns the unsubscribe. */
export const onWaitingChange = (watcher: () => void) => {
  waitingWatchers.add(watcher);
  return () => void waitingWatchers.delete(watcher);
};

// A wipe runs before anything asked after it. Each wipe's spare rule stays
// logged, so a write begun before a wipe that would have taken it is dropped.
let wiped: Promise<unknown> = Promise.resolve();
const wipes: Array<(userId: string) => boolean> = [];

/** The database, once every wipe asked so far has run. */
const ready = async () => {
  await wiped.catch(() => undefined);
  return openDb();
};

const getOne = async <T>(store: string, userId: string, id: string) => {
  const db = await ready();
  return ((await done(db.transaction(store).objectStore(store).get([userId, id]))) as T | undefined) ?? null;
};

const deleteOne = async (store: string, userId: string, id: string) => {
  const db = await ready();
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).delete([userId, id]);
  await finished(tx);
};

/** Keep `record` for opening offline (replacing any kept before). Dropped if a wipe began meanwhile. */
export const keep = async (record: KeptFileIn) => {
  const since = wipes.length;
  const db = await ready();
  const stored = await toStored(db, record);
  if (wipes.length !== since) return;
  const tx = db.transaction(KEPT, "readwrite");
  tx.objectStore(KEPT).put(stored);
  await finished(tx);
};

/** The kept record of `userId`'s document `id`, sealed as stored, or null. */
export const kept = (userId: string, id: string) => getOne<KeptFile>(KEPT, userId, id);

/** The ids of every document kept for `userId`. */
export const keptIds = async (userId: string) => {
  const db = await ready();
  const keys = await done(db.transaction(KEPT).objectStore(KEPT).getAllKeys(ofUser(userId)));
  return keys.map((key) => (key as [string, string])[1]);
};

/** Forget the kept copy of `userId`'s document `id`. */
export const drop = (userId: string, id: string) => deleteOne(KEPT, userId, id);

/** Where `userId`'s keep list lives in the device store (beside the device key; not a file, so no wipe takes it). */
const keepListKey = (userId: string) => ["keep", userId];

/** The ids `userId` switched "Keep on this device" on for, here. */
export const keepList = async (userId: string) => {
  const db = await ready();
  const ids = (await done(db.transaction(DEVICE).objectStore(DEVICE).get(keepListKey(userId)))) as
    string[] | undefined;
  return ids ?? [];
};

/** Put `id` on `userId`'s keep list (`on`) or take it off; resolves to the list after. */
export const changeKeepList = async (userId: string, id: string, on: boolean) => {
  const db = await ready();
  const tx = db.transaction(DEVICE, "readwrite");
  const store = tx.objectStore(DEVICE);
  const before = ((await done(store.get(keepListKey(userId)))) as string[] | undefined) ?? [];
  const after = on ? [...new Set([...before, id])] : before.filter((kept) => kept !== id);
  store.put(after, keepListKey(userId));
  await finished(tx);
  return after;
};

/**
 * `userId`'s kept record of document `id`, with the id its bytes were sealed
 * under: a kept copy holds the server's bytes as they are, sealed under
 * `sealedId` (the document's `sealedIdOf`); a waiting file is this device's
 * own, sealed under its id. Null when this device has neither.
 */
const keptOrWaiting = async (userId: string, id: string, sealedId: string) => {
  const keptRecord = await kept(userId, id);
  if (keptRecord) return { record: keptRecord, sealedId };
  const waitingRecord = await getOne<WaitingFile>(WAITING, userId, id);
  return waitingRecord ? { record: waitingRecord, sealedId: id } : null;
};

/**
 * `userId`'s kept or waiting file `id` opened: the plain file and preview, or
 * null when this device has neither. `sealedId`: the id a kept copy was sealed
 * under (`sealedIdOf`; its own id unless it shares another's bytes). Throws
 * when they don't open.
 */
export const openKept = async (userId: string, id: string, sealedId = id): Promise<OpenedFile | null> => {
  const found = await keptOrWaiting(userId, id, sealedId);
  if (!found) return null;
  const { record } = found;
  const fileKey = await openKey(await ready(), record);
  return {
    mime: record.mime,
    file: await open(fileKey, record.file, FILE_AAD(found.sealedId)),
    preview: record.preview ? await open(fileKey, record.preview, PREVIEW_AAD(found.sealedId)) : null,
  };
};

/**
 * `userId`'s kept or waiting file `id`'s preview only: decrypted, or null
 * when this device has no such record or it has no preview. Never opens the
 * file. `sealedId` as for `openKept`. Throws when the preview doesn't open.
 */
export const openKeptPreview = async (userId: string, id: string, sealedId = id) => {
  const found = await keptOrWaiting(userId, id, sealedId);
  if (!found?.record.preview) return null;
  const fileKey = await openKey(await ready(), found.record);
  return open(fileKey, found.record.preview, PREVIEW_AAD(found.sealedId));
};

/** The most decrypted previews held in memory. */
export const PREVIEW_CACHE_MAX = 200;
// Decrypted previews by user and document id, oldest first. Memory only.
const previews = new Map<string, Uint8Array<ArrayBuffer>>();
const previewKeyOf = (userId: string, id: string) => JSON.stringify([userId, id]);

/** The preview of `userId`'s document `id` opened before, from memory, or undefined. */
export const rememberedPreview = (userId: string, id: string) => previews.get(previewKeyOf(userId, id));

// Bumped by each `forgetDeviceFiles`, so a preview opened across one isn't held after it.
let previewsGeneration = 0;

/** The previews' generation now: a load notes it as it starts, for `rememberPreview`. */
export const previewGeneration = () => previewsGeneration;

/**
 * Hold `bytes` as `userId`'s document `id`'s preview, unless the device's
 * files were forgotten since `generation` (the load began before a sign-out);
 * the oldest go past `PREVIEW_CACHE_MAX`.
 */
export const rememberPreview = (
  userId: string,
  id: string,
  bytes: Uint8Array<ArrayBuffer>,
  generation: number,
) => {
  if (generation !== previewsGeneration) return;
  const key = previewKeyOf(userId, id);
  previews.delete(key);
  previews.set(key, bytes);
  while (previews.size > PREVIEW_CACHE_MAX) previews.delete(previews.keys().next().value!);
};

/** How many wipes have begun so far: an outbox add notes it as it starts, for `wait`'s `since`. */
export const wipesBegun = () => wipes.length;

/**
 * Store a file added offline to upload later. False when a wipe that takes
 * `entry`'s user's waiting files began meanwhile, so it wasn't stored: since
 * `since` (`wipesBegun` when the add started, before preparing the file), else
 * since this call.
 */
export const wait = async (
  entry: WaitingFileIn,
  {
    addedAt = Date.now(),
    begun,
    since = wipes.length,
  }: { addedAt?: number; begun?: WaitingFile["begun"]; since?: number } = {},
) => {
  const db = await ready();
  const stored: WaitingFile = { ...(await toStored(db, entry)), addedAt, ...(begun ? { begun } : {}) };
  return putWaiting(stored, since);
};

/** Put `stored` in the outbox, unless a wipe begun since `since` takes its user's. */
const putWaiting = async (stored: WaitingFile, since: number) => {
  const db = await ready();
  if (!wipes.slice(since).every((spares) => spares(stored.userId))) return false;
  const tx = db.transaction(WAITING, "readwrite");
  tx.objectStore(WAITING).put(stored);
  await finished(tx);
  waitingChanged();
  return true;
};

/**
 * Swap `userId`'s waiting file `oldId` for `entry` in one write, so a closed
 * tab leaves one or the other, never both. The new record keeps the old one's
 * first id (`firstId`, else its id) and its count of store 403s. False,
 * changing nothing, when a wipe that takes either's user began meanwhile, or
 * `oldId` is gone (removed or settled since).
 */
export const replaceWaiting = async (
  userId: string,
  oldId: string,
  entry: WaitingFileIn,
  { addedAt = Date.now() }: { addedAt?: number } = {},
) => {
  const since = wipes.length;
  const sealed = await toStored(await ready(), entry);
  const stored: WaitingFile = { ...sealed, addedAt };
  const db = await ready();
  if (!wipes.slice(since).every((spares) => spares(userId) && spares(stored.userId))) return false;
  const tx = db.transaction(WAITING, "readwrite");
  const store = tx.objectStore(WAITING);
  const old = (await done(store.get([userId, oldId]))) as WaitingFile | undefined;
  if (old !== undefined) {
    const { storeForbidden } = old;
    store.put({ ...stored, firstId: old.firstId ?? oldId, ...(storeForbidden ? { storeForbidden } : {}) });
    store.delete([userId, oldId]);
  }
  await finished(tx);
  if (old === undefined) return false;
  waitingChanged();
  return true;
};

/**
 * Put back a waiting file as it was read (`waiting`), sealed key and all: the
 * Undo of a removal. False when a wipe that takes its user's began meanwhile.
 */
export const restoreWaiting = (stored: WaitingFile) => putWaiting(stored, wipes.length);

/** `userId`'s waiting files (null: everyone's), oldest first. */
export const waiting = async (userId: string | null) => {
  const db = await ready();
  const whose = userId === null ? undefined : ofUser(userId);
  const entries = (await done(db.transaction(WAITING).objectStore(WAITING).getAll(whose))) as WaitingFile[];
  return entries.sort((a, b) => a.addedAt - b.addedAt || (a.id < b.id ? -1 : 1));
};

/** A waiting file's plain file key, to wrap under the group key as it uploads. Memory only. */
export const waitingFileKey = async (entry: WaitingFile) => openKey(await ready(), entry);

/** `userId`'s waiting file `id`, sealed as stored, or null. */
export const waitingFile = (userId: string, id: string) => getOne<WaitingFile>(WAITING, userId, id);

/** How many files wait to upload for `userId` (null: for anyone), confirmed ones aside; none without IndexedDB (the server). */
export const waitingCount = async (userId: string | null) => {
  if (typeof indexedDB === "undefined") return 0;
  return (await waiting(userId)).filter((entry) => !entry.confirmed).length;
};

/** The waiting file uploaded or removed: it goes. */
export const settle = async (userId: string, id: string) => {
  await deleteOne(WAITING, userId, id);
  waitingChanged();
};

/**
 * Settle `userId`'s confirmed waiting files among `ids` in one write, reading
 * only the confirmed index's keys, never a record (its bytes). Resolves to
 * how many went.
 */
export const settleConfirmed = async (userId: string, ids: ReadonlySet<string>) => {
  const db = await ready();
  const tx = db.transaction(WAITING, "readwrite");
  const store = tx.objectStore(WAITING);
  const keys = (await done(store.index(CONFIRMED).getAllKeys(ofUser(userId)))) as Array<[string, string]>;
  const going = keys.filter(([, id]) => ids.has(id));
  for (const key of going) store.delete(key);
  await finished(tx);
  if (going.length > 0) waitingChanged();
  return going.length;
};

/** Change the waiting file `id` of `userId`, if it's still there. */
const changeWaiting = async (userId: string, id: string, change: Partial<WaitingFile>) => {
  const db = await ready();
  const tx = db.transaction(WAITING, "readwrite");
  const store = tx.objectStore(WAITING);
  const entry = (await done(store.get([userId, id]))) as WaitingFile | undefined;
  if (entry) store.put({ ...entry, ...change });
  await finished(tx);
  waitingChanged();
};

/** The server refused the waiting file with `code`: it stays, marked, until a retry or a removal. */
export const markRefused = (userId: string, id: string, code: string) =>
  changeWaiting(userId, id, { refused: code });

/**
 * Try the refused waiting file again: its refusal goes, nothing else. Its
 * count of store 403s stays, so a store that answers 403 again refuses it at once.
 */
export const clearRefused = (userId: string, id: string) => changeWaiting(userId, id, { refused: undefined });

/** The store answered the waiting file's upload 403 `times` times so far (`WaitingFile["storeForbidden"]`). */
export const markStoreForbidden = (userId: string, id: string, times: number) =>
  changeWaiting(userId, id, { storeForbidden: times });

/** The server confirmed the waiting file's upload (`WaitingFile["confirmed"]`). */
export const markConfirmed = (userId: string, id: string) =>
  changeWaiting(userId, id, { confirmed: new Date().toISOString() });

/** The waiting file is about to be begun on the server, with this wrapped key (`WaitingFile["begun"]`). */
export const markBegun = (userId: string, id: string, begun: NonNullable<WaitingFile["begun"]>) =>
  changeWaiting(userId, id, { begun });

/**
 * Forget the device's files: every kept one, and the waiting ones too unless
 * `keepWaiting` spares them (`forgetUserData`'s `keepPending`): `true`,
 * everyone's; `{ of }`, that person's only. Without IndexedDB (the server)
 * there's nothing to forget.
 */
export const forgetDeviceFiles = ({ keepWaiting }: { keepWaiting?: true | { of: string } } = {}) => {
  previewsGeneration += 1;
  previews.clear();
  if (typeof indexedDB === "undefined") return Promise.resolve();
  wipes.push((userId) => keepWaiting === true || keepWaiting?.of === userId);
  const run = wiped
    .catch(() => undefined)
    .then(async () => {
      const db = await openDb();
      const tx = db.transaction([KEPT, WAITING], "readwrite");
      tx.objectStore(KEPT).clear();
      const outbox = tx.objectStore(WAITING);
      if (!keepWaiting) outbox.clear();
      else if (keepWaiting !== true) {
        outbox.delete(IDBKeyRange.upperBound([keepWaiting.of], true));
        outbox.delete(IDBKeyRange.lowerBound([keepWaiting.of, []], true));
      }
      await finished(tx);
      waitingChanged();
    });
  wiped = run;
  return run;
};
