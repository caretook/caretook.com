import type { CompletionName } from "~/lib/assistant/quickEntryCompletion";
import type { QuickEntryReads } from "./useQuickEntryReads";

import { useEffect, useMemo, useState } from "react";
import { DEFAULT_UNITS, parseQuickEntry } from "@caretook/data/schema";
import { useGroup } from "~/lib/app-shell/group";
import { completeLabTest, completeName, inLabLine } from "~/lib/assistant/quickEntryCompletion";
import { reduceRecentLines, useRecentLines } from "~/lib/assistant/recentLines";

const NO_LINES: string[] = [];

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
 * starts (after `labs:`, the lab tests), what the group usually logs around now (`usualAtHour`, in the
 * recipient's zone), and your own recent lines in this group. The recent
 * lines are read once the box has painted: each is parsed again against the
 * group's names, the most a first open paid for before its field showed.
 */
export function useQuickEntrySuggestions({
  groupId,
  text,
  reads,
}: {
  groupId: string;
  text: string;
  /** The device's names, passes and usual entries (the box reads them). */
  reads: QuickEntryReads;
}) {
  const group = useGroup();
  const timeZone = group.recipient?.timeZone ?? deviceZone();
  const { medications, providers, passes, usual, labTests } = reads;

  const painted = usePainted();
  const lines = useRecentLines(group.userId, groupId);
  const stored = painted ? lines : NO_LINES;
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
  const completions = useMemo(
    () => (inLabLine(text) ? completeLabTest(text, labTests) : completeName(text, names)),
    [text, names, labTests],
  );

  return { usual, recent, completions };
}
