import type { DisplayKind } from "@caretook/data/domain";
import type { DisplayNamed, DisplayRead, ReadOptions } from "./displayRead";

import { onForget } from "~/lib/auth/onForget";
import { namedAs, readDisplay } from "./displayRead";
import { setDisplaysWaiting } from "./displaysWaiting";

// The photos of devices' screens a person takes one after another, while the camera stays open: each is "got" at
// once and read behind the camera, in turn (the phone holds one picture at a time), or, where the phone doesn't
// read such a device, left for the person to type from: either way three devices are three quick taps and the
// looking comes after. A photo lives here, in memory, until it is removed or the queue is cleared (Save or
// Cancel); nothing is kept, sent or logged.

/** One photo and how far its reading has come. */
export type QueuedDisplay = {
  id: number;
  picture: Blob;
  /** When it was taken: its reading is saved at this time, not at the time it was checked. */
  takenAt: number;
} & (
  | { state: "reading" }
  /** Read: its kind, what the rules name, and the answers they came from (so another kind asks nothing). */
  | { state: "read"; kind: DisplayKind; named: DisplayNamed; answers: (string | null)[] }
  /**
   * Not read: nobody could say which device (`kind`: the person can), the phone read no numbers (`failed`), or it
   * doesn't read this kind and nobody tried (`typed`). `kind`: the device it is, where the place, the words round
   * its screen or the person said: its numbers are typed beside the photo.
   */
  | { state: "missed"; why: "kind" | "failed"; kind?: DisplayKind }
  | { state: "missed"; why: "typed"; kind: DisplayKind }
);

export type DisplayQueue = {
  /**
   * Takes a photo in and starts its reading, where the phone reads such a device; answers its id at once. `seen`:
   * the device the words round its screen named, which saves asking the model which it is. `at`: when it was taken, if not now.
   */
  add: (picture: Blob, known?: DisplayKind, seen?: DisplayKind | null, at?: number) => number;
  items: () => readonly QueuedDisplay[];
  /** Whether any photo is still being read. */
  reading: () => boolean;
  /**
   * The person says which device a photo shows: named again from its answers, or read with the kind told; a kind
   * the phone doesn't read is theirs to type.
   */
  as: (id: number, kind: DisplayKind) => void;
  remove: (id: number) => void;
  /** These photos are saved: their pictures are let go at once, their places in the list kept. */
  spend: (ids: readonly number[]) => void;
  /** Every photo let go. */
  clear: () => void;
  subscribe: (watcher: () => void) => () => void;
};

type Reader = (picture: Blob, options?: ReadOptions) => Promise<DisplayRead>;

/** `reads`: the kinds this phone reads, asked as each photo comes: the phone may say so after the first. */
export function displayQueue({
  reads,
  read = readDisplay,
  now = Date.now,
}: {
  reads: () => readonly DisplayKind[];
  read?: Reader;
  now?: () => number;
}): DisplayQueue {
  let list: readonly QueuedDisplay[] = [];
  let next = 1;
  const watchers = new Set<() => void>();
  const set = (to: readonly QueuedDisplay[]) => {
    list = to;
    for (const watcher of watchers) watcher();
  };
  /** A reading's end, put on its photo if that is still here and still waits for this reading. */
  const settle = (id: number, said: DisplayRead, known?: DisplayKind) =>
    set(
      list.map((one): QueuedDisplay => {
        if (one.id !== id || one.state !== "reading") return one;
        const { picture, takenAt } = one;
        if ("failed" in said)
          return { id, picture, takenAt, state: "missed", why: "failed", ...(known && { kind: known }) };
        if (said.kind === null) return { id, picture, takenAt, state: "missed", why: "kind" };
        return {
          id,
          picture,
          takenAt,
          state: "read",
          kind: said.kind,
          named: said.named,
          answers: said.answers,
        };
      }),
    );
  const start = (id: number, picture: Blob, known?: DisplayKind, seen?: DisplayKind | null) =>
    void read(picture, { ...(known && { known }), ...(seen && { seen }), kinds: reads() }).then(
      (said) => settle(id, said, known),
      () => settle(id, { failed: true }, known),
    );
  return {
    add(picture, known, seen, at = now()) {
      const id = next++;
      const photo = { id, picture, takenAt: at };
      const kind = known ?? seen;
      const here = reads();
      if (kind ? here.includes(kind) : here.length) {
        set([...list, { ...photo, state: "reading" }]);
        start(id, picture, known, seen);
      } else
        set([
          ...list,
          kind
            ? { ...photo, state: "missed", why: "typed", kind }
            : { ...photo, state: "missed", why: "kind" },
        ]);
      return id;
    },
    items: () => list,
    reading: () => list.some((one) => one.state === "reading"),
    as(id, kind) {
      const one = list.find((item) => item.id === id);
      if (!one || one.state === "reading" || one.kind === kind) return;
      const { picture, takenAt } = one;
      if (!reads().includes(kind))
        return set(
          list.map((item) =>
            item.id === id ? { id, picture, takenAt, state: "missed", why: "typed", kind } : item,
          ),
        );
      if (one.state === "read") {
        const again = namedAs(one, kind);
        return set(list.map((item) => (item.id === id ? { ...one, kind, named: again.named } : item)));
      }
      set(list.map((item) => (item.id === id ? { id, picture, takenAt, state: "reading" } : item)));
      start(id, picture, kind);
    },
    remove: (id) => set(list.filter((one) => one.id !== id)),
    spend: (ids) => set(list.map((one) => (ids.includes(one.id) ? { ...one, picture: new Blob([]) } : one))),
    clear: () => set([]),
    subscribe(watcher) {
      watchers.add(watcher);
      return () => void watchers.delete(watcher);
    },
  };
}

/**
 * A place's photos with the pictures drawn of them (object URLs, by photo id), and `left`: what the person had
 * done with them so far (the place's own to read: the photos taken out, the numbers typed in the check).
 */
export type KeptDisplays<Left = unknown> = {
  queue: DisplayQueue;
  urls: ReadonlyMap<number, string>;
  left: Left;
};

// A place that leaves for a while and comes back (Jot, closing for a medicine's full form) sets its photos
// aside here, still in memory and nowhere else, under a key that says whose they are (the group and the person):
// a photo waiting to be checked is a reading not yet saved (B-3986). They go when another key asks, at sign-out
// with the rest a person leaves on a device, and when the place closes for good.
let aside: { key: string; kept: KeptDisplays } | null = null;
/** The key whose place is about to close only for a while. */
let away: string | null = null;

// The queues places hold right now: at sign-out, and when another person opens the device's copy, each is
// emptied where it stands, so a place that closes after that has nothing left to set aside.
const held = new Set<DisplayQueue>();
/** A place holds `queue` until what this gives back is called. */
export const holdDisplays = (queue: DisplayQueue) => {
  held.add(queue);
  return () => void held.delete(queue);
};

const letGo = ({ queue, urls }: KeptDisplays) => {
  queue.clear();
  for (const url of urls.values()) URL.revokeObjectURL(url);
};

/** The place under `key` is about to close for a while, not for good: said just before it does. */
export const leaveDisplaysFor = (key: string) => {
  away = key;
};
/** Whether the place under `key` closes only for a while; asked once, as it closes. */
export const displaysAway = (key: string) => {
  const is = away === key;
  away = null;
  return is;
};
/** Sets a place's photos aside; any others set aside before go. */
export const setDisplaysAside = (key: string, kept: KeptDisplays) => {
  if (aside && aside.kept.queue !== kept.queue) letGo(aside.kept);
  aside = { key, kept };
};
/** The photos set aside under `key`, to go on with; another key's are let go. */
export const displaysAside = (key: string): KeptDisplays | undefined => {
  if (aside && aside.key !== key) dropDisplaysAside();
  return aside?.kept;
};
/** What is set aside now, whoever's, looked at only: nothing is let go by asking. */
export const displaysSetAside = (): KeptDisplays | undefined => aside?.kept;
/** The place holding `queue` closed for good: it is set aside no longer (its holder lets its photos go). */
export const endDisplaysAside = (queue: DisplayQueue) => {
  if (aside?.kept.queue === queue) aside = null;
};
/** Whatever is set aside goes. */
export const dropDisplaysAside = () => {
  if (aside) letGo(aside.kept);
  if (aside) setDisplaysWaiting(aside.key, 0);
  aside = null;
  away = null;
};
onForget(() => {
  for (const queue of held) queue.clear();
  dropDisplaysAside();
});
