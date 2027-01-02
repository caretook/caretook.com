// A timeline layout change made offline isn't lost:
// it's kept pending on the device and reaches the server on the next online
// load. Online it saves at once, and sign-out clears pending changes. The
// layout also follows the account: a change made in another browser shows on
// this one's next load, over its own cached copy.
//
// Units save the same way: °F → °C chosen offline in
// Settings is pending, and the next online load sends it.
//
// What one device decides is settings.browser.test.tsx's: the Settings <->
// timeline toggle, and offline the pending change applying at once (still
// cards when the timeline opens again; "Saved on this device" and the vitals
// sheet in °C).
//
// The device's proxy cuts the whole browser's network (the rpc call is what
// matters). A real reload offline has its own steps: the service worker (B-144)
// serves the shell, and the timeline and a provider's page open from local data.
//
// The sheets open offline too, once a full load has their route modules (a
// row's edit sheet).
//
// A start offline with an empty HTTP cache (B-777; phones evict it, so the
// installed app's cold start in airplane mode has only the worker's cache)
// still opens the app: the shell, the route chunks, and the files PowerSync's
// database worker loads (its own chunks and SQLite's WASM) all come from the
// worker's cache, Jot's box too. Without them the database couldn't open and the page stayed
// empty. There, / and /sign-in (never cached) get the worker's offline page,
// with its link to /app (B-788).
import { assetsSettled, DEV_FAMILY, expect, psql, signIn, signOut, test, waitFor } from "./fixtures.mjs";

/**
 * The limit of every wait on a page, its rows or the server, and no measure of speed: it ends a hang. A Mac at
 * a load of 297 took more than 20 s to draw the first rows.
 */
const HANG_MS = 60_000;
/** A line for a long wait done: the runner ends a check that prints nothing for 90 s. */
const progress = (what) => console.log(`  ${what}  [${Math.round(performance.now() / 1000)} s]`);

const EMAIL = "member@example.com";

const serverView = () =>
  psql(`SELECT coalesce(preferences->>'timelineView', 'rows') FROM "user" WHERE email = '${EMAIL}'`);
const serverTemp = () =>
  psql(`SELECT coalesce(preferences->'units'->>'temperature', 'f') FROM "user" WHERE email = '${EMAIL}'`);
const setServerView = (view) =>
  psql(
    `UPDATE "user" SET preferences = coalesce(preferences, '{}'::jsonb) || '{"timelineView":"${view}"}'::jsonb WHERE email = '${EMAIL}'`,
  );
const resetPrefs = () =>
  psql(`UPDATE "user" SET preferences = preferences - 'timelineView' - 'units' WHERE email = '${EMAIL}'`);

const pendingCount = (page) =>
  page.evaluate(
    () => Object.keys(localStorage).filter((k) => k.startsWith("caretook:settings-pending:")).length,
  );
const pendingOf = (page, field) =>
  page.evaluate((f) => {
    const k = Object.keys(localStorage).filter((x) => x.startsWith("caretook:settings-pending:"))[0];
    if (!k) return null;
    const v = JSON.parse(localStorage.getItem(k));
    return f === "temperature" ? (v.units?.temperature ?? null) : (v.timelineView ?? null);
  }, field);
const isCards = (page) => page.evaluate(() => document.querySelector("main ol")?.dataset.view === "cards");

const rows = (page) => page.locator("main ol > li");
const rowsShown = (page, timeline) =>
  waitFor(
    page,
    (path) => location.pathname === path && document.querySelectorAll("main ol > li").length > 0,
    {
      arg: timeline,
      timeout: HANG_MS,
    },
  );

async function setView(page, view) {
  await page.getByRole("button", { name: "View options" }).click();
  await page.getByRole("menuitemradio", { name: view, exact: true }).click();
  await waitFor(page, (cards) => (document.querySelector("main ol")?.dataset.view === "cards") === cards, {
    arg: view === "Full",
    timeout: HANG_MS,
  });
}

test("a layout change made offline reaches the server; units too", { tag: "@smoke" }, async ({ device }) => {
  test.setTimeout(400_000);
  resetPrefs();
  try {
    const d = await device("member", { offlineable: true });
    const { page } = d;
    await signIn(page, EMAIL);
    progress("signed in");
    await expect(rows(page).first()).toBeVisible({ timeout: HANG_MS });
    progress("the first rows are here");
    const timeline = new URL(page.url()).pathname;
    const dialog = page.locator("[role=dialog]");

    await test.step("starts in rows", async () => {
      expect(await isCards(page)).toBe(false);
      expect(serverView()).toBe("rows");
    });

    // Online: saved straight away, nothing pending.
    await setView(page, "Full");
    await test.step("online: the server has cards at once", async () => {
      await expect.poll(serverView).toBe("cards");
    });
    // The server commits before its answer reaches the page, and saveSettings
    // clears the pending key only on that answer: poll, don't read once.
    await test.step("online: nothing left pending", async () => {
      await expect.poll(() => pendingCount(page)).toBe(0);
    });
    await setView(page, "Condensed");
    await test.step("online: switching back saves too", async () => {
      await expect.poll(serverView).toBe("rows");
    });

    // Offline: switch to cards.
    await assetsSettled(page);
    d.offline(true);
    await setView(page, "Full");
    await test.step("offline: the change is pending", async () => {
      await expect.poll(() => pendingOf(page, "timelineView")).toBe("cards");
    });
    await test.step("offline: the server still has rows", () => {
      expect(serverView()).toBe("rows");
    });

    // Back online: a real reload sends the pending change first.
    d.offline(false);
    await page.goto(timeline);
    await expect(rows(page).first()).toBeVisible({ timeout: HANG_MS });
    await test.step("online again: still cards after a reload", async () => {
      await expect.poll(() => isCards(page)).toBe(true);
    });
    await test.step("online again: the server has cards", async () => {
      await expect.poll(serverView).toBe("cards");
    });
    await test.step("online again: nothing left pending", async () => {
      await expect.poll(() => pendingCount(page)).toBe(0);
    });
    // The sheets' route modules, loaded after a full load (prefetched by the +
    // menu and the rows); offline below, they must open without the server.
    await waitFor(
      page,
      () =>
        ["new", "edit"].every(
          (r) => window.__reactRouterRouteModules?.["routes/app/groups/timeline/" + r + "/route"],
        ),
      { timeout: 20_000 },
    ).catch(() => {});

    // Units: open Settings → Display inside the app while online (so the
    // timeline's code stays loaded), then go offline and choose °C.
    await test.step("units: the server starts in °F", () => {
      expect(serverTemp()).toBe("f");
    });
    await page.locator('header [data-region="user"] button[aria-label^="Account menu for"]').click();
    await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
    await page.locator('nav[data-settings-nav] a[href="/app/settings/display"]').click({ timeout: HANG_MS });
    const tempRadio = (unit) => page.locator(`input[name="temperature"][value="${unit}"]`);
    await expect(tempRadio("c")).toBeVisible({ timeout: HANG_MS });
    await test.step("units: °F is chosen", async () => {
      await expect(tempRadio("f")).toBeChecked();
    });

    await assetsSettled(page);
    d.offline(true);
    await tempRadio("c").click();
    // Kept on the device (what the page says about it is a component test).
    await expect.poll(() => pendingOf(page, "temperature"), { timeout: HANG_MS }).toBe("c");
    await test.step("units offline: the server still has °F", () => {
      expect(serverTemp()).toBe("f");
    });

    // Back to the timeline (still offline).
    await page.evaluate(() => history.go(-2));
    await rowsShown(page, timeline);

    // Still offline: a row's edit link opens its edit sheet. The tap is a
    // person's on the card's top padding, which only the stretched link covers:
    // the row's middle can fall on its tag chips (their own controls, above the
    // link; B-967), depending on how long the first row's tags are. Which row
    // sorts first is the seeds' and the clock's (B-2775: a nutrition entry, a
    // medications log), so it takes the first entry's (`timeline/:entryId/edit`,
    // not a log's `pass/…`) and any entry sheet passes (timelineForms' headings).
    await test.step("offline: a row's edit link opens its edit sheet", async () => {
      const edit = page
        .locator('main ol a[aria-label^="Edit "][href$="/edit"]:not([href*="/timeline/pass/"])')
        .first();
      const box = await edit.boundingBox({ timeout: HANG_MS });
      await edit.click({ position: { x: box.width / 2, y: 4 }, timeout: HANG_MS });
      await expect(dialog.locator("form")).toBeVisible({ timeout: HANG_MS });
      await expect(dialog).toHaveText(/Edit (symptom|vitals|nutrition|dose)/i);
    });
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: HANG_MS });

    // Back online: the next load sends it. Meanwhile the account's layout is
    // changed elsewhere (another signed-in browser; here straight on the
    // server): the load shows the account's choice over this device's copy.
    d.offline(false);
    setServerView("rows");
    await page.goto(timeline);
    await expect(rows(page).first()).toBeVisible({ timeout: HANG_MS });
    await test.step("units online again: the server has °C", async () => {
      await expect.poll(serverTemp).toBe("c");
    });
    await test.step("units online again: nothing left pending", async () => {
      await expect.poll(() => pendingCount(page)).toBe(0);
    });
    await test.step("the layout follows the account: another browser's Condensed shows on the next load", async () => {
      await expect.poll(() => isCards(page)).toBe(false);
      expect(serverView()).toBe("rows");
    });

    // A real reload offline (B-144): the full loads above installed the service
    // worker, so an /app page load gets its cached shell and the screen opens
    // from the local database: a provider's page (a route the shell's own
    // document never loads), then the timeline.
    await test.step("service worker: installed and controlling the page", async () => {
      await expect
        .poll(
          () =>
            page.evaluate(() =>
              navigator.serviceWorker.ready.then(() => !!navigator.serviceWorker.controller),
            ),
          {
            timeout: HANG_MS,
          },
        )
        .toBe(true);
    });
    const providerId = psql(
      `SELECT id FROM provider WHERE group_id = '${DEV_FAMILY}' AND deleted_at IS NULL ORDER BY name LIMIT 1`,
    );
    const providerName = psql(`SELECT name FROM provider WHERE id = '${providerId}'`);
    const providerPage = timeline.replace(/\/timeline$/, `/contacts/${providerId}`);

    // Sign-out clears pending changes (one left by an offline switch).
    await assetsSettled(page);
    d.offline(true);
    // The provider's page first, so the timeline is where the steps below go on.
    await test.step("offline reload: a provider's page opens from local data", async () => {
      await page.goto(providerPage);
      await expect(page.locator("main h1")).toContainText(providerName, { timeout: HANG_MS });
      expect(await page.evaluate(() => performance.getEntriesByType("navigation")[0].workerStart > 0)).toBe(
        true,
      );
    });
    await test.step("offline reload: the timeline opens from local data", async () => {
      await page.goto(timeline);
      await expect(rows(page).first()).toBeVisible({ timeout: HANG_MS });
      expect(await page.evaluate(() => performance.getEntriesByType("navigation")[0].workerStart > 0)).toBe(
        true,
      );
    });
    await setView(page, "Full");
    await expect.poll(() => pendingCount(page)).toBe(1);
    d.offline(false);
    await signOut(page);
    await page.waitForURL((url) => url.pathname === "/sign-in", { timeout: HANG_MS });
    await test.step("sign-out clears pending changes", async () => {
      await expect.poll(() => pendingCount(page)).toBe(0);
    });

    // Errors from requests cut on purpose (and PowerSync's dropped stream) are expected.
    const noise =
      /Failed to fetch|ERR_|net::|NetworkError|WebSocket|PowerSync|sync|error closing database connection|vite/i;
    await test.step("no unexpected console errors", () => {
      expect(d.errors.filter((e) => !noise.test(e)).slice(0, 3)).toEqual([]);
    });
  } finally {
    resetPrefs();
  }
});

test("offline with an empty HTTP cache: the app still opens from the worker's cache", async ({ device }) => {
  test.setTimeout(400_000);
  // caretaker@ has one group, so sign-in lands on its timeline.
  const d = await device("caretaker", { offlineable: true });
  const { page, context } = d;
  await signIn(page, "caretaker@example.com");
  progress("signed in");
  await expect(rows(page).first()).toBeVisible({ timeout: HANG_MS });
  progress("the first rows are here");
  const timeline = new URL(page.url()).pathname;
  const providers = timeline.replace(/\/timeline$/, "/contacts");

  // A controlling worker has finished installing: its precache is complete.
  await test.step("service worker: installed and controlling the page", async () => {
    await expect
      .poll(
        () =>
          page.evaluate(() => navigator.serviceWorker.ready.then(() => !!navigator.serviceWorker.controller)),
        {
          timeout: HANG_MS,
        },
      )
      .toBe(true);
  });
  await test.step("the worker's cache holds the SQLite WASM the database loads", async () => {
    const cached = await page.evaluate(async () => {
      for (const name of await caches.keys()) {
        const keys = await (await caches.open(name)).keys();
        const wasm = keys.find((r) => /\/assets\/wa-sqlite-async-[\w-]+\.wasm$/.test(r.url));
        if (wasm) return new URL(wasm.url).pathname;
      }
      return null;
    });
    expect(cached).toMatch(/^\/assets\/wa-sqlite-async-/);
  });

  await assetsSettled(page);
  // What a phone's cold start has: no HTTP cache, no network (the proxy cuts
  // workers too; setOffline makes navigator.onLine false, as a real drop does).
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.clearBrowserCache");
  await cdp.detach();
  d.offline(true);
  await context.setOffline(true);
  try {
    await test.step("offline reload: the timeline opens, its header and local rows", async () => {
      await page.reload();
      await expect(page.locator("header").first()).toBeVisible({ timeout: HANG_MS });
      await expect(rows(page).first()).toBeVisible({ timeout: HANG_MS });
      expect(await page.evaluate(() => performance.getEntriesByType("navigation")[0].workerStart > 0)).toBe(
        true,
      );
    });
    await test.step("offline: another /app screen opens from local data", async () => {
      await page.goto(providers);
      await expect(page.locator("header").first()).toBeVisible({ timeout: HANG_MS });
      await expect(page.locator("main h1")).toContainText("Contacts", { timeout: HANG_MS });
      await expect(page.locator("main a[href*='/contacts/']").first()).toBeVisible({ timeout: HANG_MS });
    });
    // Jot's box is a chunk the page loads after itself: never opened on this device, it comes from the worker's cache.
    await test.step("offline: Jot opens for the first time, and reads a line", async () => {
      await page.getByRole("button", { name: "Jot", exact: true }).first().click();
      const jot = page.getByRole("dialog", { name: "Jot" });
      await jot.getByRole("textbox", { name: "What happened?" }).fill("bp 120/80");
      await expect(jot.locator('[data-quick-card="vital"]')).toBeVisible({ timeout: HANG_MS });
      await page.keyboard.press("Escape");
      await expect(jot).toHaveCount(0);
    });
    await test.step("offline: the list's old address opens it at the new one", async () => {
      await page.goto(timeline.replace(/\/timeline$/, "/providers?tab=places"));
      await expect(page.locator("main h1")).toContainText("Contacts", { timeout: HANG_MS });
      await expect(page).toHaveURL(`${providers}?tab=places`);
    });
    // B-788: a page outside /app isn't cached; offline it gets the worker's
    // offline page, with a way back into the app, not the browser's own.
    for (const path of ["/", "/sign-in"])
      await test.step(`offline: ${path} shows the offline page with its /app link`, async () => {
        await page.goto(path);
        await expect(page.locator("h1")).toHaveText("You're offline", { timeout: HANG_MS });
        expect(new URL(page.url()).pathname).toBe(path);
        await expect(page.getByRole("link", { name: "Open Caretook" })).toHaveAttribute("href", "/app");
      });
  } finally {
    await context.setOffline(false);
    d.offline(false);
  }

  const noise =
    /Failed to fetch|ERR_|net::|NetworkError|WebSocket|PowerSync|sync|error closing database connection/i;
  await test.step("no unexpected console errors", () => {
    expect(d.errors.filter((e) => !noise.test(e)).slice(0, 3)).toEqual([]);
  });
});
