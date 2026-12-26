import type { QuickEntryReads } from "./useQuickEntryReads";

import { useLayoutEffect } from "react";
import { useQuickEntryReads } from "./useQuickEntryReads";

// What the sheet loads after the page (`QuickEntrySheet`): the box, with the parser, the device reads and the
// scanner's code it needs. Only that sheet imports this, and lazily.
export { QuickEntryBox } from "./QuickEntryBox";

/** Holds the box's device reads open while it is mounted, the sheet open or not, and hands each to `onReads`. */
export function QuickEntryReadsHeld({
  groupId,
  onReads,
}: {
  groupId: string;
  onReads: (reads: QuickEntryReads) => void;
}) {
  const reads = useQuickEntryReads(groupId);
  useLayoutEffect(() => onReads(reads), [reads, onReads]);
  return null;
}
