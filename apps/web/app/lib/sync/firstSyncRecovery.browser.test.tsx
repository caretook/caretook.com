import { DrizzleAppSchema } from "@powersync/drizzle-driver";
import { PowerSyncDatabase } from "@powersync/web";
import { afterEach, expect, test, vi } from "vitest";
import { followReconnects } from "./firstSyncRecovery";
import { powerSyncSchema } from "./schema";

// Why a first sync's recovery can't go by PowerSync's "connected" alone
// (B-3187), on real PowerSync syncing in the page, as on a phone: a reconnect
// waits for the old connection's token, and says "not connected" meanwhile.
// Were PowerSync to stop waiting, the first test fails, and `hung` can go.

let db: PowerSyncDatabase;
let answer: () => void;

const openWith = async (fetchCredentials: (givenUp?: AbortSignal) => Promise<null>) => {
  for (const method of ["info", "log", "warn", "error"] as const)
    vi.spyOn(console, method).mockImplementation(() => undefined);
  db = new PowerSyncDatabase({
    schema: new DrizzleAppSchema(powerSyncSchema),
    // In the page: a shared worker's reconnect doesn't wait.
    database: { dbFilename: `first-sync-${crypto.randomUUID()}.sqlite`, enableMultiTabs: false },
  });
  await db.init();
  const uploadData = () => Promise.resolve();
  return () => db.connect({ fetchCredentials, uploadData }, { retryDelayMs: 50 });
};

afterEach(async () => {
  answer();
  await db.disconnect();
  await db.close();
  vi.restoreAllMocks();
});

test("a reconnect waits behind a token that never comes, not connected, for as long as it takes", async () => {
  const order: string[] = [];
  const never = new Promise<null>((resolve) => (answer = () => resolve(null)));
  const connect = await openWith(() => (order.push("asked"), never));
  void connect();
  await expect.poll(() => order).toEqual(["asked"]);
  let now = 0;
  const reconnects = followReconnects(() => now);
  reconnects.follow(connect());
  // The old connection is told to stop.
  await expect.poll(() => db.currentStatus.connecting).toBe(false);
  await db.get("SELECT 1");
  now = 60_000;
  expect(db.currentStatus.connected).toBe(false);
  expect(reconnects.hung()).toBe(true);
  order.push("answered");
  answer();
  await expect.poll(() => order.slice(0, 3)).toEqual(["asked", "answered", "asked"]);
});

test("a token given up when PowerSync says so lets the reconnect through", async () => {
  let asked = 0;
  answer = () => undefined;
  const connect = await openWith((givenUp) => {
    if (++asked > 1) return Promise.resolve(null);
    return new Promise<null>((_, reject) =>
      givenUp?.addEventListener("abort", () => reject(new Error("Given up"))),
    );
  });
  void connect();
  await expect.poll(() => asked).toBe(1);
  void connect();
  await expect.poll(() => asked).toBeGreaterThan(1);
});
