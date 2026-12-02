import type { QuickEntryPass, DuePass } from "@caretook/data/schema";
import type { DueAt } from "./quickEntryCards";

import { useMemo } from "react";
import {
  asNeededRounds,
  currentRound,
  isIntervalTiming,
  sortPasses,
  duePasses,
  givenByName,
  isNamedPass,
  isPassDueNow,
  passLogIdFor,
} from "@caretook/data/schema";
import { toDueDosesInput, useDueDoses } from "~/lib/medications/dueDoses.sync";

const NONE: never[] = [];

/**
 * The group's passes as quick entry reads them, live from the device (so it
 * works offline) and re-evaluated with the clock: each live pass with the
 * doses giving it by name now writes (`givenByName`, as Save does), so its
 * open count is that many and its time the round they're for (an interval
 * pass's stored time is only its last clock time); due when there are some and
 * their round is due now, or is an earlier one (a clock pass's last night's
 * round, just after midnight); none, never due. And today's named passes due
 * now with doses to write (the one-tap chip, easy mode's Now block). `dueAt`
 * is the same rows as the engine reads them at any moment. Nothing until the
 * device's rows are read live (`fresh`: never the tile cache's remembered
 * rows), so "gave meds" never means a pass that only looks due. An as-needed
 * pass is offered with its current medications as its count, never due.
 */
export function useQuickEntryPasses(groupId: string): {
  passes: readonly QuickEntryPass[];
  dueNow: readonly (DuePass & { passId: string; name: string })[];
  dueAt: DueAt | null;
} {
  const { due, fresh, now, passes, rows } = useDueDoses(groupId);
  return useMemo(() => {
    if (!fresh) return { passes: NONE, dueNow: NONE, dueAt: null };
    const input = toDueDosesInput(rows, new Date(now));
    const live = sortPasses(passes.filter((p) => !p.deletedAt));
    const open = new Map(live.map((pass) => [pass.id, givenByName(input, passes, pass.id).writes]));
    const asNeeded = new Map(asNeededRounds(due, live).map((r) => [r.passId, r.medications.length]));
    const quick = live.map((pass): QuickEntryPass => {
      if (pass.timing?.type === "asNeeded")
        return {
          id: pass.id,
          name: pass.name,
          time: pass.time,
          due: false,
          open: asNeeded.get(pass.id) ?? 0,
          asNeeded: true,
        };
      const round = currentRound(due, passes, pass.id);
      const writes = open.get(pass.id) ?? NONE;
      const first = writes[0];
      const interval = isIntervalTiming(pass.timing);
      return {
        id: pass.id,
        name: pass.name,
        time: first?.scheduledFor ?? (interval && round ? round.time : pass.time),
        due: !!first && !!round && (isPassDueNow(round) || first.passLogId !== passLogIdFor(round)),
        open: writes.length,
        interval,
      };
    });
    const dueNow = duePasses(due, passes)
      .filter(isNamedPass)
      .filter((p) => isPassDueNow(p) && !!open.get(p.passId)?.length);
    return { passes: quick, dueNow, dueAt: (at) => toDueDosesInput(rows, at) };
  }, [due, fresh, now, passes, rows]);
}
