import type { SheetChoice } from "@caretook/data/schema";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRevalidator } from "react-router";
import { sameChoice } from "~/lib/booklet/sheetChoice";
import { rpc } from "~/lib/core/rpc";
import { failedSaveFor } from "../../settings/api";

/** What was last asked for, and every value the device's copy may pass through on its way there. */
type Asked = {
  choice: SheetChoice | null;
  passing: readonly (SheetChoice | null)[];
  /** The device's copy has had it. */
  arrived?: boolean;
};

/** How long after the device's copy first has what was asked for the page follows it again, whatever it has by then. */
const SETTLE_MS = 3000;
/** The same from the last save's answer, should the copy never have it: someone else's may have come first. */
const GIVE_UP_MS = 30_000;

/** Saves the group's choice as the user the page was shown to, whoever has signed in since. */
export const saveChoice = (groupId: string, userId: string, choice: SheetChoice | null) =>
  rpc.booklet.saveSheetChoice({ groupId, choice }, { context: { forUser: userId } });

/**
 * The group's choice as the page shows it, and its saves: one at a time, each the whole choice, and of those asked
 * for meanwhile only the newest. What was asked for shows until nothing is on its way and the device's copy has it,
 * or has someone else's since. A refused save goes back to what was last saved, and says why.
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
  // The device's copy has it. An earlier save of a tick taken back may still be on its way there, so not at once.
  if (asked && !busy && !asked.arrived && sameChoice(asked.choice, saved))
    setAsked({ ...asked, arrived: true });
  const arrived = asked?.arrived;
  const waiting = asked !== null && !busy;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setAsked(null), arrived ? SETTLE_MS : GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [waiting, arrived]);

  /** Whether all asked for by the time nothing was left to send was saved. */
  const drain = async (): Promise<boolean> => {
    let kept: { choice: SheetChoice | null } | null = null;
    let failure: unknown;
    setBusy(true);
    try {
      while (next.current) {
        const one = next.current;
        next.current = null;
        await saveChoice(groupId, userId, one.choice);
        kept = one;
      }
      return true;
    } catch (e) {
      next.current = null;
      const last = kept;
      setAsked((now) => (last && now ? { ...now, choice: last.choice } : null));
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
    setAsked((now) => ({ choice, passing: [...(now?.passing ?? [saved]), choice] }));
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
