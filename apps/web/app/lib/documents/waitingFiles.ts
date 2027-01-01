import type { DocumentTarget } from "./addDocument";
import type { WaitingFile } from "./deviceFiles";

import { useSyncExternalStore } from "react";
import { syncUserId } from "../sync/index";
import { onWaitingChange, waiting } from "./deviceFiles";

// Apart from the outbox that uploads them (`uploadOutbox`): the /app frame counts
// them for Sign out, and must not bring the uploads' code to every page.

/** A waiting file as screens show it: no bytes, no key. */
export type WaitingEntry = {
  id: string;
  groupId: string;
  target: DocumentTarget;
  name: string;
  mime: WaitingFile["mime"];
  addedAt: number;
  /** The refusal code (`documentService:groupFull`, say, or `storeRefused` from the store), once refused. */
  refused?: string;
  /** Uploaded, its row not on the device yet: it shows, but no longer counts as waiting. */
  confirmed?: true;
};

// The open user's waiting files, for screens: read on first use and after each change.
type Snapshot = { userId: string | null; entries: readonly WaitingEntry[] };
const NONE: readonly WaitingEntry[] = [];
let snapshot: Snapshot = { userId: null, entries: NONE };
const readers = new Set<() => void>();
let loads = 0;

const toEntry = ({
  id,
  groupId,
  target,
  name,
  mime,
  addedAt,
  refused,
  confirmed,
  uploaded,
  restore,
}: WaitingFile): WaitingEntry => ({
  id,
  groupId,
  target,
  name,
  mime,
  addedAt,
  ...(refused ? { refused } : {}),
  ...(confirmed || (uploaded && !restore) ? { confirmed: true as const } : {}),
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
      // A read still under way would land after this and stand for the next reader's.
      loads += 1;
      snapshot = { userId: null, entries: NONE };
    }
  };
};

const entriesNow = () =>
  snapshot.userId !== null && snapshot.userId === syncUserId() ? snapshot.entries : NONE;

/** The open user's waiting files, oldest first, live. */
export const useAllWaiting = () => useSyncExternalStore(subscribe, entriesNow, () => NONE);

/**
 * How many files wait to upload for the open user, live (refused ones too:
 * sign-out deletes them all the same; not confirmed ones, already uploaded).
 */
export const useWaitingCount = () => useAllWaiting().filter((entry) => !entry.confirmed).length;
