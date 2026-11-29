// The Undo after ticking todos done: the ticks made close together share one
// offer ("Done: Call the pharmacy", then "Done: 3 to-dos"), whose Undo
// reopens them all. Each tick restarts its time (about 10 s); a tick after
// that, or in another group, starts a fresh offer. `useTodoTick` shows the
// offer as the shared toast. Plain module state (no React); pure apart from
// the clock; web:unit tests it.

import { completedText } from "@caretook/data/domain";

/** How long Undo is offered, from the latest tick. */
export const TODO_UNDO_MS = 10_000;

export type TodoTicked = { todoId: string; title: string };

export type TodoUndo = {
  /** One key per offer, kept while ticks join it. */
  key: string;
  groupId: string;
  /** The todos ticked, oldest first; a todo ticked twice is listed once. */
  ticks: readonly TodoTicked[];
  /** Epoch ms after which a new tick starts a fresh offer. */
  expiresAt: number;
};

let offer: TodoUndo | null = null;

/** The live offer, or null when none is (or its time is up). */
export function currentTodoUndo(now = Date.now()): TodoUndo | null {
  return offer && offer.expiresAt > now ? offer : null;
}

/** Add a todo just ticked done to the live offer for its group, or start one; returns the offer. */
export function offerTodoUndo(groupId: string, tick: TodoTicked, now = Date.now()): TodoUndo {
  const live = currentTodoUndo(now);
  const joined = live?.groupId === groupId ? live : null;
  offer = {
    key: joined?.key ?? `${now}-${tick.todoId}`,
    groupId,
    ticks: [...(joined?.ticks.filter((t) => t.todoId !== tick.todoId) ?? []), tick],
    expiresAt: now + TODO_UNDO_MS,
  };
  return offer;
}

/** Stop offering `key`'s Undo (it was used), so the next tick starts afresh. With no key, any offer. */
export function clearTodoUndo(key?: string) {
  if (key === undefined || offer?.key === key) offer = null;
}

/** "Done: Call the pharmacy" for one todo, "Done: 3 to-dos" for several. */
export const todoUndoLabel = (ticks: readonly TodoTicked[]) =>
  ticks.length === 1 ? completedText(ticks[0]!.title) : `Done: ${ticks.length} to-dos`;
