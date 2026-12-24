import { beforeEach, describe, expect, it, vi } from "vitest";
import { type Arm, type ArmRead, emptyResult, kept, ownOutcome, withFailure, withSnap } from "./displayTry";
import { RESULT_FILE, RESULT_FOLDER } from "./displayTryNames";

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

describe("the counts kept on the phone", () => {
  const files = new Map<string, string>();
  const renamed: string[] = [];
  beforeEach(() => {
    files.clear();
    renamed.length = 0;
    vi.doMock("@capacitor/filesystem", () => ({
      Directory: { Cache: "CACHE" },
      Encoding: { UTF8: "utf8" },
      Filesystem: {
        readdir: ({ path }: { path: string }) =>
          Promise.resolve({
            files: [...files.keys()]
              .filter((name) => (path ? name.startsWith(`${path}/`) : true))
              .map((name) => ({ name: path ? name.slice(path.length + 1) : name.split("/")[0] })),
          }),
        readFile: ({ path }: { path: string }) => Promise.resolve({ data: files.get(path) }),
        rename: ({ from, to }: { from: string; to: string }) => {
          files.set(to, files.get(from) ?? "");
          files.delete(from);
          renamed.push(from);
          return Promise.resolve();
        },
      },
    }));
  });
  const path = `${RESULT_FOLDER}/${RESULT_FILE}`;

  it("start fresh only when no file is there; one that can't be read is set aside and said, never written over", async () => {
    expect(await kept("abc")).toEqual({ result: emptyResult("abc"), setAside: false });
    const counted = { ...emptyResult("abc"), snaps: { "cuff real": 2 } };
    files.set(path, JSON.stringify(counted));
    expect(await kept("abc")).toEqual({ result: counted, setAside: false });
    // Another build's counts are left as they are.
    expect(await kept("def")).toEqual({ result: emptyResult("def"), setAside: false });
    expect(renamed).toEqual([]);
    files.set(path, JSON.stringify(counted).slice(0, -3));
    expect(await kept("abc")).toEqual({ result: emptyResult("abc"), setAside: true });
    expect(renamed).toEqual([path]);
    expect([...files.keys()].some((name) => name.startsWith(`${RESULT_FOLDER}/unreadable-`))).toBe(true);
  });
});
