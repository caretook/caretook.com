import { useSyncExternalStore } from "react";
import { addUnsaved } from "~/lib/app-shell/unsaved";

// How many photos wait to be checked in the place under a key, for what stands round that place (Jot's sheet,
// which stays whole while anything waits in its list): a count only, in memory.
/** Whose photos: the one key a place sets them aside under and its frame hears their count by. */
export const displaysKey = (groupId: string, userId: string) => `${groupId} ${userId}`;

let waits: { key: string; count: number } | null = null;
const heard = new Set<() => void>();
// As the lines (`waitingScans`): the page doesn't reload by itself over them.
addUnsaved(() => !!waits);
/** The place under `key` has this many photos waiting. */
export const setDisplaysWaiting = (key: string, count: number) => {
  if (waits?.key === key ? waits.count === count : !count) return;
  waits = count ? { key, count } : null;
  for (const one of heard) one();
};
const hear = (one: () => void) => {
  heard.add(one);
  return () => void heard.delete(one);
};
/** How many photos wait for anyone in a group: for the count Jot's button wears, with its lines'. */
export const useDisplaysWaitingIn = (groupId: string) => {
  const count = () => (waits?.key.startsWith(`${groupId} `) ? waits.count : 0);
  return useSyncExternalStore(hear, count, () => 0);
};
/** How many photos wait in the place under `key`. */
export const useDisplaysWaiting = (key: string) => {
  const count = () => (waits?.key === key ? waits.count : 0);
  return useSyncExternalStore(hear, count, () => 0);
};
