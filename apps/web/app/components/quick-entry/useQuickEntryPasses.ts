import type { QuickEntryPass, DuePass } from "@caretook/data/schema";
import type { DueAt } from "./quickEntryCards";

import { useMemo } from "react";
import {
  canGiveRound,
  currentRound,
  sortPasses,
  duePasses,
  isNamedPass,
  isPassDueNow,
} from "@caretook/data/schema";
import { toDueDosesInput, useDueDoses } from "~/lib/medications/dueDoses.sync";

const NONE: never[] = [];

/**
 * The group's passes as quick entry reads them, live from the device (so it
 * works offline) and re-evaluated with the clock: each live pass with
 * whether its current round (`currentRound`) is due now and how many of that
 * round's medications are open, none while it's too early to give
 * (`canGiveRound`), an interval pass at that round's time (the parser's
 * `passes`); and today's named passes due now (the one-tap chip, easy mode's
 * Now block). `dueAt` is the same rows as
 * the engine reads them at any moment. Nothing until the device's rows
 * are read live (`fresh`: never the tile cache's remembered rows), so "gave
 * meds" never means a pass that only looks due.
 */
export function useQuickEntryPasses(groupId: string): {
  passes: readonly QuickEntryPass[];
  dueNow: readonly (DuePass & { passId: string; name: string })[];
  dueAt: DueAt | null;
} {
  const { due, fresh, now, passes, rows } = useDueDoses(groupId);
  return useMemo(() => {
    if (!fresh) return { passes: NONE, dueNow: NONE, dueAt: null };
    const today = duePasses(due, passes).filter(isNamedPass);
    const quick = sortPasses(passes.filter((p) => !p.deletedAt)).map((pass): QuickEntryPass => {
      const round = currentRound(due, passes, pass.id);
      return {
        id: pass.id,
        name: pass.name,
        // An interval pass's stored time is only its last clock time.
        time: pass.timing && round ? round.time : pass.time,
        due: !!round && isPassDueNow(round),
        open: round && canGiveRound(round, new Date(now)) ? round.open.length : 0,
        interval: !!pass.timing,
      };
    });
    return { passes: quick, dueNow: today.filter(isPassDueNow), dueAt: (at) => toDueDosesInput(rows, at) };
  }, [due, fresh, now, passes, rows]);
}
