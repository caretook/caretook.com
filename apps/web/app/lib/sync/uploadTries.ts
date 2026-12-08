// The upload's try counter (B-286): how often the server has
// answered `failed` for the op at the head of the queue, and since when. The
// uploader sets an op aside after `SET_ASIDE_TRIES` tries spread over at least
// `SET_ASIDE_SPAN_MS`, so a server fault on one change never holds the rest
// of the queue, while a short blip never sets anything aside. Only one op
// fails at a time (the server stops there), so one record is kept: a
// different op starts over. A request that fails as a whole never comes here.
// The record is kept in localStorage so it survives a reload; it holds queue
// ids and times only, never care data.
//
// The series sent (B-1681) are kept the same way: the series whose PUT the
// server applied, so a split's standing-claim copy retried in a later request,
// even after a reload, is flagged onto it (`SERIES_SENT_METADATA`). Each is
// kept only as long as the server would still take the copy
// (`SPLIT_COPY_WINDOW_MS`), so a write set aside can't grow the list for good.

export const SET_ASIDE_TRIES = 5;
export const SET_ASIDE_SPAN_MS = 2 * 60_000;

/** The failing op's tries: `key` names the queue entry, `first` and `last` are epoch ms. */
export type TryRecord = { key: string; count: number; first: number; last: number };

/** A queue entry's key: PowerSync's client id plus the op's table and row (ids restart after a wipe). */
export const tryKey = (entry: { clientId: number; table: string; id: string }) =>
  `${entry.clientId}:${entry.table}:${entry.id}`;

/** The record after one more failed try of `key` at `now`. */
export const addTry = (record: TryRecord | null, key: string, now: number): TryRecord =>
  record?.key === key
    ? { ...record, count: record.count + 1, last: now }
    : { key, count: 1, first: now, last: now };

/** Whether the op has failed often enough, for long enough, to be set aside. */
export const shouldSetAside = (record: TryRecord) =>
  record.count >= SET_ASIDE_TRIES && record.last - record.first >= SET_ASIDE_SPAN_MS;

/** Where the record lives: localStorage on a device, a variable in a test. */
export type TryStore = { read(): string | null; write(value: string | null): void };

const parse = (raw: string | null): TryRecord | null => {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<TryRecord> | null;
    return typeof value?.key === "string" &&
      typeof value.count === "number" &&
      typeof value.first === "number" &&
      typeof value.last === "number"
      ? (value as TryRecord)
      : null;
  } catch {
    return null;
  }
};

export type TryCounter = {
  /** Count a failed try of `key`; true when the op should now be set aside. */
  fail(key: string, now: number): boolean;
  /** The ops with these keys left the queue: forget their tries. */
  acknowledged(keys: readonly string[]): void;
};

export const tryCounter = (store: TryStore): TryCounter => ({
  fail(key, now) {
    const record = addTry(parse(store.read()), key, now);
    store.write(JSON.stringify(record));
    return shouldSetAside(record);
  },
  acknowledged(keys) {
    const record = parse(store.read());
    if (record && keys.includes(record.key)) store.write(null);
  },
});

/** The series sent, by id, each with when (epoch ms) the server applied its PUT. */
type SentRecord = Record<string, number>;

const parseSent = (raw: string | null): SentRecord => {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw) as unknown;
    if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter((pair): pair is [string, number] => typeof pair[1] === "number"),
    );
  } catch {
    return {};
  }
};

export type SeriesSent = {
  /** Whether the server applied series `id`'s PUT within the last `keepMs`. */
  has(id: string, now: number): boolean;
  /** The server applied these series' PUTs at `now`. */
  add(ids: readonly string[], now: number): void;
  /** Whether any series is kept, however old. */
  any(): boolean;
  /** Forget every series (the queue is empty). */
  clear(): void;
};

export const seriesSentList = (store: TryStore, keepMs: number): SeriesSent => {
  const fresh = (record: SentRecord, now: number) =>
    Object.fromEntries(Object.entries(record).filter(([, at]) => now - at < keepMs));
  return {
    has(id, now) {
      const record = parseSent(store.read());
      return Object.hasOwn(record, id) && now - record[id]! < keepMs;
    },
    add(ids, now) {
      if (!ids.length) return;
      const record = fresh(parseSent(store.read()), now);
      for (const id of ids) record[id] = now;
      store.write(JSON.stringify(record));
    },
    any() {
      return Object.keys(parseSent(store.read())).length > 0;
    },
    clear() {
      store.write(null);
    },
  };
};

const STORAGE_KEY = "caretook:upload-tries";
const SERIES_SENT_KEY = "caretook:series-sent";

/** What a key holds while storage is unavailable, for as long as the page lives. */
const memory = new Map<string, string>();

/** A localStorage entry. Without storage the value lives only as long as the page. */
const localStore = (key: string): TryStore => ({
  read() {
    try {
      return localStorage.getItem(key);
    } catch {
      return memory.get(key) ?? null;
    }
  },
  write(value) {
    if (value === null) memory.delete(key);
    else memory.set(key, value);
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      // Kept in memory instead.
    }
  },
});

/** The device's try record. */
export const localTryStore = (): TryStore => localStore(STORAGE_KEY);

/** The device's series sent, kept like the tries. */
export const localSeriesSentStore = (): TryStore => localStore(SERIES_SENT_KEY);

/**
 * Forget the device's try record and series sent. They describe the upload
 * queue, which carries no user id, so they go whenever the local database is
 * cleared (the queue with it): the next person on the device never inherits
 * the last one's.
 */
export const forgetUploadBookkeeping = () => {
  localTryStore().write(null);
  localSeriesSentStore().write(null);
};
