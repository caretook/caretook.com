import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { helpFaults } from "./links.mjs";

const DOCS = fileURLToPath(new URL("../content/docs/", import.meta.url));

const PROMISED = new Map([
  [
    "/start/words/",
    [
      "care-group",
      "member",
      "role",
      "provider",
      "timeline",
      "entry",
      "note",
      "event",
      "visit",
      "planner",
      "todo",
      "needs-someone-ill-take-it",
      "tag",
      "care-period",
      "medication",
      "med-time",
      "condition",
      "code-status",
      "today",
      "not-saved",
      "easy-mode",
    ],
  ],
]);

function realPages() {
  const files = readdirSync(DOCS, { recursive: true, encoding: "utf8" }).filter((file) =>
    file.endsWith(".mdx"),
  );
  return new Map(
    files.map((file) => {
      const address = `/${file.replace(/\.mdx$/, "")}/`.replace(/\/index\/$/, "/");
      return [address, readFileSync(DOCS + file, "utf8")];
    }),
  );
}

/** @param {string} source the page at /a/, beside one at /b/ */
const faultsIn = (source, promised = new Map()) =>
  helpFaults(
    new Map([
      ["/a/", source],
      ["/b/", "## Needs someone? I'll take it, now\n\n## Twice\n\n## Twice\n"],
    ]),
    promised,
  );

describe("helpFaults", () => {
  it.each([
    ["a link to no page", "[x](/c/)", "/c/"],
    ["an href to no page", '<a href="/c/">x</a>', "/c/"],
    ["a link without its closing slash", "[x](/b)", "/b"],
    ["an anchor no heading makes", "[x](/b/#gone)", "/b/#gone"],
    ["a wrong anchor on its own page", "## Here\n\n[x](#there)", "#there"],
    ["a mention still marked to come", "x{/* to come: /b/ */}", "turn it into a link"],
  ])("finds %s", (_, source, named) => {
    const faults = faultsIn(source);
    expect(faults).toHaveLength(1);
    expect(faults[0]).toMatch(/^\/a\/ /);
    expect(faults[0]).toContain(named);
  });

  it("finds a promised anchor missing from a page that exists, and waits for one that doesn't", () => {
    const promised = new Map([
      ["/b/", ["twice", "role"]],
      ["/c/", ["role"]],
    ]);
    expect(faultsIn("", promised)).toEqual([expect.stringContaining("/b/ is missing")]);
  });

  it("accepts correct anchors, and ignores links in comments and code fences", () => {
    const source = [
      "[x](/b/#needs-someone-ill-take-it-now) [y](/b/#twice-1) [z](#here) {/* to come: /c/ */}",
      "{/* [x](/c/) */}",
      "```md\n[x](/c/)\n```",
      "## Here",
    ].join("\n\n");
    expect(faultsIn(source)).toEqual([]);
  });
});

describe("the help pages", () => {
  it("have no link faults", () => {
    expect(helpFaults(realPages(), PROMISED)).toEqual([]);
  });
});
