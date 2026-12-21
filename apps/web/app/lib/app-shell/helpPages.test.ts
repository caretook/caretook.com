import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { HELP_PAGES } from "./helpSite";

// The help site (apps/docs) builds alone, so nothing else ties an address the
// app or an email links to with the page it opens.
const DOCS = fileURLToPath(new URL("../../../../docs/src/content/docs", import.meta.url));

/** A draft (`draft: true` in its frontmatter) is held off the site: a link to it opens "not found". */
const isDraft = (source: string) =>
  /^draft:[ \t]*true[ \t]*$/m.test(/^---\n([\s\S]*?)\n---\n/.exec(source)?.[1] ?? "");

it.each(Object.entries(HELP_PAGES))("the help page for %s is published at %s", (_, address) => {
  // "/jot/start/" is jot/start.mdx; "/" is index.mdx.
  const file = address === "/" ? "/index.mdx" : address.replace(/\/$/, ".mdx");
  const where = `apps/docs/src/content/docs${file}`;
  expect(existsSync(DOCS + file), where).toBe(true);
  expect(isDraft(readFileSync(DOCS + file, "utf8")), `${where} is a draft`).toBe(false);
});
