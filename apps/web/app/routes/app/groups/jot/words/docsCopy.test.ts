import { fileURLToPath } from "node:url";
import { QUICK_ENTRY_CHEAT_SHEET, QUICK_ENTRY_WORDS } from "@caretook/data/schema";
import { expect, it } from "vitest";
import { wordClusters } from "./wordClusters";

// The help site (apps/docs) builds alone, so its Jot pages read a copy of the
// guide, headings included. This writes the copy and fails while it's stale.
const COPY = fileURLToPath(new URL("../../../../../../../docs/src/data/jot.json", import.meta.url));
const REFRESH =
  "apps/docs/src/data/jot.json is out of date with Jot's guide. Refresh it: " +
  "pnpm exec vitest run -u --project web:unit apps/web/app/routes/app/groups/jot/words/docsCopy.test.ts";

it("the help site's copy of Jot's examples and words is the app's", async () => {
  const guide = { examples: QUICK_ENTRY_CHEAT_SHEET, words: wordClusters(QUICK_ENTRY_WORDS) };
  await expect(`${JSON.stringify(guide, null, 2)}\n`, REFRESH).toMatchFileSnapshot(COPY);
});
