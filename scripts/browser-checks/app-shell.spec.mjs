// The /app frame end to end: only what needs the server, sync
// or a real page load. The frame's screen behaviour (the header at 420, the
// user and group menus, the theme choice, the last group, the tab bar and the
// section links, group settings by role and offline, members' controls and the
// refusals shown) is in component tests: routes/app/layout/frame.browser.test.tsx,
// routes/app/settings/settings.browser.test.tsx and
// routes/app/groups/settings/groupSettings.browser.test.tsx.
//
// What stays, one test each:
// 1. The theme: Dark is set before first paint after a real reload (the inline
//    THEME_SCRIPT under the CSP; System putting it back is frame.browser.test.tsx's);
//    then sign out from the menu: to /sign-in, the last group forgotten, /app
//    needs signing in again. (@smoke)
// 2. Group settings: the owner's rename reaches the server and comes back to
//    the timeline through sync; the seeds' name is put back through the page.
// 3. Members across two devices: the owner makes caretaker@ an admin (their
//    device gets the controls without a reload), then a viewer (their list
//    follows, and the details stream's own rule takes the recipient's
//    writers-only details row off their device), then removes
//    them (their rows go on the next sync, and /app says they're in no care
//    group). The seeds' memberships are put back in SQL, and the details row
//    comes back with the caretaker role. Also the member-share stream: a share
//    row the server holds for caretaker@ reaches the owner's device, and goes
//    from it with the membership when they're removed.
// 4. An easy role across two devices: the owner makes caretaker@ an Easy
//    helper from Members; caretaker@'s open timeline switches to the easy
//    view without a reload, and as an Easy helper they log an entry that
//    reaches the server. Put back in SQL.
// The screens each role then gets are component tests: the lists and controls
// by role (groupSettings.browser.test.tsx: a caretaker's list, made an admin,
// demoted to a viewer's timeline), and the easy roles' header, Planner,
// search and typed URLs (timeline/timelineEasy*.browser.test.tsx,
// groups/layout/easyRolePages.browser.test.tsx).
// 5. Staff (its screens are component tests under routes/admin/ and
//    routes/app/layout/staff.browser.test.tsx): every /admin page is a 404 for
//    member@ (a group's owner, not staff); admin@ posts an announcement through
//    admin.settings.set, a real staff action, which writes one audit row that
//    the server-loaded /admin/audit lists; and the banner reaches member@'s
//    /app. Put back through the API.
// 6. Deleting a group: member@ owns a fresh group (made in SQL,
//    its setup dismissed) with caretaker@ in it; once it reaches caretaker@'s device, member@
//    deletes it from Details (its confirm and the move to /app are
//    groupSettings.browser.test.tsx's), and the next sync takes it off
//    caretaker@'s device.
//
// Every device has its own client IP (fixtures.mjs): Better Auth limits
// sign-ins and session checks per IP. Each test signs its own devices in, so
// the tests are independent; the seeds are put back before and after the file
// (and by the tests that change them).
import { randomUUID } from "node:crypto";
import {
  DEV_FAMILY,
  DEV_FAMILY_TIMELINE,
  PASSWORD,
  expect,
  psql,
  signIn,
  signInWithPasskey,
  signOut,
  test,
} from "./fixtures.mjs";

const SEED_GROUP = "All the bells and whistles";
const SEEDED = [
  ["member@example.com", "owner"],
  ["caretaker@example.com", "caretaker"],
  ["viewer@example.com", "viewer"],
];
const restoreSeeds = () => {
  psql(
    `DELETE FROM member_contact_share WHERE group_id = '${DEV_FAMILY}' AND phones->0->>'number' = '(555) 010-1999'`,
  );
  // The name's apostrophe is doubled inside the SQL literal.
  psql(`UPDATE care_group SET name = '${SEED_GROUP.replaceAll("'", "''")}' WHERE id = '${DEV_FAMILY}'`);
  for (const [email, role] of SEEDED)
    psql(
      `INSERT INTO care_group_member (group_id, user_id, role, created_by, updated_by) SELECT '${DEV_FAMILY}', id, '${role}', id, id FROM "user" WHERE email = '${email}' ON CONFLICT (group_id, user_id) DO UPDATE SET role = EXCLUDED.role WHERE care_group_member.role <> EXCLUDED.role`,
    );
};
const serverGroup = () => psql(`SELECT name FROM care_group WHERE id = '${DEV_FAMILY}'`);
const serverMembers = () =>
  psql(
    `SELECT coalesce(string_agg(u.name || ':' || m.role, ',' ORDER BY array_position(ARRAY['owner','admin','caretaker','viewer'], m.role), u.name), '') FROM care_group_member m JOIN "user" u ON u.id = m.user_id WHERE m.group_id = '${DEV_FAMILY}' AND m.role NOT IN ('easy_helper', 'easy_viewer')`,
  );
/** Polls Postgres (20 s) until the members list reads `expected`. */
const serverBecomes = (expected) =>
  expect
    .poll(serverMembers, { timeout: 20_000, intervals: [500], message: "the server's members" })
    .toBe(expected);

/** What a console error is not: noise from the stack, not the page. */
const noise =
  /401|Failed to load resource|\[vite\] failed to connect|Failed to send error to Vite|\[PowerSync\]: Sync error|\[PowerSync\]: Initial connect attempt|error closing database connection|\[PowerSync\]: Sync aborted/;
const noErrors = (...devices) =>
  test.step("no console errors or warnings", () => {
    const errors = devices.flatMap((d) => d.errors).filter((e) => !noise.test(e));
    expect(errors.slice(0, 5)).toEqual([]);
  });

const rowsOf = (page) => page.locator("main ol > li:not([data-marker])");
const trigger = (page) => page.locator('header [data-region="user"] button[aria-label^="Account menu for"]');
const bar = (page) => page.locator('nav[data-tab-bar][aria-label="Group sections"]');
const stay = (page) => page.evaluate(() => (window.__stay = 1));
const stayed = (page) => page.evaluate(() => window.__stay);

test.beforeAll(restoreSeeds);
test.afterAll(restoreSeeds);

// ── 1. The theme before first paint, and sign out ───────────────────────────
test("theme after a reload, and sign out", { tag: "@smoke" }, async ({ device }) => {
  const d = await device("member");
  const { page } = d;
  await signIn(page, "member@example.com");
  await expect(rowsOf(page).first()).toBeVisible({ timeout: 40_000 });
  await expect(trigger(page)).toBeVisible();
  await page.emulateMedia({ colorScheme: "light" });

  const chooseTheme = async (label) => {
    await trigger(page).click();
    await page.getByRole("menuitemradio", { name: label, exact: true }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);
  };

  await test.step("theme: after a reload, Dark is set before first paint (no light flash)", async () => {
    await chooseTheme("Dark");
    await page.addInitScript(() => {
      const probe = (window.__themeProbe = {});
      new MutationObserver((_, obs) => {
        if (document.body) {
          probe.body = document.documentElement.dataset.theme ?? null;
          obs.disconnect();
        }
      }).observe(document, { childList: true, subtree: true });
      requestAnimationFrame(() => {
        probe.frame = document.documentElement.dataset.theme ?? null;
      });
    });
    await page.reload();
    await expect(trigger(page)).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => page.evaluate(() => window.__themeProbe?.frame)).not.toBeUndefined();
    expect(await page.evaluate(() => window.__themeProbe)).toEqual({ body: "dark", frame: "dark" });
  });

  const lastGroupKeys = () =>
    page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("caretook:lastGroup:")));
  await test.step("sign out: to /sign-in, and the last group is forgotten", async () => {
    await expect.poll(async () => (await lastGroupKeys()).length, { timeout: 10_000 }).toBe(1);
    await signOut(page);
    await page.waitForURL((u) => u.pathname === "/sign-in", { timeout: 15_000 });
    expect(await lastGroupKeys()).toEqual([]);
  });

  await test.step("sign out: /app needs signing in again", async () => {
    await page.goto("/app");
    await page.waitForURL((u) => u.pathname === "/sign-in", { timeout: 15_000 });
  });
  await noErrors(d);
});

// ── 2. Group settings: a rename through the server and back ─────────────────
test("group settings: a rename reaches the server and syncs back", async ({ device }) => {
  const d = await device("settings-owner");
  const { page } = d;
  await signIn(page, "member@example.com");
  const DETAILS = `/app/groups/${DEV_FAMILY}/settings/details`;
  const group = page.locator('main [data-section="group-details"]');
  const name = group.locator('input[name="name"]');
  const save = async (expected) => {
    await group.locator('button[type="submit"]').click();
    await expect(group.locator('[role="status"], [role="alert"]')).toHaveText(expected, { timeout: 20_000 });
  };
  const renamed = `All the bells and whistles ${Date.now().toString(36)}`;

  await page.goto(DETAILS);
  await expect(name).toBeVisible({ timeout: 40_000 });
  await test.step("owner: renames the group through the API", async () => {
    await name.fill(`  ${renamed} `);
    await save("Saved.");
    expect(serverGroup()).toBe(renamed);
  });

  await test.step("the timeline shows the new name without a reload (through sync)", async () => {
    await stay(page);
    await bar(page).locator("a").first().click();
    await page.waitForURL((u) => u.pathname === DEV_FAMILY_TIMELINE, { timeout: 20_000 });
    // The timeline's header names no group: the group menu's current group does.
    await page.getByRole("button", { name: /switch care group$/ }).click();
    await expect(page.locator('[role="menu"] [aria-checked="true"]')).toContainText(renamed, {
      timeout: 20_000,
    });
    await page.keyboard.press("Escape");
    expect(await stayed(page)).toBe(1);
  });

  await test.step("the seeds' name is put back through the page", async () => {
    await page.goto(DETAILS);
    await expect(name).toHaveValue(renamed, { timeout: 20_000 });
    await name.fill(SEED_GROUP);
    await save("Saved.");
    expect(serverGroup()).toBe(SEED_GROUP);
  });
  await noErrors(d);
});

/** On Members: the row of the member named `who`, its menu's button, and a choice from that menu. */
const memberRow = (p, who) =>
  p
    .locator('main [data-section="members"] li[data-member]')
    .filter({ has: p.locator("p", { hasText: who }) });
const memberMenu = (p, who) => memberRow(p, who).locator("[data-member-menu]");
const chooseFor = async (p, who, item) => {
  await memberMenu(p, who).click();
  await p.getByRole("menuitem", { name: item, exact: true }).click();
};
/** Change their role in the sheet Edit opens; it closes once this device has it. */
const changeRole = async (p, who, role) => {
  await chooseFor(p, who, "Edit");
  const sheet = p.getByRole("dialog");
  await sheet.locator('select[name="role"]').selectOption(role);
  await sheet.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sheet).toHaveCount(0, { timeout: 20_000 });
};

// ── 3. Members: role changes and a removal reaching a second device ─────────
test("members: changes reach another device", async ({ device }) => {
  test.setTimeout(180_000);
  const dM = await device("settings-owner");
  const dO = await device("members-other");
  const M = dM.page;
  const O = dO.page;
  const SETTINGS = `/app/groups/${DEV_FAMILY}/settings/members`;
  const members = (p) => p.locator('main [data-section="members"]');
  const roleOf = (p, who) => memberRow(p, who).locator("[data-role]");
  const onMembers = async (p) => {
    await p.goto(SETTINGS);
    await expect(members(p).locator("li[data-member]").first()).toBeVisible({ timeout: 40_000 });
    await expect(members(p).locator("button").first()).toBeVisible();
  };

  await signIn(M, "member@example.com");
  await onMembers(M);
  await signIn(O, "caretaker@example.com", PASSWORD, { home: true });
  await onMembers(O);
  await stay(O);

  await test.step("made an admin: on the server, and their device gets the menu with Remove without a reload", async () => {
    await changeRole(M, "Jordan Ellis", "admin");
    await serverBecomes("Maya Chen:owner,Jordan Ellis:admin,Leo Martins:viewer");
    await expect(roleOf(O, "Jordan Ellis")).toHaveText("Admin", { timeout: 20_000 });
    await memberMenu(O, "Leo Martins").click();
    await expect(O.getByRole("menuitem", { name: "Remove", exact: true })).toBeVisible();
    await O.keyboard.press("Escape");
    expect(await stayed(O)).toBe(1);
  });

  // The recipient's writers-only details (care_recipient_details) are on a writer's device only.
  const detailsRows = (p) =>
    p
      .evaluate(
        (group) =>
          window.caretookSync.powersync
            .getAll("SELECT count(*) AS n FROM care_recipient_details WHERE group_id = ?", [group])
            .then((r) => r[0].n),
        DEV_FAMILY,
      )
      .catch(() => -1);
  const detailsBefore = await detailsRows(O);

  await test.step("made a viewer: their list follows, without a reload", async () => {
    await changeRole(M, "Jordan Ellis", "viewer");
    await serverBecomes("Maya Chen:owner,Jordan Ellis:viewer,Leo Martins:viewer");
    await expect(memberMenu(O, "Leo Martins")).toHaveCount(0, { timeout: 20_000 });
    await expect(roleOf(O, "Jordan Ellis")).toHaveText("Viewer", {
      timeout: 20_000,
    });
    await bar(O).locator("a").first().click();
    await O.waitForURL((u) => u.pathname === DEV_FAMILY_TIMELINE, { timeout: 45_000 });
    await expect(rowsOf(O).first()).toBeVisible({ timeout: 45_000 });
    expect(await stayed(O)).toBe(1);
  });

  await test.step("made a viewer: the details stream takes the recipient's writers-only details off their device", async () => {
    expect(detailsBefore).toBe(1);
    await expect.poll(() => detailsRows(O), { timeout: 30_000 }).toBe(0);
  });

  // What caretaker@ shares with the group (member_contact_share) reaches the owner's device.
  // An upsert: the seeds give caretaker@ a share row (010-1002) until a run's removal
  // cascades it away, and DO NOTHING on that row would never write the marker (B-173).
  const shareRows = () =>
    M.evaluate(
      (group) =>
        window.caretookSync.powersync
          .getAll(
            "SELECT count(*) AS n FROM member_contact_share WHERE group_id = ? AND phones LIKE '%010-1999%'",
            [group],
          )
          .then((r) => r[0].n),
      DEV_FAMILY,
    ).catch(() => -1);
  await test.step("a member's shared details reach the owner's device (the member-share stream)", async () => {
    psql(
      `INSERT INTO member_contact_share (id, group_id, user_id, phones, created_by, updated_by) SELECT id, group_id, user_id, '[{"label":"Mobile","number":"(555) 010-1999"}]'::jsonb, user_id, user_id FROM care_group_member WHERE group_id = '${DEV_FAMILY}' AND user_id = (SELECT id FROM "user" WHERE email = 'caretaker@example.com') ON CONFLICT (group_id, user_id) DO UPDATE SET phones = EXCLUDED.phones, email = NULL, address = NULL, updated_at = now()`,
    );
    await expect.poll(shareRows, { timeout: 30_000, intervals: [500] }).toBe(1);
  });

  await test.step("removed: their device loses the group's entries on the next sync, and /app says they're in no care group", async () => {
    await chooseFor(M, "Jordan Ellis", "Remove");
    const dialog = M.locator("dialog[open]");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Remove", exact: true }).click();
    await serverBecomes("Maya Chen:owner,Leo Martins:viewer");
    await expect(rowsOf(O)).toHaveCount(0, { timeout: 30_000 });
    await O.goto("/app");
    await expect(O.locator("main")).toContainText("You're not in a care group yet", { timeout: 30_000 });
    expect(new URL(O.url()).pathname).toBe("/app");
  });

  await test.step("removed: their shared details leave the owner's device with them", async () => {
    await expect.poll(shareRows, { timeout: 30_000, intervals: [500] }).toBe(0);
  });

  await test.step("the seeds' memberships are back (in SQL), and the owner's list follows", async () => {
    restoreSeeds();
    await expect(roleOf(M, "Jordan Ellis")).toHaveText("Caretaker", { timeout: 30_000 });
    expect(serverMembers()).toBe("Maya Chen:owner,Jordan Ellis:caretaker,Leo Martins:viewer");
  });

  await test.step("a caretaker again: the details row comes back on the next sync", async () => {
    await expect.poll(() => detailsRows(O), { timeout: 30_000 }).toBe(1);
  });
  await noErrors(dM, dO);
});

// ── 4. An easy role: the owner's choice reaching the member's device ──────
test("easy role: the owner's choice reaches the member's device", async ({ device }) => {
  test.setTimeout(210_000);
  const TAG = `ESY${Date.now().toString(36)}`;
  /**
   * The entries this test wrote: caretaker@'s live ones whose title or note holds
   * TAG (a short note is its title). A note's words are in its pending Yjs update
   * until the server compacts it into the document's text, so both are searched.
   */
  const OWN = `created_by = (SELECT id FROM "user" WHERE email = 'caretaker@example.com') AND deleted_at IS NULL AND (title LIKE '%${TAG}%' OR id IN (
    SELECT d.entry_id FROM note_document d LEFT JOIN note_update u ON u.document_id = d.id
    WHERE d.text LIKE '%${TAG}%' OR position(convert_to('${TAG}', 'UTF8') IN decode(u.data, 'base64')) > 0))`;
  const mine = () => psql(`SELECT count(*) FROM timeline_entry WHERE ${OWN}`);
  const dM = await device("settings-owner");
  const dS = await device("easy-member");
  const M = dM.page;
  const S = dS.page;
  try {
    await signIn(S, "caretaker@example.com");
    await S.goto(DEV_FAMILY_TIMELINE);
    await expect(S.getByRole("button", { name: "View options" })).toBeVisible({ timeout: 40_000 });
    await expect(rowsOf(S).first()).toBeVisible({ timeout: 40_000 });
    await stay(S);

    await signIn(M, "member@example.com");
    await M.goto(`/app/groups/${DEV_FAMILY}/settings/members`);
    await expect(memberMenu(M, "Jordan Ellis")).toBeVisible({ timeout: 40_000 });
    await changeRole(M, "Jordan Ellis", "easy_helper");

    await test.step("the owner makes caretaker@ an Easy helper: saved on the server, and their timeline switches without a reload", async () => {
      const serverRole = () =>
        psql(
          `SELECT m.role FROM care_group_member m JOIN "user" u ON u.id = m.user_id WHERE m.group_id = '${DEV_FAMILY}' AND u.email = 'caretaker@example.com'`,
        );
      await expect.poll(serverRole, { timeout: 20_000, intervals: [500] }).toBe("easy_helper");
      await expect(S.locator("[data-easy-timeline]")).toBeVisible({ timeout: 30_000 });
      expect(await stayed(S)).toBe(1);
    });

    await test.step("as an Easy helper: logs an entry, and it reaches the server", async () => {
      const text = `Walked to the mailbox ${TAG}`;
      await S.getByRole("textbox", { name: "What happened?" }).fill(text);
      await expect(S.locator("[data-quick-card]")).toBeVisible({ timeout: 10_000 });
      await S.getByRole("button", { name: "Save" }).click();
      await expect
        .poll(mine, { timeout: 20_000, intervals: [500], message: "the entry on the server" })
        .toBe("1");
    });
    await noErrors(dM, dS);
  } finally {
    psql(`UPDATE timeline_entry SET deleted_at = now() WHERE ${OWN}`);
    restoreSeeds();
  }
});

// ── 5. Staff: /admin only for staff, a real audit row, the banner in /app ───
test("staff: /admin is staff only, an action is audited, the banner reaches /app", async ({ device }) => {
  const TAG = `ASH${Date.now().toString(36)}`;
  const TEXT = `${TAG} Maintenance tonight from 22:00`;
  const before = psql(`SELECT value::text FROM app_setting WHERE key = 'announcement'`);
  const dA = await device("staff-admin");
  const dMember = await device("staff-member");
  const A = dA.page;
  const member = dMember.page;
  const setAnnouncement = (value, reason) =>
    A.evaluate(
      ({ value, reason }) =>
        fetch("/rpc/admin/settings/set", {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json", "x-csrf-token": "orpc" },
          body: JSON.stringify({ json: { key: "announcement", value, reason } }),
        }).then((r) => r.status),
      { value, reason },
    );
  // /admin opens only to a passkey sign-in (B-3116).
  await signInWithPasskey(A, "admin@example.com");
  await signIn(member, "member@example.com", PASSWORD, { home: true });
  try {
    await test.step("member@ (not staff): every /admin page is a 404", async () => {
      const status = await member.evaluate(() =>
        Promise.all(
          ["/admin", "/admin/audit", "/admin/users", "/admin/settings"].map((u) =>
            fetch(u, { credentials: "include" }).then((r) => r.status),
          ),
        ),
      );
      expect(status).toEqual([404, 404, 404, 404]);
    });

    await test.step("admin@ posts a banner: one audit row by admin@, listed on /admin/audit", async () => {
      const posted = await setAnnouncement({ text: TEXT, tone: "warning" }, `${TAG} maintenance notice`);
      expect(posted).toBe(200);
      expect(
        psql(
          `SELECT count(*) FROM admin_audit_log a JOIN "user" u ON u.id = a.actor_id WHERE a.action = 'setting.set' AND a.reason = '${TAG} maintenance notice' AND u.email = 'admin@example.com'`,
        ),
      ).toBe("1");
      const page = await A.evaluate(
        (needle) =>
          fetch("/admin/audit?action=setting.set", { credentials: "include" }).then(async (r) => ({
            status: r.status,
            listed: (await r.text()).includes(needle),
          })),
        `${TAG} maintenance notice`,
      );
      expect(page).toEqual({ status: 200, listed: true });
    });

    await test.step("member@'s /app shows the banner", async () => {
      await member.goto("/app");
      await expect(member.locator('[data-region="announcement"] [data-announcement]')).toContainText(TEXT, {
        timeout: 20_000,
      });
    });
  } finally {
    await test.step("the announcement is put back as it was", async () => {
      const restored = await setAnnouncement(before ? JSON.parse(before) : null, `${TAG} put back`).catch(
        () => 0,
      );
      if (!before) psql(`DELETE FROM app_setting WHERE key = 'announcement'`);
      psql(`DELETE FROM admin_audit_log WHERE reason LIKE '${TAG}%'`);
      expect(restored).toBe(200);
    });
  }
  await noErrors(dA, dMember);
});

// ── 6. Deleting a group leaves a member's device ─────────────────────────────
test("deleting a group: it leaves another member's device on the next sync", async ({ device }) => {
  test.setTimeout(120_000);
  const GROUP = randomUUID();
  const NAME = `Delete Check ${GROUP.slice(0, 6)}`;
  const userId = (email) => `(SELECT id FROM "user" WHERE email = '${email}')`;
  const owner = userId("member@example.com");
  psql(
    `INSERT INTO care_group (id, name, created_by, updated_by) SELECT '${GROUP}', '${NAME}', ${owner}, ${owner}`,
  );
  psql(
    `INSERT INTO care_recipient (group_id, name, time_zone, created_by, updated_by) SELECT '${GROUP}', 'Edie Delete', 'America/Los_Angeles', ${owner}, ${owner}`,
  );
  for (const [email, role] of [
    ["member@example.com", "owner"],
    ["caretaker@example.com", "caretaker"],
  ])
    psql(
      `INSERT INTO care_group_member (group_id, user_id, role, created_by, updated_by) SELECT '${GROUP}', ${userId(email)}, '${role}', ${owner}, ${owner}`,
    );
  // member@ is the group's setter: setup dismissed, so Details opens as it is.
  const setupDismissed = (change) =>
    psql(
      `UPDATE "user" SET preferences = jsonb_set(coalesce(preferences, '{}'::jsonb), '{setupDismissed}', ${change}) WHERE email = 'member@example.com'`,
    );
  setupDismissed(`coalesce(preferences->'setupDismissed', '[]'::jsonb) || to_jsonb('${GROUP}'::text)`);
  const dM = await device("delete-owner");
  const dO = await device("delete-member");
  const M = dM.page;
  const O = dO.page;
  const onDevice = (p) =>
    p
      .evaluate(
        (group) =>
          window.caretookSync.powersync
            .getAll("SELECT count(*) AS n FROM care_group WHERE id = ?", [group])
            .then((r) => r[0].n),
        GROUP,
      )
      .catch(() => -1);
  try {
    await signIn(O, "caretaker@example.com", PASSWORD, { home: true });
    await expect
      .poll(() => onDevice(O), { timeout: 45_000, message: "the group reaches caretaker@" })
      .toBe(1);
    await signIn(M, "member@example.com", PASSWORD, { home: true });

    await test.step("the owner deletes it; the member's next sync takes it off their device", async () => {
      await M.goto(`/app/groups/${GROUP}/settings/data`);
      const card = M.locator('main [data-section="delete-group"]');
      // The setup nudge (dismissing setup makes member@ due one) can open over
      // the button once the device's facts arrive, or after it's found: close
      // it with its x whenever it's there. Only for this click: a nudge behind
      // the confirm is inert and covers nothing.
      const nudge = M.locator("[data-toast][data-setup-nudge]:not([data-exiting])");
      await M.addLocatorHandler(nudge, () => nudge.getByRole("button", { name: "Dismiss" }).click());
      await card.getByRole("button", { name: "Delete care group" }).click({ timeout: 45_000 });
      await M.removeLocatorHandler(nudge);
      await M.getByRole("textbox", { name: `Type ${NAME} to confirm` }).fill(NAME);
      await M.locator("dialog[open]").getByRole("button", { name: "Delete care group" }).click();
      await M.waitForURL((u) => u.pathname === "/app", { timeout: 30_000 });
      expect(psql(`SELECT count(*) FROM care_group WHERE id = '${GROUP}'`)).toBe("0");
      await expect
        .poll(() => onDevice(O), { timeout: 30_000, message: "the group leaves caretaker@" })
        .toBe(0);
    });
  } finally {
    psql(`DELETE FROM care_group WHERE id = '${GROUP}'`);
    psql(`DELETE FROM admin_audit_log WHERE target_group_id = '${GROUP}'`);
    setupDismissed(`coalesce(preferences->'setupDismissed', '[]'::jsonb) - '${GROUP}'`);
  }
  await noErrors(dM, dO);
});
