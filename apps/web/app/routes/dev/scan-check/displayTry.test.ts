import { describe, expect, it } from "vitest";
import { type Arm, type ArmRead, emptyResult, ownOutcome, withFailure, withSnap } from "./displayTry";

describe("the display try's counting", () => {
  it("counts an arm that read nothing or failed by itself, and the rest by the person's tap", () => {
    expect(ownOutcome({ rows: [] })).toBe("nothing");
    expect(ownOutcome({ rows: [" "] })).toBe("nothing");
    expect(ownOutcome({ failed: "read" })).toBe("failed");
    expect(ownOutcome({ rows: ["12"] })).toBeNull();
    const reads: Record<Arm, ArmRead> = {
      still: { rows: ["12"] },
      raw: { rows: [] },
      thickDark: { failed: "read" },
      thickLight: { rows: ["7"] },
    };
    const judged = { still: "allRight", thickLight: "wrongNumber" } as const;
    let result = withSnap(emptyResult("abc"), "cuff", true, reads, judged);
    result = withSnap(result, "cuff", true, reads, judged);
    result = withSnap(result, "cuff", false, reads, judged);
    expect(result.snaps).toEqual({ "cuff real": 2, "cuff picture": 1 });
    expect(result.tallies["cuff real"]?.still?.allRight).toBe(2);
    expect(result.tallies["cuff real"]?.raw?.nothing).toBe(2);
    expect(result.tallies["cuff real"]?.thickDark?.failed).toBe(2);
    expect(result.tallies["cuff picture"]?.thickLight?.wrongNumber).toBe(1);
    expect(() => withSnap(result, "cuff", true, reads, { still: "allRight" })).toThrow();
    expect(withFailure(withFailure(result, "photo"), "photo").failed).toEqual({ photo: 2 });
    // Nothing of what was read is in what is kept.
    expect(JSON.stringify(result)).not.toMatch(/"12"|"7"/);
  });
});
