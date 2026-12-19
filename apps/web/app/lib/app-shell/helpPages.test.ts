import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { HELP_PAGES } from "./helpSite";

// The help site (apps/docs) builds alone, so nothing else ties an address the
// app or an email links to with the page it opens.
const DOCS = fileURLToPath(new URL("../../../../docs/src/content/docs", import.meta.url));

it.each(Object.entries(HELP_PAGES))("the help page for %s exists at %s", (_, address) => {
  // "/jot/start/" is jot/start.mdx; "/" is index.mdx.
  const file = address === "/" ? "/index.mdx" : address.replace(/\/$/, ".mdx");
  expect(existsSync(DOCS + file), `apps/docs/src/content/docs${file}`).toBe(true);
});
