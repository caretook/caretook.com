// A fresh sign-in shows something within about a second, even when the first
// sync is slow, and a synced device never shows the syncing state (B-22).
//
// 1. Normal sign-in (fast first sync): straight to the timeline, no syncing state.
// 2. Reload a synced timeline: no syncing state. Then a sheet's URL loaded as a
//    page (a deep link after a full load) opens the sheet (closing it, filters
//    kept, is timelineSheetUrls.browser.test.tsx's), and one that can't open is
//    its list. Then a new care group
//    (careGroup.create) syncs in, opens on its setup pages, and Later reaches
//    its timeline. A viewer's add and edit addresses, loaded as a page, are their
//    lists too, the Passes tab included (its only sheet is the add one).
// 3. Slow first sync (the device's proxy holds PowerSync's traffic until the syncing
//    state shows, and for HOLD_MS from the local database's opening):
//    home shows "Syncing your care groups…" (never "not in a care group"), then
//    goes straight to the timeline once the group arrives.
// 4. Same, signing in to a deep link (the timeline): the syncing state, not a 404.
// 5. Same, deep-linking to another group route (group settings' Members): the
//    group route shows the syncing state for every screen in the group, then the page.
// 6. A first launch already signed in (a home-screen app taking Safari's session): a
//    second device gets only the first one's cookies, so no localStorage, service
//    worker or local database, and opens /app as an iPhone: never sign-in, and
//    synced by the time its timeline shows, with the service worker registered only
//    after that sync. It guards that order of things only. Synced is the part the
//    screens need, as the app counts it (`careSynced.ts`), not the files' read text.
// 7. Two pages of one phone, where only one can sync: the first is asleep (its script paused) and
//    the second, in front, takes the sync over, and sends this device's changes alone.
// 8. A stream that went silent while the app was away is replaced on coming back.
// 9. A page that goes to the background saves nothing more that comes in, sends its last change,
//    then stops syncing, and catches up once shown.
// 10. A page that keeps the notes' file locked: the next page to open says so, under the lock name
//    PowerSync really uses, and opens once the file is free.
//    These four run as an iPhone, which turns PowerSync's shared worker off.
//
// Times are from pressing "Sign in", and in 6 from the page starting to load. Each
// slow run is a new device (a new context: its own PowerSync database and shared worker).
import { readFileSync } from "node:fs";
import { CARE_PRIORITY } from "../../apps/web/app/lib/sync/careSynced.ts";
import {
  DEV_FAMILY,
  PASSWORD,
  continueToPassword,
  expect,
  passwordSubmit,
  psql,
  signIn,
  test,
  waitFor,
} from "./fixtures.mjs";

// PowerSync's URL as the app sees it (apps/web/.env), so the proxy knows which traffic to hold.
const webEnv = (() => {
  try {
    return readFileSync(new URL("../../apps/web/.env", import.meta.url), "utf8");
  } catch {
    return "";
  }
})();
const PS_URL =
  process.env.VITE_POWERSYNC_URL ??
  /^VITE_POWERSYNC_URL="?([^"\n]+)/m.exec(webEnv)?.[1] ??
  "http://localhost:8080";
const PS_PORT = String(new URL(PS_URL).port || 80);
const HOLD_MS = Number(process.env.HOLD_MS ?? 4000);
/** A record id no seed has. */
const GONE = "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8cffff";
const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";

// Records, from the moment it's installed, when each milestone first happens. It can
// run as an init script, before the body exists.
const RECORDER = `(() => {
  const t0 = performance.now(); const m = (window.__m = { seenPending: false, seenNoGroup: false, seen404: false });
  const since = () => Math.round(performance.now() - t0);
  const readSynced = (t) => {
    const status = window.caretookSync?.powersync.currentStatus;
    if (m.hasSynced == null && status?.statusForPriority(${CARE_PRIORITY})?.hasSynced) m.hasSynced = t;
  };
  // The worker's time is when the app registers it, and the sync is read at that very moment:
  // a frame's reading may come after both.
  const workers = navigator.serviceWorker;
  if (workers) {
    const register = workers.register.bind(workers);
    workers.register = async (...args) => {
      const t = since(); readSynced(t);
      const registration = await register(...args);
      m.worker ??= t;
      return registration;
    };
  }
  const tick = () => {
    const t = m.now = since();
    const text = document.body?.innerText ?? "";
    if (window.caretookSync && m.dbOpen == null) m.dbOpen = t;
    readSynced(t);
    if (location.pathname !== "/sign-in" && m.leftSignIn == null) m.leftSignIn = t;
    if (document.querySelector("[data-first-sync-pending]")) { m.seenPending = true; m.pending ??= t; }
    if (text.includes("not in a care group")) m.seenNoGroup = true;
    if (text.includes("Not found")) m.seen404 = true;
    if (document.querySelector(window.__ready || "main ol > li") && m.firstRow == null) m.firstRow = t;
    requestAnimationFrame(tick);
  };
  tick(); return true; })()`;

// What shows that a page has rendered: a timeline row, or a member in group settings. In `main`: a toast is a
// list's item too, and the offer of the home screen comes over the syncing screen (B-5142).
const READY = { timeline: "main ol > li", "settings/members": "[data-section=members] li" };

const milestones = (page) => page.evaluate(() => ({ ...window.__m }));

/** caretaker@'s care group, for the deep link (caretaker@ has one; member@ has two). */
const caretakerGroup = () =>
  psql(
    "SELECT g.id FROM care_group g JOIN care_group_member m ON m.group_id = g.id JOIN \"user\" u ON u.id = m.user_id WHERE u.email = 'caretaker@example.com' LIMIT 1",
  );

async function signInTimed(page, { redirectTo, hold, proxy, ready = READY.timeline } = {}) {
  await page.goto(redirectTo ? `/sign-in?redirectTo=${encodeURIComponent(redirectTo)}` : "/sign-in");
  await continueToPassword(page, "caretaker@example.com");
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.evaluate(`window.__ready = ${JSON.stringify(ready)}`);
  await page.evaluate(RECORDER);
  if (hold) proxy.hold(PS_PORT);
  await passwordSubmit(page).click();
  if (hold) await heldLongEnough(page).finally(() => proxy.release());
  return waitForFirstRow(page);
}

/**
 * Waits until the syncing state has shown and the local database has been open for HOLD_MS: a busy
 * machine can take longer than that to open it. After 30 s it goes on, and the test's own steps judge.
 */
async function heldLongEnough(page) {
  const held = (ms) => {
    const { pending, dbOpen, now } = window.__m;
    return pending != null && dbOpen != null && now - dbOpen >= ms;
  };
  await waitFor(page, held, { arg: HOLD_MS, timeout: 30_000 }).catch(async (e) =>
    console.log(
      `the hold ended after 30 s without the syncing state shown and the database open for ${HOLD_MS} ms:`,
      e.message,
      JSON.stringify(await milestones(page).catch(() => null)),
    ),
  );
}

/** Waits for the recorder's first row, saying where the page stuck if it never comes. */
async function waitForFirstRow(page) {
  try {
    await expect
      .poll(async () => (await milestones(page)).firstRow != null, { timeout: 30_000, intervals: [100] })
      .toBe(true);
  } catch (e) {
    console.log(
      "stuck at",
      page.url(),
      await page.evaluate(() => JSON.stringify(window.caretookSync?.powersync.currentStatus.toJSON())),
      JSON.stringify(await milestones(page).catch(() => null)),
    );
    console.log(((await page.locator("body").innerText()) ?? "").slice(0, 300));
    throw e;
  }
  // The milestones up to the first row are what's measured: nothing to wait for after it.
  return milestones(page);
}

/** A sheet's address opened as a page, by someone it doesn't open for, is the list under it, with no error. */
async function opensItsList({ page, errors }, group, list, sheet, shows = "main h1") {
  const address = `${list}/${sheet}`;
  const before = errors.length;
  await page.goto(`${group}/${address}`);
  await page.waitForURL((url) => url.pathname === `${group}/${list}`, { timeout: 20_000 });
  await expect(page.locator(shows).first(), address).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("[role=dialog]"), address).toHaveCount(0);
  expect(errors.slice(before), address).toEqual([]);
}

test("a normal sign-in, a reload, a sheet's URL and a new group", { tag: "@smoke" }, async ({ device }) => {
  const { page, errors } = await device("fast");
  const groupId = caretakerGroup();
  const newGroupTag = `FS${Date.now().toString(36)}`;

  const m = await signInTimed(page);
  console.log("fast sign-in:", JSON.stringify(m));
  await test.step("a normal sign-in shows no syncing state and no 'not in a care group'", () => {
    expect(m.seenPending).toBe(false);
    expect(m.seenNoGroup).toBe(false);
  });
  await test.step("a normal sign-in lands on the timeline", () => {
    expect(new URL(page.url()).pathname).toMatch(/\/timeline$/);
  });
  const path = new URL(page.url()).pathname;

  await test.step("a synced device opens the timeline with no syncing state", async () => {
    await page.context().addInitScript(RECORDER);
    await page.goto(path);
    await expect
      .poll(async () => (await milestones(page).catch(() => ({}))).firstRow != null, { timeout: 20_000 })
      .toBe(true);
    // The recorder ran from the first paint to the first row: a syncing state would have been seen.
    const r = await milestones(page);
    console.log("synced reload:", JSON.stringify(r));
    expect(r.seenPending).toBe(false);
  });

  // A sheet's URL loaded as a page opens the sheet over the timeline.
  const dialog = page.locator("[role=dialog]");
  await test.step("a sheet's URL loaded as a page opens the sheet with its vital type", async () => {
    await page.goto(`${path}/new/vital?kind=vital&type=heartRate`);
    await expect(dialog.locator('input[name="vital.0.type"]')).toHaveValue("heartRate", { timeout: 20_000 });
  });
  await test.step("a mistyped sheet URL loaded as a page is the timeline, filters kept, with no error", async () => {
    const before = errors.length;
    await page.goto(`${path}/new/food?kind=vital`);
    await page.waitForURL((url) => url.pathname === path && url.search === "?kind=vital", {
      timeout: 20_000,
    });
    await expect(page.locator("main ol").first()).toBeVisible({ timeout: 20_000 });
    await expect(dialog).toHaveCount(0);
    expect(errors.slice(before)).toEqual([]);
  });

  await test.step("a gone record's sheet URL loaded as a page is its list, with no error", async () => {
    for (const [list, sheet] of [
      ["contacts", `${GONE}/edit`],
      ["todos", `${GONE}/edit`],
      ["periods", `${GONE}/edit`],
      ["medications/schedule", `${GONE}/edit`],
      ["medications/list", `${GONE}/edit`],
      ["profile", `insurance/${GONE}`],
    ])
      await opensItsList({ page, errors }, path.replace(/\/timeline$/, ""), list, sheet);
  });

  // A new care group: careGroup.create on the server, then the group syncs
  // into this device and opens on setup's first step (the creator's first open;
  // on the web a page that offers the app comes before and after the steps once
  // a store lists it: `LISTED` in storeLinks.ts); both steps skipped reach its
  // timeline. Deleted at once, so caretaker@ keeps one group
  // for the steps below.
  try {
    await test.step("a new care group syncs in and opens on its setup; skipping it all reaches its timeline", async () => {
      await page.goto("/app/groups/new");
      await page.locator('[data-new-group-form] [name="recipientName"]').fill(`${newGroupTag} Lou Example`);
      await page.locator('[data-new-group-form] button[type="submit"]').click();
      await page.waitForURL(
        (url) => /\/setup\/contacts$/.test(url.pathname) && !url.pathname.includes(groupId),
        { timeout: 20_000 },
      );
      await page.locator("[data-setup-page=providers] [data-setup-next=skip]").click();
      await page.locator("[data-setup-page=medications] [data-setup-next=skip]").click();
      await page.waitForURL((url) => /\/timeline$/.test(url.pathname) && !url.pathname.includes(groupId), {
        timeout: 20_000,
      });
    });
  } finally {
    psql(
      `DELETE FROM care_group WHERE id IN (SELECT group_id FROM care_recipient WHERE name LIKE '${newGroupTag}%')`,
    );
  }
  console.log("errors:", errors);
});

test("a viewer's add or edit address opened as a page is its list", async ({ device }) => {
  const { page, errors } = await device("viewer");
  await signIn(page, "viewer@example.com");
  await waitFor(page, isSynced, { timeout: 30_000 });
  // From here the service worker serves the page, as on a device that has been here before.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  /** A record of the group's: the viewer is turned away for their role, not because it's gone. */
  const idIn = (table) => {
    const id = psql(
      `SELECT id FROM ${table} WHERE group_id = '${DEV_FAMILY}' AND deleted_at IS NULL LIMIT 1`,
    );
    expect(id, `a seeded ${table}`).not.toBe("");
    return id;
  };
  const medication = idIn("medication");
  for (const [list, sheet, shows] of [
    ["contacts", "new"],
    ["contacts", `${idIn("provider")}/edit`],
    ["todos", "new"],
    ["todos", `${idIn("todo")}/edit`],
    ["periods", "new"],
    ["periods", `${idIn("care_period")}/edit`],
    ["medications/schedule", "new"],
    ["medications/schedule", `${medication}/edit`],
    ["medications/list", "new"],
    ["medications/list", `${medication}/edit`],
    // The heading is the Medications page's, over every tab: this is the tab's own.
    ["medications/passes", "new", "[data-passes-page]"],
    ["profile", "conditions/new"],
  ])
    await test.step(`${list}/${sheet}`, () =>
      opensItsList({ page, errors }, `/app/groups/${DEV_FAMILY}`, list, sheet, shows));
});

for (const deepLink of [null, "timeline", "settings/members"]) {
  const name = deepLink ? `slow first sync, deep link to ${deepLink}` : "slow first sync, home";
  test(name, async ({ device }) => {
    const d = await device(deepLink ? "slow-deep" : "slow", { offlineable: true });
    const { page, errors } = d;
    const redirectTo = deepLink ? `/app/groups/${caretakerGroup()}/${deepLink}` : null;
    const m = await signInTimed(page, {
      redirectTo,
      hold: true,
      proxy: d.proxy,
      ready: READY[deepLink ?? "timeline"],
    });
    console.log(
      `slow sign-in${deepLink ? ` (deep link to ${deepLink})` : ""}, PowerSync held ${HOLD_MS} ms:`,
      JSON.stringify(m),
    );
    await test.step("a slow first sync shows the syncing state within ~1 s of the database opening", () => {
      expect(m.seenPending, "the syncing state was shown").toBe(true);
      expect(m.pending - m.dbOpen).toBeLessThan(1500);
    });
    await test.step("home never says 'not in a care group' before the first sync", () => {
      expect(m.seenNoGroup).toBe(false);
    });
    await test.step("a deep link isn't a 404 before the first sync", () => {
      expect(m.seen404).toBe(false);
    });
    const end = deepLink ?? "timeline";
    await test.step(`it still ends on the ${end === "settings/members" ? "group settings' Members" : "timeline"}`, () => {
      expect(new URL(page.url()).pathname.endsWith(`/${end}`)).toBe(true);
    });
    await test.step("the syncing state goes once synced", async () => {
      await expect(page.locator("[data-first-sync-pending]")).toHaveCount(0);
    });
    console.log("errors:", errors);
  });
}

const IPHONE = { userAgent: IPHONE_UA, isMobile: true, hasTouch: true };

test("a first launch already signed in", async ({ device }) => {
  const safari = await device("safari");
  await signIn(safari.page, "caretaker@example.com");

  const app = await device("home-screen", IPHONE);
  const { context, page, errors } = app;
  await context.addCookies(await safari.context.cookies());
  expect((await context.storageState()).origins, "no localStorage").toEqual([]);
  expect(context.serviceWorkers(), "no service worker").toEqual([]);
  await context.addInitScript(RECORDER);
  const paths = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) paths.push(new URL(frame.url()).pathname);
  });
  await page.goto("/app");
  const m = await waitForFirstRow(page);
  // The service worker may come after the first row: wait for it.
  await expect.poll(async () => (await milestones(page)).worker ?? null, { timeout: 30_000 }).not.toBeNull();
  const { worker } = await milestones(page);
  console.log("signed-in first launch:", JSON.stringify({ ...m, worker }));

  await test.step("it never shows sign-in and ends on the timeline", () => {
    expect(paths).not.toContain("/sign-in");
    expect(new URL(page.url()).pathname).toMatch(/\/timeline$/);
  });
  await test.step("it has synced by the time the timeline shows", () => {
    expect(m.hasSynced, "hasSynced").toBeDefined();
    expect(m.hasSynced).toBeLessThanOrEqual(m.firstRow);
  });
  await test.step("the service worker registers only once the first sync is done", () => {
    expect(worker).toBeGreaterThanOrEqual(m.hasSynced);
  });
  await test.step("it never says 'not in a care group' or 'Not found'", () => {
    expect(m.seenNoGroup).toBe(false);
    expect(m.seen404).toBe(false);
  });
  console.log("errors:", errors);
});

/** Makes a care group on `page`; its recipient's name starts with `tag`. */
async function makeGroup(page, tag) {
  await fillGroup(page, tag);
  await sendGroup(page);
}

async function fillGroup(page, tag) {
  await page.goto("/app/groups/new");
  await page.locator('[data-new-group-form] [name="recipientName"]').fill(`${tag} Lou Example`);
}

async function sendGroup(page) {
  await page.locator('[data-new-group-form] button[type="submit"]').click();
  // Its setup opens on the first step (on the page that offers the app, once a store lists it).
  await page.waitForURL((url) => /\/setup\/contacts$/.test(url.pathname), { timeout: 20_000 });
}

const deleteGroups = (tag) =>
  psql(`DELETE FROM care_group WHERE id IN (SELECT group_id FROM care_recipient WHERE name LIKE '${tag}%')`);

/** Whether the page's own copy has the group `makeGroup` made. */
const hasGroup = async (tag) =>
  !!(await window.caretookSync.powersync.getOptional("SELECT id FROM care_recipient WHERE name LIKE ?", [
    `${tag}%`,
  ]));

/** Whether the page itself has the lock PowerSync syncs under. */
const holdsStream = async () => {
  const name = `who-${crypto.randomUUID()}`;
  return navigator.locks.request(name, async () => {
    const { held } = await navigator.locks.query();
    const { clientId } = held.find((lock) => lock.name === name);
    return held.some((lock) => lock.clientId === clientId && lock.name.startsWith("streaming-sync-sync-"));
  });
};

const isSynced = () => {
  const status = window.caretookSync?.powersync.currentStatus;
  return !!status?.connected && !!status.hasSynced;
};

/**
 * Puts the page to sleep as a phone does: hidden, its script still, its locks kept. Run it with a
 * debugger attached; it goes on once resumed, still hidden. (Headless Chromium calls every page
 * visible, so `Page.setWebLifecycleState` can't freeze it, and one awake and visible syncs again.)
 *
 * The page stops itself, in the very step its last database transaction ends: only its own script
 * starts one, so none is open while it sleeps. Left out: a page that sleeps inside a transaction
 * keeps PowerSync's lock on the file, and then no page can read (B-3064).
 */
const sleepBetweenTransactions = async () => {
  const { database } = window.caretookSync.powersync;
  let open = 0;
  let ready = false;
  const sleepIfNoneOpen = () => {
    if (!ready || open > 0) return;
    ready = false;
    delete database.readLock;
    delete database.writeLock;
    Object.defineProperty(document, "visibilityState", { get: () => "hidden" });
    // eslint-disable-next-line no-debugger -- this is the sleep
    debugger;
    document.dispatchEvent(new Event("visibilitychange"));
  };
  for (const name of ["readLock", "writeLock"]) {
    const lock = database[name].bind(database);
    database[name] = async (...args) => {
      open += 1;
      try {
        return await lock(...args);
      } finally {
        open -= 1;
        sleepIfNoneOpen();
      }
    };
  }
  // Those asked for before the count began come first.
  await database.readLock(async () => {});
  ready = true;
  sleepIfNoneOpen();
};

const canRead = () => window.caretookSync.powersync.get("SELECT 1");

test("the page in front takes the sync over from a sleeping one", async ({ device }) => {
  const tag = `FP${Date.now().toString(36)}`;
  const laterTag = `FR${Date.now().toString(36)}`;
  const laptop = await device("laptop");
  await signIn(laptop.page, "member@example.com");
  const phone = await device("phone", IPHONE);
  const { context, page: first } = phone;
  await signIn(first, "member@example.com");
  await waitFor(first, isSynced, { timeout: 30_000 });
  const front = await context.newPage();
  await front.goto(first.url());
  await waitFor(front, isSynced, { timeout: 30_000 });

  expect(await first.evaluate(holdsStream), "the first page has the sync").toBe(true);

  const uploadsOfFirst = [];
  first.on("request", (request) => {
    if (request.url().includes("/rpc/sync/upload")) uploadsOfFirst.push(request.url());
  });
  const streamsOfFront = [];
  front.on("request", (request) => {
    if (request.url().includes("/sync/stream")) streamsOfFront.push(request.url());
  });
  const cdp = await context.newCDPSession(first);
  const asleep = new Promise((resolve) => cdp.once("Debugger.paused", resolve));
  await cdp.send("Debugger.enable");
  const awake = first.evaluate(sleepBetweenTransactions);
  await asleep;
  await waitFor(front, canRead, { message: "the sleeping page leaves the database free" });
  expect(await front.evaluate(holdsStream), "the sleeping page keeps the sync").toBe(false);
  try {
    await makeGroup(laptop.page, tag);
    await test.step("a group made on another device shows on the page in front, with no reload", async () => {
      const from = Date.now();
      await waitFor(front, hasGroup, { arg: tag, timeout: 10_000 });
      console.log("the page in front had the new group after ms:", Date.now() - from);
    });
    const changeReachesServer = async (title) => {
      await front.evaluate(
        async ([name, title]) => {
          const { todos } = await window.caretookModules();
          const { group_id } = await window.caretookSync.powersync.get(
            "SELECT group_id FROM care_recipient WHERE name LIKE ?",
            [`${name}%`],
          );
          await todos.createTodo(window.caretookSync, group_id, { title });
        },
        [tag, title],
      );
      await expect
        .poll(() => psql(`SELECT count(*) FROM todo WHERE title = '${title}'`), { timeout: 20_000 })
        .toBe("1");
    };
    await test.step("a change made on the page in front reaches the server", () =>
      changeReachesServer(`${tag} one`));
    streamsOfFront.length = 0;
    await front.evaluate(() => {
      window.__saidOffline = 0;
      window.caretookSync.powersync.registerListener({
        statusChanged: ({ connected }) => (window.__saidOffline += connected ? 0 : 1),
      });
    });
    await test.step("the first page, awake again, sends nothing", async () => {
      await cdp.send("Debugger.resume");
      await awake;
      // Once it answers a question it's awake, its lock events before that.
      expect(await first.evaluate(holdsStream), "the sleeping page lost the sync").toBe(false);
      expect(await front.evaluate(holdsStream), "the page in front has it").toBe(true);
      // Time for a late one, and a change it could have sent.
      await changeReachesServer(`${tag} two`);
      expect(uploadsOfFirst).toEqual([]);
    });
    // What the first page had received before it slept, saved now, would break the front page's copy: that
    // one then drops its stream and opens another 5 s later. The first page also tells this one its own
    // "not connected" as it stops.
    await test.step("the page in front keeps its stream, never says offline, and the next group comes", async () => {
      await makeGroup(laptop.page, laterTag);
      await waitFor(front, hasGroup, { arg: laterTag, timeout: 10_000 });
      expect(streamsOfFront).toEqual([]);
      expect(await front.evaluate(() => window.__saidOffline)).toBe(0);
    });
  } finally {
    deleteGroups(tag);
    deleteGroups(laterTag);
  }
});

test("a stream that went silent while the app was away is replaced on coming back", async ({ device }) => {
  const tag = `FQ${Date.now().toString(36)}`;
  const laptop = await device("laptop");
  await signIn(laptop.page, "member@example.com");
  const phone = await device("phone", { ...IPHONE, offlineable: true });
  const { page, proxy } = phone;
  await signIn(page, "member@example.com");
  await waitFor(page, isSynced, { timeout: 30_000 });
  await page.evaluate(() => (window.__sameLoad = true));
  proxy.silence(PS_PORT);
  try {
    await makeGroup(laptop.page, tag);
    await page.evaluate(() => {
      const now = Date.now;
      Date.now = () => now() + 60_000;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(page, hasGroup, { arg: tag, timeout: 15_000 });
    expect(await page.evaluate(() => window.__sameLoad), "no reload").toBe(true);
  } finally {
    deleteGroups(tag);
  }
});

/** Hides or shows the page as a phone does (headless Chromium calls every page visible). */
const setVisible = (visible) => {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => (visible ? "visible" : "hidden"),
  });
  document.dispatchEvent(new Event("visibilitychange"));
};

/**
 * Counts in `__savedLines` what comes in and is saved from here on: PowerSync's steps for a line of its
 * stream (`line_text`, `line_binary`). Its other steps, as those for the page's own upload, don't count.
 */
const countSavedLines = () => {
  window.__savedLines = [];
  const { database } = window.caretookSync.powersync;
  const lock = database.writeLock.bind(database);
  database.writeLock = (run, options) =>
    lock((tx) => {
      const { executeRaw } = tx;
      tx.executeRaw = (sql, params) => {
        if (sql.includes("powersync_control") && String(params?.[0]).startsWith("line_"))
          window.__savedLines.push(params?.[0]);
        return executeRaw.call(tx, sql, params);
      };
      return run(tx);
    }, options);
};

test("a page in the background leaves the notes free, and catches up once shown", async ({ device }) => {
  const tag = `FB${Date.now().toString(36)}`;
  const laptop = await device("laptop");
  await signIn(laptop.page, "member@example.com");
  const phone = await device("phone", IPHONE);
  const { page } = phone;
  await signIn(page, "member@example.com");
  await waitFor(page, isSynced, { timeout: 30_000 });
  expect(await page.evaluate(holdsStream), "the page has the sync").toBe(true);
  await page.evaluate(() => (window.__sameLoad = true));
  await page.evaluate(countSavedLines);
  // Filled in first, so that it comes in while the page still has its stream.
  await fillGroup(laptop.page, tag);
  const savedLines = () => page.evaluate(() => window.__savedLines);
  try {
    await page.evaluate(async (title) => {
      const { todos } = await window.caretookModules();
      const { group_id } = await window.caretookSync.powersync.get(
        "SELECT group_id FROM care_recipient ORDER BY id LIMIT 1",
      );
      await todos.createTodo(window.caretookSync, group_id, { title });
    }, `${tag} one`);
    await page.evaluate(setVisible, false);
    const before = await savedLines();
    await sendGroup(laptop.page);
    await test.step("a change made just before reaches the server", () =>
      expect
        .poll(() => psql(`SELECT count(*) FROM todo WHERE title = '${tag} one'`), { timeout: 10_000 })
        .toBe("1"));
    await test.step("it stops syncing, and has saved nothing that came in", async () => {
      await expect.poll(() => page.evaluate(holdsStream), { timeout: 10_000 }).toBe(false);
      expect(await savedLines()).toEqual(before);
      expect(await page.evaluate(hasGroup, tag)).toBe(false);
    });
    await test.step("shown again, it has the group, with no reload", async () => {
      await page.evaluate(setVisible, true);
      await waitFor(page, hasGroup, { arg: tag, timeout: 10_000 });
      expect(await page.evaluate(() => window.__sameLoad), "no reload").toBe(true);
      expect((await savedLines()).length, "the count sees what is saved").toBeGreaterThan(before.length);
    });
  } finally {
    deleteGroups(tag);
    psql(`DELETE FROM todo WHERE title LIKE '${tag}%'`);
  }
});

/** The start of the file lock's name, as the app looks for it. */
const FILE_LOCK = /^const LOCK_PREFIX = "(.+)";$/m.exec(
  readFileSync(new URL("../../apps/web/app/lib/sync/fileLocked.ts", import.meta.url), "utf8"),
)?.[1];

test("a page that finds the notes locked by another says so, and opens once they're free", async ({
  device,
}) => {
  const { context, page: first } = await device("phone", IPHONE);
  await signIn(first, "member@example.com");
  await waitFor(first, isSynced, { timeout: 30_000 });
  // A transaction that stays open until the test ends it, as in a page put to sleep there.
  await first.evaluate(
    () =>
      new Promise((opened) => {
        window.__transaction = window.caretookSync.powersync.writeTransaction(async () => {
          const ended = new Promise((resolve) => (window.__endTransaction = resolve));
          opened();
          await ended;
        });
      }),
  );
  const held = await first.evaluate(async () => (await navigator.locks.query()).held.map(({ name }) => name));
  expect(FILE_LOCK, "the app's name for the lock").toBeTruthy();
  expect(held, "PowerSync's lock on the file").toContainEqual(
    expect.stringMatching(new RegExp(`^${FILE_LOCK}`)),
  );

  const second = await context.newPage();
  await second.goto("/app");
  const locked = second.getByText("Caretook is open in another tab or window");
  await expect(locked).toBeVisible({ timeout: 25_000 });
  await first.evaluate(async () => {
    window.__endTransaction();
    await window.__transaction;
  });
  await waitFor(second, canRead, { message: "the second page opens the notes", timeout: 20_000 });
  await expect(locked).toHaveCount(0);
});
