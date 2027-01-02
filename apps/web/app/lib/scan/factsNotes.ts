import type { FactsCount, PanelKind } from "@caretook/data/domain";

import { noteFacts } from "~/lib/native/textCapture";

/** A scan is read many times a second: what changed is told no more often, but for a new step. */
const EVERY_MS = 2000;

const KINDS = { drug: 1, supplement: 2, nutrition: 3 } as const satisfies Record<PanelKind, number>;

/** What a view says of a panel to photograph: each sign that all of it is there, and for how long it stood still, in ms. */
export type PanelWhole = { head: boolean; end: boolean; inside: boolean; still: number };

/**
 * What a scan made of a facts panel: its step (0: none asked for), and what it knew by then. `shots`: how often the
 * scan asked for its photo by itself.
 */
export type FactsMade = {
  step: number;
  known: boolean;
  facts?: FactsCount;
  whole?: PanelWhole;
  shots?: number;
};

/**
 * Tells the test build's log what a photo of the panel gave, kept or not, beside what the camera had read: whether a
 * row was lost by the one or by the other.
 */
export const notePhoto = (
  { kind, count, unread, printed = 0 }: { kind: PanelKind; count: number; unread: number; printed?: number },
  tell: (counts: Record<string, number>) => unknown = noteFacts,
) => void tell({ photo: 1, kind: KINDS[kind], printed, named: count, told: count - unread });

/** Tells the test build's log what a scan makes of a facts panel as that changes, in counts alone (`noteFacts`). */
export function factsNotes(tell: (counts: Record<string, number>) => unknown = noteFacts) {
  let last: { said: string; step: number; at: number } | null = null;
  return ({ step, known, facts, whole, shots }: FactsMade, at: number) => {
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
      // Why no photo is taken by itself: 0 for each sign the view lacks.
      ...(whole && { head: Number(whole.head), end: Number(whole.end), inside: Number(whole.inside) }),
      ...(shots !== undefined && { shots }),
    };
    const said = JSON.stringify(counts);
    if (said === last?.said || (last?.step === step && at - last.at < EVERY_MS)) return;
    last = { said, step, at };
    void tell({ ...counts, ms: Math.round(ms), ...(whole && { still: whole.still }) });
  };
}
