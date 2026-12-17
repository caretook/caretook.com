import type { SyncDb } from "~/lib/sync";
import type { DueDosesRows } from "~/lib/medications/dueDoses.sync";
import type { PassRow } from "~/lib/medications/medicationPasses.sync";
import type { MedicationRow } from "~/lib/medications/medications.sync";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { IntervalAnchors } from "~/lib/medications/medicationFormData";

import { useMemo } from "react";
import { useWords } from "~/lib/i18n/useWords";
import { useGroup } from "~/lib/app-shell/group";
import { passIntervalAnchors } from "~/lib/medications/medicationFormData";
import { useDueDoses } from "~/lib/medications/dueDoses.sync";
import { useLiveQuery } from "~/lib/sync";
import { passesQuery, passesWithMedications, toPasses } from "~/lib/medications/medicationPasses.sync";
import { medicationsQuery, toMedications } from "~/lib/medications/medications.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import type { DuePass } from "@caretook/data/schema";
import {
  currentRound,
  isIntervalTiming,
  scheduleHasPass,
  scheduleZoneNote,
  sortPasses,
} from "@caretook/data/schema";

// The Passes screen's data: the group's live passes in the day's order, each
// with the current medications in it, every medication's id and the current
// scheduled ones that could join it, read locally (so it works offline) and
// live (another device's change shows without a reload).

export type PassesRows = { passes: PassRow[]; medications: MedicationRow[] };

/** The loader's first read, so the screen renders complete before the live queries take over. */
export async function loadPasses(db: SyncDb, groupId: string): Promise<PassesRows> {
  const [passes, medications] = await Promise.all([
    readRows<PassRow>(db, passesQuery(groupId)),
    readRows<MedicationRow>(db, medicationsQuery(groupId)),
  ]);
  return { passes, medications };
}

export function usePasses(groupId: string, initial: PassesRows) {
  const passesQ = passesQuery(groupId);
  const passRows = useLiveQuery<PassRow>(passesQ.sql, passesQ.params, initial.passes);
  const medicationsQ = medicationsQuery(groupId);
  const medicationRows = useLiveQuery<MedicationRow>(
    medicationsQ.sql,
    medicationsQ.params,
    initial.medications,
  );
  return useMemo(() => {
    const medications = toMedications(medicationRows);
    return passesWithMedications(toPasses(passRows), medications).map((row) => ({
      ...row,
      // Any status: a stopped medication's doses answered the pass's rounds too.
      memberIds: medications.filter((m) => scheduleHasPass(m.schedule, row.pass.id)).map((m) => m.id),
      // What its edit offers to add: current ones at set times, not in it yet.
      others: medications.filter(
        (m) =>
          !m.deletedAt &&
          m.status === "current" &&
          m.schedule.type === "scheduled" &&
          !scheduleHasPass(m.schedule, row.pass.id),
      ),
    }));
  }, [passRows, medicationRows]);
}

/**
 * The rows in the order they read in: by each one's round today (an interval
 * pass's stored time is stale; with no round today it stands), then name.
 */
export function byRound<Row extends { pass: LocalPass }>(
  rows: readonly Row[],
  today: ReadonlyMap<string, Pick<DuePass, "time">>,
): Row[] {
  const byId = new Map(rows.map((row) => [row.pass.id, row]));
  return sortPasses(
    rows.map(({ pass }) => ({
      ...pass,
      time: (isIntervalTiming(pass.timing) ? today.get(pass.id)?.time : undefined) ?? pass.time,
    })),
  ).flatMap(({ id }) => byId.get(id) ?? []);
}

/** "Times are in Los Angeles time" (or the recipient's place), when this device is in another zone than the recipient (the tab and its sheets say it). */
export function usePassZoneNote() {
  const group = useGroup();
  const words = useWords();
  return scheduleZoneNote(
    group.recipient?.timeZone ?? null,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    words,
    group.recipient,
  );
}

/**
 * Today's round of each named pass (its `currentRound`), by pass id, live,
 * and the recipient's zone it's read in (the cards' double-dose times), and
 * what a pass's Next dose at starts from (`anchorsOf`, over the medications in
 * it, read as of the call: an event's to make); `initial` is the loader's `loadDueDoses`.
 */
export function useTodayPasses(
  groupId: string,
  initial: DueDosesRows,
): {
  today: ReadonlyMap<string, DuePass>;
  timeZone: string;
  anchorsOf: (pass: Pick<LocalPass, "id">, medicationIds: readonly string[]) => IntervalAnchors;
} {
  const { due, passes, timeZone, lastAnswers } = useDueDoses(groupId, initial);
  const today = useMemo(
    () =>
      new Map(
        passes.flatMap(({ id }) => {
          // Today's rounds only: Given all here never answers tomorrow's.
          const round = currentRound({ slots: due.slots, tomorrow: [] }, passes, id);
          return round ? [[id, round] as const] : [];
        }),
      ),
    [due, passes],
  );
  const anchorsOf = (pass: Pick<LocalPass, "id">, medicationIds: readonly string[]) =>
    passIntervalAnchors({ due, lastAnswers, passId: pass.id, medicationIds, passes, now: new Date() });
  return { today, timeZone, anchorsOf };
}
