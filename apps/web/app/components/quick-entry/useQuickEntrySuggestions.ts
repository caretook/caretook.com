import type { QuickEntryPass } from "@caretook/data/schema";
import type { CompletionName } from "~/lib/assistant/quickEntryCompletion";
import type { PredictionRow } from "~/lib/assistant/quickEntrySuggestions.sync";

import { useEffect, useMemo, useState } from "react";
import { DEFAULT_UNITS, parseQuickEntry } from "@caretook/data/schema";
import { useGroup } from "~/lib/app-shell/group";
import { completeName } from "~/lib/assistant/quickEntryCompletion";
import { USUAL_DAYS, usualAtHour } from "~/lib/assistant/quickEntryPredictions";
import { reduceRecentLines, useRecentLines } from "~/lib/assistant/recentLines";
import { useLiveQuery } from "~/lib/sync";
import { useNow } from "~/lib/live-notes/editors.sync";
import { predictionEntriesQuery, toPredictionEntries } from "~/lib/assistant/quickEntrySuggestions.sync";
import { useQuickEntryData } from "./useQuickEntryData";
import { addDays, dayInZone, startOfDay } from "@caretook/data/domain";

/** "Around now" moves on with the clock: recheck every few minutes. */
const USUAL_TICK_MS = 5 * 60_000;

const NO_ROWS: PredictionRow[] = [];
const NO_LINES: string[] = [];
const NO_PASSES: QuickEntryPass[] = [];

const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * False on the first render, true once the browser has painted it (the
 * frame after, then a task): what can wait for that stays out of the render
 * that shows the box, so the box (and the sheet's field) appears on the tap.
 */
function usePainted() {
  const [painted, setPainted] = useState(false);
  useEffect(() => {
    let task: ReturnType<typeof setTimeout> | undefined;
    const frame = requestAnimationFrame(() => {
      task = setTimeout(() => setPainted(true));
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(task);
    };
  }, []);
  return painted;
}

/**
 * Quick entry's suggestions for what's typed so far, all from this device
 * (so they work offline): the medication, pass and provider names the last word
 * starts, what the group usually logs around now (`usualAtHour`, in the
 * recipient's zone), and your own recent lines in this group. The recent
 * lines are read once the box has painted: each is parsed again against the
 * group's names, the most a first open paid for before its field showed.
 */
export function useQuickEntrySuggestions({
  groupId,
  text,
  passes = NO_PASSES,
}: {
  groupId: string;
  text: string;
  /** The group's passes (the box reads them), for their names. */
  passes?: readonly QuickEntryPass[];
}) {
  const group = useGroup();
  const timeZone = group.recipient?.timeZone ?? deviceZone();
  const now = useNow(USUAL_TICK_MS);

  // From the start of the day before the first day looked at (a window can
  // start before its day does), so the query only changes once a day.
  const today = dayInZone(new Date(now), timeZone);
  const since = startOfDay(addDays(today, -(USUAL_DAYS + 1)), timeZone).toISOString();
  const query = predictionEntriesQuery(groupId, since);
  const rows = useLiveQuery<PredictionRow>(query.sql, query.params, NO_ROWS);
  const usual = useMemo(
    () => usualAtHour(toPredictionEntries(rows), new Date(now), timeZone),
    [rows, now, timeZone],
  );

  const painted = usePainted();
  const lines = useRecentLines(group.userId, groupId);
  const stored = painted ? lines : NO_LINES;

  const { medications, providers } = useQuickEntryData(groupId);
  // Lines stored before notes and vital values were left out are reduced as they're read.
  const recent = useMemo(
    () =>
      reduceRecentLines(
        stored,
        (line) =>
          parseQuickEntry(line, {
            now: new Date(),
            timeZone,
            units: DEFAULT_UNITS,
            medications,
            providers,
            passes,
          }).parts,
      ),
    [stored, timeZone, medications, providers, passes],
  );
  const names = useMemo<CompletionName[]>(
    () => [
      ...medications.map((m) => ({ id: m.id, name: m.name, kind: "medication" as const })),
      ...passes.map((p) => ({ id: p.id, name: p.name, kind: "pass" as const })),
      ...providers.map((p) => ({ id: p.id, name: p.name, kind: "provider" as const })),
    ],
    [medications, passes, providers],
  );
  const completions = useMemo(() => completeName(text, names), [text, names]);

  return { usual, recent, completions };
}
