// Tracked paths that differ only in case (path-case.mjs): the pure finder, and the
// repo itself, so a merge that brings `Foo.tsx` beside `foo.tsx` fails here before a
// case-insensitive checkout keeps only one of them.
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { caseClashes, describeClash } from "./path-case.mjs";

describe("caseClashes", () => {
  it("finds two files that differ only in case, naming both", () => {
    const clashes = caseClashes([
      "apps/web/app/ui/peopleStack.browser.test.tsx",
      "apps/web/app/ui/PeopleStack.browser.test.tsx",
      "apps/web/app/ui/Other.tsx",
    ]);
    expect(clashes).toEqual([
      {
        kind: "file",
        names: [
          "apps/web/app/ui/PeopleStack.browser.test.tsx",
          "apps/web/app/ui/peopleStack.browser.test.tsx",
        ],
        paths: [
          "apps/web/app/ui/PeopleStack.browser.test.tsx",
          "apps/web/app/ui/peopleStack.browser.test.tsx",
        ],
      },
    ]);
  });

  it("finds two folders that differ only in case, once, with a file under each", () => {
    const clashes = caseClashes(["src/Foo/a.ts", "src/foo/b.ts", "src/foo/a.ts", "src/Foo/deep/c.ts"]);
    expect(clashes).toEqual([
      { kind: "folder", names: ["src/Foo/", "src/foo/"], paths: ["src/Foo/a.ts", "src/foo/b.ts"] },
    ]);
    expect(describeClash(/** @type {any} */ (clashes[0]))).toContain("src/Foo/ (src/Foo/a.ts)");
    // A file and a folder share one place on disk too.
    expect(caseClashes(["x/notes", "x/Notes/y.ts"])).toEqual([
      { kind: "folder", names: ["x/Notes/", "x/notes"], paths: ["x/Notes/y.ts", "x/notes"] },
    ]);
  });

  it("passes a list whose names differ by more than case", () => {
    expect(caseClashes(["a/b.ts", "a/b.tsx", "a/bc/b.ts", "ab/b.ts", "README.md", "docs/readme.md"])).toEqual(
      [],
    );
  });
});

describe("the repo", () => {
  it("tracks no two paths that differ only in case", () => {
    const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
    const tracked = execFileSync("git", ["-C", root, "ls-files", "-z"], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    })
      .split("\0")
      .filter(Boolean);
    expect(tracked.length).toBeGreaterThan(0);
    expect(caseClashes(tracked).map(describeClash)).toEqual([]);
  });
});
