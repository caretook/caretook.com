import { existsSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { awakeWorker, POWERSYNC_WORKER } from "./awakeWorker.mjs";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const SAFARI = `${IPHONE} Version/18.0 Mobile/15E148 Safari/604.1`;
const CHROME_ON_IPHONE = `${IPHONE} CriOS/131.0.0.0 Mobile/15E148 Safari/604.1`;
const CHROME = "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** How many timers the changed worker starts in a scope. */
const timersIn = (userAgent, more = {}) => {
  let timers = 0;
  const { code } = awakeWorker().transform.handler("self.exposed = true;");
  const self = { navigator: { userAgent }, setInterval: () => timers++, ...more };
  new Function("self", code)(self);
  expect(self.exposed).toBe(true);
  return timers;
};

describe("awakeWorker", () => {
  it("keeps a WebKit worker awake, and no other engine's nor a shared one", () => {
    expect(timersIn(SAFARI)).toBe(1);
    expect(timersIn(CHROME_ON_IPHONE)).toBe(1);
    expect(timersIn(CHROME)).toBe(0);
    expect(timersIn(SAFARI, { onconnect: null })).toBe(0);
  });

  it("finds PowerSync's worker where the installed version keeps it", () => {
    const web = realpathSync(fileURLToPath(new URL("../../apps/web/node_modules/@powersync/web", import.meta.url)));
    const worker = join(web, "lib/worker/worker.js");
    expect(existsSync(worker)).toBe(true);
    expect(worker).toMatch(POWERSYNC_WORKER);
  });
});
