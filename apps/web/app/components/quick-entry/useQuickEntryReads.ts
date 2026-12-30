import type { PredictionRow } from "~/lib/assistant/quickEntrySuggestions.sync";

import { useMemo } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { useHasOwnNote } from "~/lib/assistant/firstNote.sync";
import { USUAL_DAYS, usualAtHour } from "~/lib/assistant/quickEntryPredictions";
import { predictionEntriesQuery, toPredictionEntries } from "~/lib/assistant/quickEntrySuggestions.sync";
import { useNow } from "~/lib/live-notes/editors.sync";
import { useLiveQuery } from "~/lib/sync";
import { useOwnLabTests } from "~/lib/timeline/labHistory.sync";
import { useSymptomTypes } from "~/lib/timeline/symptomTypes.sync";
import { useQuickEntryData } from "./useQuickEntryData";
import { useQuickEntryPasses } from "./useQuickEntryPasses";
import { addDays, dayInZone, startOfDay } from "@caretook/data/domain";

/** "Around now" moves on with the clock: recheck every few minutes. */
const USUAL_TICK_MS = 5 * 60_000;

const NO_ROWS: PredictionRow[] = [];

const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * What the group usually logs around now (`usualAtHour`, in the recipient's
 * zone), live from the device's last few weeks of entries.
 */
function useUsualAtHour(groupId: string) {
  const group = useGroup();
  const timeZone = group.recipient?.timeZone ?? deviceZone();
  const now = useNow(USUAL_TICK_MS);

  // From the start of the day before the first day looked at (a window can
  // start before its day does), so the query only changes once a day.
  const today = dayInZone(new Date(now), timeZone);
  const since = startOfDay(addDays(today, -(USUAL_DAYS + 1)), timeZone).toISOString();
  const query = predictionEntriesQuery(groupId, since);
  const rows = useLiveQuery<PredictionRow>(query.sql, query.params, NO_ROWS);
  return useMemo(
    () => usualAtHour(toPredictionEntries(rows), new Date(now), timeZone),
    [rows, now, timeZone],
  );
}

/**
 * Everything quick entry reads from the device, live (so it works offline):
 * the names it matches (`useQuickEntryData`), the passes and which are due
 * (`useQuickEntryPasses`), the symptom catalog, what's usually logged
 * around now, whether you've written a note here yet (`useHasOwnNote`), and
 * the tests of its lab results.
 * One hook, so the quick entry sheet can hold them while it's closed and
 * hand them to its box (`QuickEntryBox`'s `reads`).
 */
export function useQuickEntryReads(groupId: string) {
  const { medications, providers, members, loaded } = useQuickEntryData(groupId);
  const { passes, dueNow, dueAt } = useQuickEntryPasses(groupId);
  const symptoms = useSymptomTypes(groupId);
  const usual = useUsualAtHour(groupId);
  const hasOwnNote = useHasOwnNote(groupId, useGroup().userId);
  const labTests = useOwnLabTests(groupId);
  return useMemo(
    () => ({
      medications,
      providers,
      members,
      loaded,
      passes,
      dueNow,
      dueAt,
      symptoms,
      usual,
      hasOwnNote,
      labTests,
    }),
    [medications, providers, members, loaded, passes, dueNow, dueAt, symptoms, usual, hasOwnNote, labTests],
  );
}

/** Quick entry's device reads (`useQuickEntryReads`). */
export type QuickEntryReads = ReturnType<typeof useQuickEntryReads>;
