import type { QuickEntryStart } from "./useQuickEntry";

import { useSyncExternalStore } from "react";
import { addUnsaved } from "~/lib/app-shell/unsaved";
import { onForget } from "~/lib/auth/onForget";

// What was typed or pasted into Jot before its box was there to take it (`QuickEntrySheet`). Held here, not in the
// sheet, which goes with its group's layout (another group, a page outside it), as what waits in Jot is
// (`waitingScans`). In memory only, each its person's in its group, and dropped at sign-out.

const NOTHING: QuickEntryStart = { text: "", startedAt: null, counted: false };
const lines = new Map<string, QuickEntryStart>();
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const dropOpeningLines = () => {
  lines.clear();
  notify();
};
onForget(dropOpeningLines);
// No reload over one.
addUnsaved(() => [...lines.values()].some(({ text }) => text.trim()));

/** The person's line in this group, live, and what changes it (from the line as it is then, which it returns; null drops it). */
export function useOpeningLine(groupId: string, userId: string) {
  const key = `${userId} ${groupId}`;
  const get = () => lines.get(key) ?? NOTHING;
  const change = (to: (line: QuickEntryStart) => QuickEntryStart | null) => {
    const was = get();
    const next = to(was);
    if (next?.text) lines.set(key, next);
    else lines.delete(key);
    if (get() !== was) notify();
    return was;
  };
  return [useSyncExternalStore(subscribe, get, () => NOTHING), change] as const;
}
