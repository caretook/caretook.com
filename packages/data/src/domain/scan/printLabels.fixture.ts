import type { FixtureLabel } from "./labels.fixture";

// By the package's own name, not "./labels.fixture": the commit guard runs this file in plain Node, which
// resolves no path without its ending.
import { SCAN_LABELS } from "@caretook/data/scan-labels";

// The made-up labels that are printed, taped over a bottle's own and recorded: each carries a printed code that
// names it, so a recording of one knows its right answers. No label text of its own: every one is of SCAN_LABELS.

/** What every printed code starts with: its one home. */
export const PRINT_CODE_PREFIX = "CTK-";

/**
 * The labels the check's page shows, and the two that wrap as a narrow bottle's do. A label's code is its place
 * here, so that it stays short enough to read off a curved bottle: add at the end, and never move or remove one,
 * or sheets already printed and recordings already kept would name another label.
 */
const PRINT_IDS = [
  "A",
  "C",
  "B",
  "Garbled",
  "Spanish",
  "Release",
  "TwoNumbers",
  "OtherWords",
  "Hyphen",
  "UnitBelow",
];

export const PRINT_LABELS: readonly FixtureLabel[] = PRINT_IDS.map((id) => {
  const label = SCAN_LABELS.find((one) => one.id === id);
  if (!label) throw new Error(`no made-up label ${id}`);
  return label;
});

/** The code printed under a label: "CTK-01". */
export const printCode = (label: Pick<FixtureLabel, "id">) => {
  const place = PRINT_IDS.indexOf(label.id);
  if (place < 0) throw new Error(`${label.id} is no print label`);
  return `${PRINT_CODE_PREFIX}${String(place + 1).padStart(2, "0")}`;
};

/** The print label a code names, or null for any other text. */
export const printLabel = (code: string): FixtureLabel | null =>
  PRINT_LABELS.find((label) => printCode(label) === code) ?? null;
