import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { APPLE_APP_ID, PLAY_LISTED, storeUrl } from "./storeLinks";

// The help site (apps/docs) builds alone, so it reads a copy of where the
// stores have the app. This writes the copy and fails while it's stale.
const COPY = fileURLToPath(new URL("../../../../docs/src/data/stores.json", import.meta.url));
const REFRESH =
  "apps/docs/src/data/stores.json is out of date with storeLinks.ts. Refresh it, then read the help site's " +
  "three pages whose words change with it (start/home-screen, step 5 of start/setup, the end of start/invited): " +
  "pnpm exec vitest run -u --project web:unit apps/web/app/lib/app-shell/helpStores.test.ts";

it("the help site offers the stores that list the app, and no other", async () => {
  const listed = { appleId: APPLE_APP_ID, play: PLAY_LISTED };
  const stores = { ios: storeUrl("ios", listed), android: storeUrl("android", listed) };
  await expect(`${JSON.stringify(stores, null, 2)}\n`, REFRESH).toMatchFileSnapshot(COPY);
});
