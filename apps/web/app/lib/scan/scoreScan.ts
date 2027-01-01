import type { FixtureLabel } from "@caretook/data/scan-labels";

import { scanTokens } from "@caretook/data/domain";

// Scores what the phone read against the made-up labels shown to it: numbers
// only, so the person holding the phone judges nothing.

/** A reading against a label whose words are known, in words. */
export type WordScore = {
  /** The label's words. */
  known: number;
  found: number;
  missed: number;
  /** Words read that the label doesn't have. */
  misread: number;
};

const counted = (words: readonly string[]) => {
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
};

const wordsOf = (label: Pick<FixtureLabel, "lines">) => label.lines.flatMap((line) => scanTokens(line.text));

/** How much of the label the lines hold. A word read more often than it's printed is no misreading. */
export function scoreWords(
  label: Pick<FixtureLabel, "lines">,
  lines: readonly { text: string }[],
): WordScore {
  const known = wordsOf(label);
  const read = lines.flatMap((line) => scanTokens(line.text));
  const [knownCounts, readCounts] = [counted(known), counted(read)];
  let found = 0;
  for (const [word, count] of knownCounts) found += Math.min(count, readCounts.get(word) ?? 0);
  return {
    known: known.length,
    found,
    missed: known.length - found,
    misread: read.filter((word) => !knownCounts.has(word)).length,
  };
}

/** The label the lines are of: the one with most of its words there, or null when none has two in five. */
export function labelInView<Label extends Pick<FixtureLabel, "lines">>(
  labels: readonly Label[],
  lines: readonly { text: string }[],
): Label | null {
  let best: { label: Label; part: number } | null = null;
  for (const label of labels) {
    const { found, known } = scoreWords(label, lines);
    const part = found / known;
    if (part >= 0.4 && part > (best?.part ?? 0)) best = { label, part };
  }
  return best?.label ?? null;
}

export type Verdict = "right" | "wrong" | "empty";

/** A field against the label's own. A field the label doesn't have is right when empty. */
export function scoreField(right: string | undefined, value: string | undefined): Verdict {
  if (!value) return right === undefined ? "right" : "empty";
  const said = (text: string) => scanTokens(text).join(" ");
  return right !== undefined && said(right) === said(value) ? "right" : "wrong";
}
