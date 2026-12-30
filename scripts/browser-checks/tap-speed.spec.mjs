// How fast the common taps answer, in Safari's engine and Chromium, on a check
// build with the seeded group: each tap of tap-list.mjs pressed with a short
// hold, ROUNDS times, and timed in the page (tap-probe.js). It prints a table, and
// fails on a tap over its limit (tap-limits.json) in two timings. tap-speed-app.mjs
// does the same for the iPhone app.
//
// It isn't in the suite or CI: a shared runner can't time 100 ms.
import os from "node:os";
import { chromium, webkit } from "@playwright/test";
import { BASE, DEV_FAMILY, expect, psql, randomIp, signIn, test } from "./fixtures.mjs";
import { MAX_PRESSES, TAP_NOTE, TAPS, tapSource } from "./tap-list.mjs";
import { overLimits, stalls, summary, table } from "./tap-table.mjs";

const ROUNDS = Number(process.env.TAP_ROUNDS ?? 7);
/** How long a finger stays down, ms: about a quick tap's. */
const HOLD = 80;
const GROUP = `/app/groups/${DEV_FAMILY}`;
/** `TAP_ONLY=Jot`: only the taps whose name has it. */
const only = (tap) => new RegExp(process.env.TAP_ONLY ?? "").test(tap.name);
/** `TAP_ENGINE=webkit` (or `chromium`): that engine alone, half the time. */
const ENGINES = [webkit, chromium].filter(
  (type) => !process.env.TAP_ENGINE || type.name() === process.env.TAP_ENGINE,
);
if (!ENGINES.length) throw new Error(`TAP_ENGINE is webkit or chromium, not ${process.env.TAP_ENGINE}`);

const PHONE = { viewport: { width: 420, height: 900 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const WIDE = { viewport: { width: 1280, height: 900 } };

/** Deletes what these taps wrote (an Undo already did for most). */
const tidy = () =>
  psql(
    `UPDATE timeline_entry SET deleted_at = now() WHERE group_id = '${DEV_FAMILY}' AND deleted_at IS NULL AND (body ILIKE '%${TAP_NOTE}%' OR title ILIKE '%${TAP_NOTE}%')`,
  );
test.afterAll(tidy);

async function start(type) {
  try {
    return await type.launch();
  } catch (error) {
    if (!/Executable doesn't exist/.test(error.message)) throw error;
    throw new Error(`${type.name()} isn't installed: pnpm exec playwright install ${type.name()}`, {
      cause: error,
    });
  }
}

async function press(page, name) {
  // The target moved between finding it and the press (a row came in above it): nothing was timed. A
  // press that lands and then does nothing isn't tried again: that's a tap a person loses.
  for (let tried = 1; tried <= MAX_PRESSES; tried++) {
    const timing = await pressOnce(page, name);
    if (!timing.missed) return timing;
    console.log(`${name}: the press missed it (${tried} of ${MAX_PRESSES})`);
  }
  throw new Error(`${name}: ${MAX_PRESSES} presses missed it`);
}

async function pressOnce(page, name) {
  const { x, y } = await page.evaluate(([n, g]) => window.__tap.start(n, g), [name, GROUP]);
  // The mouse comes to rest first, so its hover isn't taken for the press.
  await page.mouse.move(x, y);
  await page.waitForTimeout(170);
  await page.evaluate(() => window.__tap.arm());
  await page.mouse.down();
  await page.waitForTimeout(HOLD);
  await page.mouse.up();
  return page.evaluate(() => window.__tap.result());
}

for (const type of ENGINES) {
  test(`taps in ${type.name()}`, async ({}, testInfo) => {
    test.setTimeout(24 * 60_000);
    const browser = await start(type);
    try {
      const rows = [];
      const timings = []; // every one, those timed again too
      for (const wide of [false, true]) {
        const taps = TAPS.filter((tap) => !!tap.wide === wide && only(tap));
        if (!taps.length) continue;
        const context = await browser.newContext({
          ...(wide ? WIDE : PHONE),
          baseURL: BASE,
          timezoneId: process.env.CARETOOK_TEST_ZONE || "America/Los_Angeles",
          locale: "en-US",
          extraHTTPHeaders: { "x-forwarded-for": randomIp() },
        });
        await context.addInitScript({ content: tapSource() });
        const page = await context.newPage();
        await signIn(page, "member@example.com");
        await expect(page.locator("main ol > li").nth(5)).toBeVisible({ timeout: 45_000 });
        await page.evaluate(() => window.__tap.page.quiet(1500));
        // One round of all, then the next, so a busy minute falls on every tap alike. The first
        // round (cold code and caches) isn't counted.
        const time = async (timed) => {
          const runs = new Map(timed.map((tap) => [tap.name, []]));
          for (let round = 0; round <= ROUNDS; round++) {
            for (const tap of timed) {
              const run = await press(page, tap.name).catch(async (error) => {
                // The browser is this test's own, so its config takes no picture of a failure.
                await page.screenshot({ path: testInfo.outputPath("failed.png") }).catch(() => {});
                throw error;
              });
              if (round > 0) runs.get(tap.name).push(run);
            }
            console.log(`${type.name()}${wide ? " wide" : ""}: round ${round} of ${ROUNDS}`);
          }
          return timed.map((tap) => summary(tap.name, runs.get(tap.name)));
        };
        const first = await time(taps);
        // One over its limit is timed again: a busy moment passes, a slow tap doesn't.
        const slow = taps.filter((_, i) => overLimits(first[i]).length);
        if (slow.length) console.log(`again: ${slow.map((tap) => tap.name).join(", ")}`);
        const second = slow.length ? await time(slow) : [];
        timings.push(...first, ...second);
        rows.push(...first.map((row) => second.find((again) => again.name === row.name) ?? row));
        await context.close();
      }
      console.log(`\n${table(type.name(), rows, os.loadavg()[0])}\n`);
      for (const line of stalls(timings)) console.log(`STALL ${line}`);
      expect(rows.flatMap(overLimits)).toEqual([]);
    } finally {
      await browser.close();
    }
  });
}
