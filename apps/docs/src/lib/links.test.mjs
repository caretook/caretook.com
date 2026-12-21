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
    ["a reference to no page", "[x][y]\n\n[y]: /c/", "/c/"],
    ["a reference defined in a bulleted list", "- [x][y]\n  - [y]: /c/", "/c/"],
    ["a reference defined in a numbered list", "[x][y]\n\n1. [y]: /c/", "/c/"],
    ["an address that can't be read", "[x](http://[bad)", "http://[bad"],
    ["a relative link to no page", "[x](../c/)", "../c/"],
    ["an href in braces to no page", '<a href={"/c/"}>x</a>', "/c/"],
    ["an href in braces and single quotes to no page", "<a href={'/c/'}>x</a>", "/c/"],
    ["an href in a plain template string to no page", "<a href={`/c/`}>x</a>", "/c/"],
    ["a full address to no page", "[x](https://help.caretook.com/c/)", "/c/"],
    ["a full address on its own to no page", "See https://help.caretook.com/c/.", "/c/"],
    ["a device version on a page without them", "[x](/b/#android)", "/b/#android"],
    ["a mention still marked to come", "x{/* to come: /b/ */}", "turn it into a link"],
    ["a capital in the marker", "x{/* To come: /b/ */}", "turn it into a link"],
    ["a marker around a link to a page that exists", "{/* to come: - [x](/b/) */}", "turn it into a link"],
    ["a marker with punctuation after its address", "x{/* to come: `/b/#twice`. */}", "turn it into a link"],
    ["a marker with no address", "x{/* to come: the and/or page */}", "names no page"],
    ["a marker without its closing slash", "x{/* to come: /c */}", "/c isn't written"],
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

  it("accepts a correct link in each form", () => {
    const source = [
      "[x][y] [x](../b/#twice) [x](https://help.caretook.com/b/) https://help.caretook.com/b/#twice.",
      "[y]: /b/#twice-1",
      `<a href={"/b/"}>x</a> <a href={'/b/'}>x</a> <a href={\`/b/\`}>x</a> <a href='/b/'>x</a>`,
    ].join("\n\n");
    expect(faultsIn(source)).toEqual([]);
  });

  it("ignores other sites, mail, images and an href that isn't a plain string", () => {
    const source = [
      "[x](https://caretook.com/c/) [x](mailto:a@example.com) ![x](./c.png) [![x](/c.png)](/b/)",
      "<a href={there}>x</a> <a href={`/c/${there}/`}>x</a>",
      `<a href={"/c/" + there}>x</a>`,
      `<a href={"https://help.caretook.com/c/" + there}>x</a> <a href={\`https://help.caretook.com/c/\${there}/\`}>x</a>`,
    ].join("\n\n");
    expect(faultsIn(source)).toEqual([]);
  });

  it("takes a page with device versions to have their anchors", () => {
    const source = "[x](#android) [y](#iphone)\n\n<DeviceTabs>\n</DeviceTabs>";
    expect(faultsIn(source)).toEqual([]);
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

describe("a draft, held off the site", () => {
  const DRAFT = "---\ntitle: Held\ndraft: true\n---\n\n## Part\n";
  /** @param {string} published the page at /a/ @param {string} held the draft at /d/ */
  const faultsWith = (published, held = DRAFT) =>
    helpFaults(
      new Map([
        ["/a/", published],
        ["/b/", "## Twice\n"],
        ["/d/", held],
      ]),
      new Map(),
    );

  it("is no published page's link", () => {
    const faults = faultsWith("[x](/d/#part)");
    expect(faults).toHaveLength(1);
    expect(faults[0]).toMatch(/^\/a\/ links to \/d\/#part: that page is a draft.*to come: \/d\//);
  });

  it("is named by a marker until it publishes", () => {
    expect(faultsWith("x{/* to come: /d/ */}")).toEqual([]);
    const published = faultsWith("x{/* to come: /d/ */}", DRAFT.replace("draft: true\n", ""));
    expect(published).toEqual([expect.stringContaining("turn it into a link")]);
  });

  it("links to drafts and published pages that exist, and to no other", () => {
    const held = `${DRAFT.replace("## Part", "[x](/d/#part) [y](/b/#twice)")}\n## Part\n\n[z](/c/)`;
    expect(faultsWith("", held)).toEqual([expect.stringMatching(/^\/d\/ links to \/c\/: no page/)]);
  });

  it("keeps the anchors it was promised", () => {
    const faults = helpFaults(new Map([["/d/", DRAFT]]), new Map([["/d/", ["gone"]]]));
    expect(faults).toEqual([expect.stringContaining("/d/ is missing the promised anchor #gone")]);
  });
});

describe("the help pages", () => {
  it("have no link faults", () => {
    expect(helpFaults(realPages(), PROMISED)).toEqual([]);
  });
});
