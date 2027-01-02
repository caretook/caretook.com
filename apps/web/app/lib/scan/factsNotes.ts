import type { FactsCount, PanelKind } from "@caretook/data/domain";

import { noteFacts } from "~/lib/native/textCapture";

/** A scan is read many times a second: what changed is told no more often, but for a new step. */
const EVERY_MS = 2000;

const KINDS = { drug: 1, supplement: 2, nutrition: 3 } as const satisfies Record<PanelKind, number>;

/** What a scan made of a facts panel: its step (0: none asked for), and what it knew by then. */
export type FactsMade = { step: number; known: boolean; facts?: FactsCount };

/** Tells the test build's log what a scan makes of a facts panel as that changes, in counts alone (`noteFacts`). */
export function factsNotes(tell: (counts: Record<string, number>) => unknown = noteFacts) {
  let last: { said: string; step: number; at: number } | null = null;
  return ({ step, known, facts }: FactsMade, at: number) => {
    const { kind, looks = 0, ms = 0, printed = 0, named = 0, told = 0, front = false } = facts ?? {};
    const counts = {
      step,
      known: Number(known),
      front: Number(front),
      // 0: no panel was seen.
      kind: kind ? KINDS[kind] : 0,
      looks,
      printed,
      named,
      told,
    };
    const said = JSON.stringify(counts);
    if (said === last?.said || (last?.step === step && at - last.at < EVERY_MS)) return;
    last = { said, step, at };
    void tell({ ...counts, ms: Math.round(ms) });
  };
}
