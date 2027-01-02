import type { SheetChoice } from "@caretook/data/schema";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRevalidator } from "react-router";
import { sameChoice } from "~/lib/booklet/sheetChoice";
import { rpc } from "~/lib/core/rpc";
import { failedSaveFor } from "../../settings/api";

/** What was last asked for. */
type Asked = {
  choice: SheetChoice | null;
  /**
   * Every value the device's copy may pass through on its way there: what it had, and each one saved since. Never one
   * whose save failed: where only its answer was lost, the copy brings it, and the page follows.
   */
  passing: readonly (SheetChoice | null)[];
  /** What the device's copy had when it was asked for. */
  from: SheetChoice | null;
  /** The copy has had another value since, or the server said `choice` is what it has. */
  moved?: boolean;
  /** The device's copy has had it. */
  arrived?: boolean;
  /** What was last saved, or the server last said it has, the copy maybe still without it: a refused save goes back to it. */
  kept?: { choice: SheetChoice | null };
  /** How often the server was asked what it has, the copy still without it. */
  reads?: number;
};

/** How long after the device's copy first has what was asked for the page follows it again, whatever it has by then. */
const SETTLE_MS = 3000;
/** How long the copy may stay without it before the server is asked what it has: someone else's may have come since. */
const ASK_AGAIN_MS = 30_000;
/** Each wait after that is twice the last, and after this many (about 15 minutes) the page asks no more until the next tick. */
const ASKS_MOST = 5;

/** Saves the group's choice as the user the page was shown to, whoever has signed in since. */
export const saveChoice = (groupId: string, userId: string, choice: SheetChoice | null) =>
  rpc.booklet.saveSheetChoice({ groupId, choice }, { context: { forUser: userId } });

/**
 * The group's choice as the page shows it, and its saves: one at a time, each the whole choice, and of those asked
 * for meanwhile only the newest. What was asked for shows until nothing is on its way and the device's copy has it,
 * or has someone else's since. A copy that stays behind longer (`ASK_AGAIN_MS`) is never gone back to, since the next
 * tick would save it over the last: what the server has shows instead, asked again, less and less often, until the copy has that (`ASKS_MOST`).
 * A failed save goes back to what was last saved, and says why.
 */
export function useSheetChoice({
  groupId,
  userId,
  saved,
}: {
  groupId: string;
  userId: string;
  /** What the device's copy has; null for the standard sheet. */
  saved: SheetChoice | null;
}) {
  const { revalidate } = useRevalidator();
  const [asked, setAsked] = useState<Asked | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = useRef<{ choice: SheetChoice | null } | null>(null);
  const running = useRef<Promise<boolean> | null>(null);

  // Someone else's choice since: a value no save of this page's made.
  if (asked && !busy && !asked.passing.some((choice) => sameChoice(choice, saved))) setAsked(null);
  else if (asked && !asked.moved && !sameChoice(asked.from, saved)) setAsked({ ...asked, moved: true });
  // The device's copy has it. An earlier save of a tick taken back may still be on its way there, so not at once; and
  // where the copy had the same already, not before it has moved.
  else if (asked && !busy && !asked.arrived && asked.moved && sameChoice(asked.choice, saved))
    setAsked({ ...asked, arrived: true });
  const arrived = asked?.arrived;
  const reads = asked?.reads;
  const waiting = asked !== null && !busy;
  useEffect(() => {
    const asks = reads ?? 0;
    // The last thing the server said stays; the next tick is built on it, and starts the asking again.
    if (!waiting || (!arrived && asks >= ASKS_MOST)) return;
    let over = false;
    const askServer = async () => {
      const had = await rpc.booklet
        .sheetChoice({ groupId }, { context: { forUser: userId } })
        .catch(() => undefined);
      // A tick made meanwhile has a save of its own.
      if (over) return;
      setAsked(
        (now) =>
          now && {
            ...now,
            ...(had && {
              choice: had.choice,
              passing: [...now.passing, had.choice],
              moved: true,
              kept: { choice: had.choice },
            }),
            reads: (now.reads ?? 0) + 1,
          },
      );
    };
    const timer = setTimeout(
      () => (arrived ? setAsked(null) : void askServer()),
      arrived ? SETTLE_MS : ASK_AGAIN_MS * 2 ** asks,
    );
    return () => {
      over = true;
      clearTimeout(timer);
    };
  }, [waiting, arrived, reads, groupId, userId]);

  /** Whether all asked for by the time nothing was left to send was saved. */
  const drain = async (): Promise<boolean> => {
    let failure: unknown;
    setBusy(true);
    try {
      while (next.current) {
        const one = next.current;
        next.current = null;
        await saveChoice(groupId, userId, one.choice);
        setAsked((now) => now && { ...now, kept: one, passing: [...now.passing, one.choice] });
      }
      return true;
    } catch (e) {
      next.current = null;
      setAsked((now) => (now?.kept ? { ...now, choice: now.kept.choice } : null));
      failure = e;
    } finally {
      // Before what is asked of the failure below: a tick made meanwhile starts a save of its own.
      running.current = null;
      setBusy(false);
    }
    const answer = await failedSaveFor(failure, userId);
    // Someone else has signed in: nothing of theirs is loaded in its place.
    const theirs = "data" in answer;
    const result = theirs ? answer.data : answer;
    if (!result.ok) setError(result.error);
    // Finds a lost connection, as opening the page does.
    if (!theirs) void revalidate();
    return false;
  };

  const ask = (choice: SheetChoice | null): Promise<boolean> => {
    setError(null);
    setAsked((now) => ({
      choice,
      passing: now?.passing ?? [saved],
      from: saved,
      kept: now?.kept,
    }));
    next.current = { choice };
    running.current ??= drain();
    return running.current;
  };

  // For an Undo, which outlives the page: through the same queue while it is open.
  const open = useRef<typeof ask | null>(null);
  useEffect(() => {
    open.current = ask;
    return () => {
      open.current = null;
    };
  });
  const putBack = useCallback(
    async (choice: SheetChoice | null) => {
      if (open.current) return open.current(choice);
      await saveChoice(groupId, userId, choice);
      return true;
    },
    [groupId, userId],
  );

  return { choice: asked ? asked.choice : saved, ask, putBack, error };
}
