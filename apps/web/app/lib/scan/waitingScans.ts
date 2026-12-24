import type { ScanKind } from "@caretook/data/domain";
import type { ScanFound } from "./scanFound";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { onForget } from "~/lib/auth/onForget";

// Jot's scans that wait under its box: each one's card until it is saved, opened, made a note or removed. Held
// here, not in the box, because the box goes when Jot closes (opening one label closes it for the Add medication
// sheet) and the other cards must still be there when Jot opens again. In memory only, as `scanHandover`: never
// in history state or storage, and dropped at sign-out with the rest a person leaves on a device (`onForget`). Each
// is its person's besides: nobody else on the device is shown one.

/** One scan of Jot's. `found`: what it read, none while its screen is still up. */
export type WaitingScan = { id: number; groupId: string; userId: string; found: ScanFound<ScanKind> | null };

let scans: readonly WaitingScan[] = [];
let next = 0;
const listeners = new Set<() => void>();

const set = (to: readonly WaitingScan[]) => {
  scans = to;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const all = () => scans;

/** A new scan of this person's for the group, its screen about to open; its id. */
export function startScan(groupId: string, userId: string) {
  const id = next++;
  set([...scans, { id, groupId, userId, found: null }]);
  return id;
}

/** What a scan read: it waits as a card from now. */
export const keepScan = (id: number, found: ScanFound<ScanKind>) =>
  set(scans.map((one) => (one.id === id ? { ...one, found } : one)));

/** A scan is over: saved, opened, made a note, removed or cancelled. */
export const endScan = (id: number) => set(scans.filter((one) => one.id !== id));

/** The scans that read nothing yet go: a screen that was up when Jot closed doesn't open by itself again. */
export const endUnread = () => {
  if (scans.some((one) => !one.found)) set(scans.filter((one) => one.found));
};

/** Every waiting scan goes. */
export const dropWaitingScans = () => {
  if (scans.length) set([]);
};

onForget(dropWaitingScans);

/** Someone else's scans go: the person here now is `userId`. */
const dropOthers = (userId: string) => {
  if (scans.some((one) => one.userId !== userId)) set(scans.filter((one) => one.userId === userId));
};

/** One scan, by its id. */
export function useWaitingScan(id: number) {
  const now = useSyncExternalStore(subscribe, all, all);
  return now.find((one) => one.id === id);
}

/** This person's scans for the group, the oldest first. Whoever was here before has theirs dropped. */
export function useWaitingScans(groupId: string, userId: string) {
  const now = useSyncExternalStore(subscribe, all, all);
  useEffect(() => dropOthers(userId), [userId]);
  return useMemo(
    () => now.filter((one) => one.groupId === groupId && one.userId === userId),
    [now, groupId, userId],
  );
}
