import type { ScanKind } from "@caretook/data/domain";
import type { RecentAction } from "~/lib/app-shell/recentActions";
import type { StillRefusal } from "./readStill";
import type { ReviewRow } from "./reviewRows";
import type { ScanFound, ScanMatch } from "./scanFound";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { onForget } from "~/lib/auth/onForget";

// What Jot was given and hasn't saved: each paste, file and scan is a line under its box until it is saved,
// removed or Jot closes on it saved. Held here, not in the box, because the box goes when Jot closes (a label's
// "More details" opens the form over it) and every other line, with the edits made in its check, must still be
// there when Jot opens again. In memory only, as `scanHandover`: never in history state or storage, and dropped
// at sign-out with the rest a person leaves on a device (`onForget`). Each is its person's besides: nobody else
// on the device is shown one.

/** What a line can be read as: a reader's kind, or a note, which every text is. */
export type ReadAs = ScanKind | "note";
/** What was put into Jot: pasted words, or a file. */
export type Given = { text: string } | { file: Blob };
/** A check's rows as it left them, whichever kind's. */
type KeptRows = readonly ReviewRow<string>[];

/** One line of Jot's. With neither `given` nor `found` its camera screen is still up. */
export type WaitingScan = {
  id: number;
  groupId: string;
  userId: string;
  /** Pasted or picked, and not read yet. */
  given?: Given;
  /** Why a file gave no words. */
  refused?: StillRefusal;
  found: ScanFound<ScanKind> | null;
  /** What it is shown as; the person's pick wins over the likeliest. */
  as: ReadAs;
  /** The rows each kind's check was left with, edits and all. */
  kept?: Partial<Record<ScanKind, KeptRows>>;
  /** It was saved: that action, with its Undo. */
  added?: Pick<RecentAction, "id" | "label">;
  /** The person took it away: its Undo shows in its place for a while. */
  removed?: boolean;
};

let scans: readonly WaitingScan[] = [];
let next = 0;
const listeners = new Set<() => void>();

const set = (to: readonly WaitingScan[]) => {
  scans = to;
  for (const listener of listeners) listener();
};
const change = (id: number, to: (one: WaitingScan) => WaitingScan) =>
  set(scans.map((one) => (one.id === id ? to(one) : one)));
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const all = () => scans;

/** A new line of this person's for the group: what was `given`, or a camera screen about to open; its id. */
export function startScan(groupId: string, userId: string, given?: Given) {
  const id = next++;
  set([...scans, { id, groupId, userId, found: null, as: "note", ...(given && { given }) }]);
  return id;
}

/** What it read, shown the likeliest way; a text no reader knows is a note. */
export const keepScan = (id: number, found: ScanFound<ScanKind>) =>
  change(id, ({ given: _, ...one }) => ({ ...one, found, as: found.readings[0]?.kind ?? "note" }));

/** A file that gave no words. */
export const refuseScan = (id: number, refused: StillRefusal) =>
  change(id, ({ given: _, ...one }) => ({ ...one, refused }));

/** Shown another way, with that way's reading when it was only now read so. */
export const readScanAs = (id: number, as: ReadAs, reading?: ScanMatch<ScanKind>) =>
  change(id, (one) => ({
    ...one,
    as,
    found:
      one.found && reading
        ? {
            ...one.found,
            readings: [...one.found.readings.filter(({ kind }) => kind !== reading.kind), reading],
          }
        : one.found,
  }));

/** A check was left: its rows as they stand, for the next look. */
export const keepRows = (id: number, kind: ScanKind, rows: KeptRows) =>
  change(id, (one) => ({ ...one, kept: { ...one.kept, [kind]: rows } }));

/** It was saved, by this action; null: that was undone, and it waits again as it was checked. */
export const markAdded = (id: number, action: Pick<RecentAction, "id" | "label"> | null) =>
  change(id, ({ added: _, ...one }) =>
    action ? { ...one, added: { id: action.id, label: action.label } } : one,
  );

/** Taken away by the person, or brought back. */
export const removeScan = (id: number, removed: boolean) => change(id, (one) => ({ ...one, removed }));

/** A line is over: removed, cancelled, or saved from the full form. */
export const endScan = (id: number) => set(scans.filter((one) => one.id !== id));

/** Jot is closing for the full form ("More details"), not for good: it comes back when the form closes. */
let away = false;
export const leaveForForm = () => {
  away = true;
};

/**
 * Jot closed: what it added goes, unless it only left for the form. What was removed goes for good, and a camera
 * screen that was up doesn't open by itself again.
 */
export const endSitting = () => {
  const stays = (one: WaitingScan) =>
    !one.removed && (one.added ? away : !!(one.given ?? one.refused ?? one.found));
  if (!scans.every(stays)) set(scans.filter(stays));
  away = false;
};

/** Every line goes. */
export const dropWaitingScans = () => {
  if (scans.length) set([]);
};

onForget(dropWaitingScans);

/** Someone else's go: the person here now is `userId`. */
const dropOthers = (userId: string) => {
  if (scans.some((one) => one.userId !== userId)) set(scans.filter((one) => one.userId === userId));
};

/** This person's lines for the group, the oldest first. Whoever was here before has theirs dropped. */
export function useWaitingScans(groupId: string, userId: string) {
  const now = useSyncExternalStore(subscribe, all, all);
  useEffect(() => dropOthers(userId), [userId]);
  return useMemo(
    () => now.filter((one) => one.groupId === groupId && one.userId === userId),
    [now, groupId, userId],
  );
}

/** Waiting lines are what a person still has to check or add: not one added, removed, refused or still in the camera. */
const waiting = (groupId: string) =>
  scans.filter((one) => one.groupId === groupId && !one.added && !one.removed && (one.given ?? one.found))
    .length;
const none = () => 0;
/** How many lines wait in Jot for the group, for its button. */
export const useWaitingCount = (groupId: string) =>
  useSyncExternalStore(subscribe, () => waiting(groupId), none);
