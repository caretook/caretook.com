import { describe, expect, it } from "vitest";
import { factsNotes } from "./factsNotes";

describe("a scan's notes on a facts panel", () => {
  it("tells only numbers, when they change, and a new step at once", () => {
    const told: Record<string, number>[] = [];
    const note = factsNotes((counts) => told.push(counts));
    const facts = {
      kind: "supplement" as const,
      looks: 2,
      ms: 1200.4,
      printed: 19,
      named: 3,
      told: 1,
      front: false,
    };
    const seen = { step: 0, known: false, facts };
    note(seen, 0);
    note({ ...seen, facts: { ...facts, ms: 9000 } }, 5000);
    note({ ...seen, facts: { ...facts, looks: 3 } }, 1000);
    expect(told).toHaveLength(1);
    note({ ...seen, step: 1, facts: { ...facts, looks: 3 } }, 1200);
    expect(told.at(-1)).toMatchObject({ step: 1, kind: 2, looks: 3, printed: 19, named: 3, told: 1 });
    expect(told).toHaveLength(2);
    expect(told.flatMap(Object.values).every(Number.isInteger)).toBe(true);
  });
});
