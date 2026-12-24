import { describe, expect, it } from "vitest";
import {
  type Arm,
  type ArmRead,
  emptyResult,
  ownOutcome,
  rowsInBox,
  withFailure,
  withSnap,
} from "./displayTry";

const box = { x: 10, y: 10, width: 100, height: 50 };
const line = (text: string, x: number, y: number) => ({ text, box: { x, y, width: 20, height: 10 } });

describe("the display try's counting", () => {
  it("takes the live rows whose middle is in the frame, top to bottom", () => {
    const lines = [line("under", 40, 40), line("out", 200, 20), line("over", 40, 15), { text: "no place" }];
    expect(rowsInBox(lines, box)).toEqual(["over", "under"]);
  });

  it("counts an arm that read nothing or failed by itself, and the rest by the person's tap", () => {
    expect(ownOutcome({ rows: [] })).toBe("nothing");
    expect(ownOutcome({ rows: [" "] })).toBe("nothing");
    expect(ownOutcome({ failed: "read" })).toBe("failed");
    expect(ownOutcome({ rows: ["12"] })).toBeNull();
    const reads: Record<Arm, ArmRead> = {
      live: { rows: [] },
      still: { rows: ["12"] },
      raw: { rows: ["12"] },
      thickDark: { failed: "read" },
      thickLight: { rows: ["7"] },
    };
    const judged = { still: "allRight", raw: "someMissing", thickLight: "wrongNumber" } as const;
    let result = withSnap(emptyResult("abc"), "cuff", true, reads, judged);
    result = withSnap(result, "cuff", true, reads, judged);
    result = withSnap(result, "cuff", false, reads, judged);
    expect(result.snaps).toEqual({ "cuff real": 2, "cuff picture": 1 });
    expect(result.tallies["cuff real"]?.still?.allRight).toBe(2);
    expect(result.tallies["cuff real"]?.live?.nothing).toBe(2);
    expect(result.tallies["cuff real"]?.thickDark?.failed).toBe(2);
    expect(result.tallies["cuff picture"]?.thickLight?.wrongNumber).toBe(1);
    expect(() => withSnap(result, "cuff", true, reads, { still: "allRight" })).toThrow();
    expect(withFailure(withFailure(result, "photo"), "photo").failed).toEqual({ photo: 2 });
    // Nothing of what was read is in what is kept.
    expect(JSON.stringify(result)).not.toMatch(/"12"|"7"/);
  });
});
