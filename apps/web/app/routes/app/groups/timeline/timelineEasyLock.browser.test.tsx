import type { DeviceRoute } from "../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../test/fixtures";

import { afterEach, describe, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import * as home from "~/routes/app/home/route";
import * as settingsLayout from "~/routes/app/settings/layout/route";
import * as timelineSettings from "~/routes/app/settings/timeline/route";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { entryDeletedLabel } from "~/components/entry";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
import { myGroupsQuery } from "~/lib/timeline/timeline.sync";
import * as editSheet from "./edit/route";
import * as newSheet from "./new/route";
import * as timeline from "./route";
import { chooseEasyMode, TIMELINE_URL } from "./timelineWorld";
import { found, waitUntil } from "../../../../../test/found";

// The easy roles, viewers and "Remove my last entry", in the real /app frame
// on the test device: an Easy helper or Easy viewer is kept to the timeline,
// their notes' and events' pages and the few others in
// layout/easyRolePages.browser.test.tsx (by the group route, on navigation and
// when the role syncs in), reaches account settings, sign-out and their other
// groups; an Easy helper logs and changes only their own rows; an Easy viewer
// and a viewer get the next appointment as text and no inputs; and you can
// remove your own entry from the last 30 minutes only. The route rule itself
// is lib/assistant/easyModeLock.test.ts.

/** Stand-ins for group pages the easy roles can't use, and the entry page they keep. */
const probe = (name: string) => ({ default: () => <h1>{name}</h1> });

const GROUP = "/app/groups/:groupId";
const ROUTES: DeviceRoute[] = [
  {
    path: `${GROUP}/timeline`,
    module: timeline,
    children: [
      { path: `${GROUP}/timeline/new/:kind`, module: newSheet },
      { path: `${GROUP}/timeline/:entryId/edit`, module: editSheet },
    ],
  },
  { path: `${GROUP}/entries/:entryId`, module: probe("Entry page") },
  { path: `${GROUP}/providers`, module: probe("Providers") },
  { path: `${GROUP}/settings/members`, module: probe("Members") },
  { path: "/app", id: "home", module: home },
  {
    path: "/app/settings",
    module: settingsLayout,
    children: [{ path: "/app/settings/timeline", module: timelineSettings }],
  },
];
const base = `/app/groups/${TEST_GROUP.id}`;

/** Your membership, with a known id so another device's change replaces it. */
const MEMBERSHIP = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7a01";
const membership = (role: GroupRole) => fx.member({ id: MEMBERSHIP, userId: TEST_USER.id, role });

/** The timeline as `role` (an Easy helper by default); `easyMode` is a regular role's own setting saying Easy mode. */
const open = ({
  role = "easy_helper",
  easyMode = false,
  url = TIMELINE_URL,
  fixtures = [],
}: {
  role?: GroupRole;
  easyMode?: boolean;
  url?: string;
  fixtures?: Fixtures;
} = {}) => {
  if (easyMode) chooseEasyMode();
  return renderWithDevice({
    route: ROUTES,
    url,
    role: null,
    frame: true,
    fixtures: [membership(role), fixtures],
  });
};

afterEach(() => clearRecentActions());

const isEasy = () => !!document.querySelector("[data-easy-timeline]");
const userButton = () => page.getByRole("button", { name: `Account menu for ${TEST_USER.name}` });
const menuItems = () =>
  [...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].map((el) => el.textContent?.trim());
const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));
const rows = () => [...document.querySelectorAll("[data-easy-list] ol > li")];

describe("an easy role", () => {
  test.each(["easy_helper", "easy_viewer"] as const)(
    "%s is sent to the timeline from other group pages",
    async (role) => {
      const device = await open({ role, url: `${base}/providers` });
      await expect.poll(device.location).toBe(TIMELINE_URL);
      await waitUntil(isEasy, "the easy view");
      expect(page.getByRole("heading", { name: "Providers" }).elements()).toHaveLength(0);
    },
  );

  test("keeps their notes' and events' pages, in the reduced header", async () => {
    const note = fx.note({ text: "Lunch went well" });
    const device = await open({ url: `${base}/entries/${note.id}`, fixtures: [note] });
    await expect.element(page.getByRole("heading", { name: "Entry page" })).toBeVisible();
    expect(device.location()).toBe(`${base}/entries/${note.id}`);
    // No group menu, sections or tab bar to wander off through; search stays.
    expect(page.getByRole("button", { name: /switch care group$/ }).elements()).toHaveLength(0);
    expect(document.querySelector('body header [data-region="search"]')).not.toBeNull();
  });

  test("is sent to the timeline when the role syncs in while they're elsewhere", async () => {
    const device = await open({ role: "caretaker", url: `${base}/settings/members` });
    await expect.element(page.getByRole("heading", { name: "Members" })).toBeVisible();
    await device.sync(membership("easy_helper"));
    await expect.poll(device.location).toBe(TIMELINE_URL);
    await waitUntil(isEasy, "the easy view");
  });

  test("reaches account settings from the user menu", async () => {
    const device = await open();
    await waitUntil(isEasy, "the easy view");
    await userEvent.click(userButton());
    await expect.poll(menuItems).toEqual(["Settings", "Sign out"]);
    await userEvent.click(page.getByRole("menuitem", { name: "Settings" }));
    await expect.poll(device.location).toMatch(/^\/app\/settings/);
  });

  test("with several groups, chooses one from /app's list", async () => {
    const OTHER = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7b02";
    const device = await open({
      fixtures: [
        fx.group({ id: OTHER, name: "Okafor Family" }),
        fx.recipient({
          id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7c02",
          groupId: OTHER,
          name: "Lou Okafor",
          preferredName: null,
        }),
        // A regular role there: each group follows its own role.
        fx.member({ userId: TEST_USER.id, groupId: OTHER, role: "caretaker" }),
      ],
    });
    await waitUntil(isEasy, "the easy view");
    await userEvent.click(userButton());
    await expect.poll(menuItems).toEqual(["Settings", "Your care groups", "Sign out"]);
    await userEvent.click(page.getByRole("menuitem", { name: "Your care groups" }));
    await expect.poll(device.location).toBe("/app?groups=1");
    await expect.element(page.getByRole("heading", { name: "Your care groups" })).toBeVisible();
    await userEvent.click(page.getByRole("link", { name: /Lou Okafor/ }));
    await expect.poll(device.location).toBe(`/app/groups/${OTHER}/timeline`);
    await waitUntil(() => !isEasy(), "the full timeline there");
  });
});

describe("an Easy helper's timeline", () => {
  const SAM = fx.person({ name: "Sam Okafor", role: "caretaker" });
  const mine = fx.symptom({ name: "Dizzy", occurredAt: minutesAgo(50), createdAt: minutesAgo(50) });
  const sams = fx.symptom({
    name: "Cough",
    occurredAt: minutesAgo(40),
    createdAt: minutesAgo(40),
    createdBy: SAM.id,
  });
  const actions = (li: Element) => li.querySelector<HTMLButtonElement>('button[aria-label^="Actions"]');
  const rowWith = (text: string) => rows().find((li) => li.textContent?.includes(text));

  test("logs through the box and the tiles, with no Full app", async () => {
    const device = await open({ fixtures: [SAM, mine, sams] });
    await waitUntil(isEasy, "the easy view");
    await waitUntil(() => !!document.querySelector("[data-easy-tiles]"), "the tiles");
    expect(page.getByRole("button", { name: "Full app" }).elements()).toHaveLength(0);

    await userEvent.fill(page.getByRole("textbox", { name: "What happened?" }), "Walked to the mailbox");
    await waitUntil(() => !!document.querySelector("[data-quick-card]"), "the card");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect
      .poll(async () => (await device.queued()).filter((op) => op.type === "timeline_entry").length)
      .toBe(1);
  });

  test("gets a ⋯ menu on their own row and only Copy link on another member's; Edit opens their own's sheet", async () => {
    const device = await open({ fixtures: [SAM, mine, sams] });
    await waitUntil(() => isEasy() && rows().length === 2, "the rows");
    expect(rowWith("Cough")?.querySelector("a[href*='/edit']")).toBeNull();
    await userEvent.click(await found(() => actions(rowWith("Cough")!)));
    await expect.poll(menuItems).toEqual(["Copy link"]);
    await userEvent.keyboard("{Escape}");

    await userEvent.click(await found(() => actions(rowWith("Dizzy")!)));
    await userEvent.click(page.getByRole("menuitem", { name: "Edit" }));
    const name = () => document.querySelector<HTMLInputElement>('[role=dialog] input[name="symptomName"]');
    await waitUntil(() => !!name(), "the edit sheet");
    await expect.poll(() => name()?.value).toBe("Dizzy");
    expect(device.location()).toBe(`${TIMELINE_URL}/${mine.id}/edit`);
  });

  test("deletes their own row from its menu", async () => {
    const device = await open({ fixtures: [SAM, mine, sams] });
    await waitUntil(() => isEasy() && rows().length === 2, "the rows");
    await userEvent.click(await found(() => actions(rowWith("Dizzy")!)));
    await userEvent.click(page.getByRole("menuitem", { name: "Delete" }));
    await expect
      .poll(async () => (await device.queued()).map((w) => [w.op, w.id, !!w.data?.deleted_at]))
      .toEqual([["PATCH", mine.id, true]]);
  });

  test("another member's edit sheet, typed in, goes back to the timeline", async () => {
    const device = await open({ fixtures: [SAM, mine, sams], url: `${TIMELINE_URL}/${sams.id}/edit` });
    await expect.poll(device.location).toBe(TIMELINE_URL);
    await waitUntil(isEasy, "the easy view");
  });
});

describe("an Easy viewer's timeline", () => {
  test("has no box, tiles or removing, and row menus of Copy link alone", async () => {
    const SAM = fx.person({ name: "Sam Okafor", role: "caretaker" });
    await open({
      role: "easy_viewer",
      fixtures: [
        SAM,
        fx.symptom({ name: "Sore knee", occurredAt: minutesAgo(5), createdAt: minutesAgo(5) }),
        fx.symptom({ name: "Cough", occurredAt: minutesAgo(8), createdAt: minutesAgo(8), createdBy: SAM.id }),
      ],
    });
    await waitUntil(() => isEasy() && rows().length === 2, "the rows");
    expect(page.getByRole("textbox", { name: "What happened?" }).elements()).toHaveLength(0);
    expect(document.querySelector("[data-easy-tiles]")).toBeNull();
    expect(page.getByRole("button", { name: "Remove my last entry" }).elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: "Full app" }).elements()).toHaveLength(0);
    expect(document.querySelectorAll('[data-easy-list] button[aria-label^="Actions"]')).toHaveLength(2);
    await userEvent.click(await found(() => rows()[0]?.querySelector('button[aria-label^="Actions"]')));
    await expect.poll(menuItems).toEqual(["Copy link"]);
  });
});

describe("a viewer in easy mode", () => {
  test("gets the bigger rows and the next appointment as text, and no box, tiles or removing", async () => {
    const visit = fx.event({
      title: "Visit with Dr. Lark",
      occurredAt: at(new Date(Date.now() + 26 * 3_600_000)),
    });
    await open({
      role: "viewer",
      easyMode: true,
      fixtures: [
        visit,
        fx.symptom({ name: "Sore knee", occurredAt: minutesAgo(5), createdAt: minutesAgo(5) }),
      ],
    });
    await waitUntil(isEasy, "the easy view");
    await waitUntil(() => !!document.querySelector("[data-easy-next]"), "the next appointment");
    expect(document.querySelector("[data-easy-next]")?.textContent).toMatch(/^Next: Visit with Dr\. Lark · /);
    await waitUntil(() => document.querySelectorAll("[data-easy-list] ol > li").length === 1, "the rows");
    expect(page.getByRole("textbox", { name: "What happened?" }).elements()).toHaveLength(0);
    expect(document.querySelector("[data-easy-tiles]")).toBeNull();
    expect(page.getByRole("button", { name: "Remove my last entry" }).elements()).toHaveLength(0);
  });
});

describe("Remove my last entry", () => {
  const SAM = fx.person({ name: "Sam Okafor", role: "caretaker" });
  const mine = (name: string, minutes: number) =>
    fx.symptom({ name, occurredAt: minutesAgo(minutes), createdAt: minutesAgo(minutes) });

  const button = () => page.getByRole("button", { name: "Remove my last entry" });
  const toast = (id: string) => document.querySelector<HTMLElement>(`[data-entry-removed="${id}"]`);
  const undo = async (id: string) =>
    userEvent.click(
      await found(() =>
        [...(toast(id)?.querySelectorAll("button") ?? [])].find((b) => b.textContent?.trim() === "Undo"),
      ),
    );
  type Device = Awaited<ReturnType<typeof open>>;
  const liveNames = async (device: Device) =>
    (
      await device.query<{ name: string }>(
        `SELECT json_extract(details, '$.name') AS name FROM timeline_entry
         WHERE deleted_at IS NULL ORDER BY created_at DESC`,
      )
    ).map((e) => e.name);

  test("one tap removes your latest entry with the toast's Undo, which brings it back", async () => {
    const recent = mine("Dizzy", 10);
    const older = mine("Tired", 45);
    const samsNewer = fx.symptom({
      name: "Cough",
      occurredAt: minutesAgo(2),
      createdAt: minutesAgo(2),
      createdBy: SAM.id,
    });
    const device = await open({
      role: "caretaker",
      easyMode: true,
      fixtures: [SAM, recent, older, samsNewer],
    });
    await waitUntil(isEasy, "the easy view");
    await userEvent.click(button());

    expect((await found(() => toast(recent.id))).textContent).toContain(entryDeletedLabel("symptom"));
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect((await device.queued()).map((w) => [w.op, w.id, !!w.data?.deleted_at])).toEqual([
      ["PATCH", recent.id, true],
    ]);
    // The one before it is older than 30 minutes, and Sam's isn't yours.
    await expect.element(button()).not.toBeInTheDocument();
    expect(await liveNames(device)).toEqual(["Cough", "Tired"]);

    await undo(recent.id);
    await expect.poll(() => liveNames(device)).toEqual(["Cough", "Dizzy", "Tired"]);
    await expect.element(button()).toBeVisible();
    await expect.poll(() => toast(recent.id)).toBeNull();
  });

  test("offers the one before it, while that's in the window too", async () => {
    const last = mine("Dizzy", 5);
    const before = mine("Tired", 20);
    const device = await open({
      role: "caretaker",
      easyMode: true,
      fixtures: [last, before, mine("Cough", 45)],
    });
    await waitUntil(isEasy, "the easy view");
    await userEvent.click(button());
    await found(() => toast(last.id));
    await device.settle();
    await expect.element(button()).not.toHaveAttribute("aria-disabled");
    await userEvent.click(button());
    await expect.poll(() => liveNames(device)).toEqual(["Cough"]);
    await expect.element(button()).not.toBeInTheDocument();
  });

  test("an Easy helper's own entry goes and comes back the same way", async () => {
    const own = mine("Dizzy", 10);
    const device = await open({ fixtures: [own] });
    await waitUntil(isEasy, "the easy view");
    await userEvent.click(button());
    expect((await found(() => toast(own.id))).textContent).toContain(entryDeletedLabel("symptom"));
    expect(document.querySelector("dialog[open]")).toBeNull();
    await undo(own.id);
    await expect.poll(() => liveNames(device)).toEqual(["Dizzy"]);
  });

  test("offers nothing when your latest is older than 30 minutes", async () => {
    await open({ role: "caretaker", easyMode: true, fixtures: [mine("Tired", 31)] });
    await waitUntil(isEasy, "the easy view");
    await waitUntil(() => !!document.querySelector("[data-easy-tiles]"), "the tiles");
    expect(page.getByRole("button", { name: "Remove my last entry" }).elements()).toHaveLength(0);
  });

  describe("a second tap", () => {
    const REMOVE_PAUSE_MS = 1000;
    const last = () => mine("Dizzy", 5);
    const before = () => mine("Tired", 20);
    afterEach(() => vi.restoreAllMocks());

    /** Keeps the pause's timer from firing until called, so a slow machine can't outlast the pause. */
    const holdPause = () => {
      const held: (() => void)[] = [];
      const setTimer = window.setTimeout.bind(window);
      vi.spyOn(window, "setTimeout").mockImplementation(((
        run: () => void,
        ms?: number,
        ...args: unknown[]
      ) => (ms === REMOVE_PAUSE_MS ? held.push(run) : setTimer(run, ms, ...args))) as typeof setTimeout);
      return () => {
        expect(held).not.toHaveLength(0);
        held.splice(0).forEach((run) => run());
      };
    };
    const el = () => button().element() as HTMLButtonElement;
    /** A tap at once: unlike `userEvent.click`, it doesn't wait for an `aria-disabled` button. */
    const tap = () => el().click();
    const isPaused = () => expect.element(button()).toHaveAttribute("aria-disabled", "true");
    const isReady = () => expect.element(button()).not.toHaveAttribute("aria-disabled");
    const openTwo = async () => {
      const entries = [last(), before()] as const;
      const device = await open({ role: "caretaker", easyMode: true, fixtures: [...entries] });
      await waitUntil(() => isEasy() && rows().length === 2, "the rows");
      await expect.element(button()).toBeVisible();
      return { device, entries };
    };
    /** The latest is gone and every live query has reported it, so the button now names the one before. */
    const movedOn = async (device: Device, id: string) => {
      await found(() => toast(id));
      await device.settle();
      expect(rows().map((li) => li.textContent)).toEqual([expect.stringContaining("Tired")]);
      await expect.element(button()).toBeVisible();
    };
    /** Anything a tap started has had the time to reach the database. */
    const removedIds = async (device: Device) => {
      await device.settle();
      return (await device.queued()).map((w) => w.id);
    };

    test("before the screen redraws removes one entry, once", async () => {
      holdPause();
      const { device, entries } = await openTwo();
      const size = () => [el().offsetWidth, el().offsetHeight, el().offsetTop];
      const atRest = size();
      tap();
      tap();
      await movedOn(device, entries[0].id);
      expect(await removedIds(device)).toEqual([entries[0].id]);
      expect(size()).toEqual(atRest);
    });

    test("after the live query has moved on removes nothing, and Undo works meanwhile", async () => {
      holdPause();
      const { device, entries } = await openTwo();
      tap();
      await movedOn(device, entries[0].id);
      tap();
      expect(await removedIds(device)).toEqual([entries[0].id]);
      await isPaused();
      await undo(entries[0].id);
      await expect.poll(() => liveNames(device)).toEqual(["Dizzy", "Tired"]);
      tap();
      await device.settle();
      expect(await liveNames(device)).toEqual(["Dizzy", "Tired"]);
    });

    test("by keyboard or pointer does nothing and keeps the focus", async () => {
      const endPause = holdPause();
      const { device, entries } = await openTwo();
      el().focus();
      await userEvent.keyboard("{Enter}{Enter}");
      await movedOn(device, entries[0].id);
      await userEvent.keyboard("{Enter}");
      expect(await removedIds(device)).toEqual([entries[0].id]);
      await isPaused();
      expect(document.activeElement).toBe(el());
      // A real press, not waiting for the button: it lands on it, so the focus stays, and it looks disabled.
      const color = getComputedStyle(el()).color;
      await userEvent.click(button(), { force: true });
      expect(document.activeElement).toBe(el());
      expect(await removedIds(device)).toEqual([entries[0].id]);
      await expect.poll(() => getComputedStyle(el()).backgroundColor).toMatch(/, 0\)$|\/ 0\)$/);
      endPause();
      await isReady();
      expect(document.activeElement).toBe(el());
      await expect.poll(() => getComputedStyle(el()).color).not.toBe(color);
    });

    test("after the pause removes the one before it", async () => {
      const endPause = holdPause();
      const { device, entries } = await openTwo();
      tap();
      await movedOn(device, entries[0].id);
      await isPaused();
      endPause();
      await isReady();
      tap();
      await expect.poll(() => liveNames(device)).toEqual([]);
      expect(await removedIds(device)).toEqual(entries.map((e) => e.id));
    });

    describe("with Enter held", () => {
      const devtools = () =>
        cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
      const key = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 };
      /** A real key press (only one clicks the button); `autoRepeat` is what holding it sends. */
      const press = (autoRepeat = false) =>
        devtools().send("Input.dispatchKeyEvent", { type: "keyDown", text: "\r", ...key, autoRepeat });
      const letGo = () => devtools().send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
      afterEach(letGo);

      /** Enter is down, its repeats have outlasted the pause, and the button is ready again. */
      const holdPastPause = async () => {
        const endPause = holdPause();
        const { device, entries } = await openTwo();
        el().focus();
        await press();
        await press(true);
        await movedOn(device, entries[0].id);
        await press(true);
        await isPaused();
        endPause();
        await isReady();
        await press(true);
        await press(true);
        return { device, entries };
      };

      test("past the pause removes only the latest", async () => {
        const { device, entries } = await holdPastPause();
        expect(await removedIds(device)).toEqual([entries[0].id]);
        expect(await liveNames(device)).toEqual(["Tired"]);
        expect(document.activeElement).toBe(el());
      });

      test("then let go, pressing it again removes the one before it", async () => {
        const { device, entries } = await holdPastPause();
        await letGo();
        expect(await removedIds(device)).toEqual([entries[0].id]);
        await press();
        await expect.poll(() => liveNames(device)).toEqual([]);
        expect(await removedIds(device)).toEqual(entries.map((e) => e.id));
      });
    });

    test("waits for a write slower than the pause", async () => {
      const endPause = holdPause();
      const { device, entries } = await openTwo();
      const { drizzle } = device.db;
      const transaction = drizzle.transaction.bind(drizzle);
      let write = () => {};
      const gate = new Promise<void>((resolve) => (write = resolve));
      const writes = vi.spyOn(drizzle, "transaction").mockImplementationOnce(async (run, config) => {
        await gate;
        return transaction(run, config);
      });
      tap();
      await waitUntil(() => writes.mock.calls.length === 1, "the write");
      endPause();
      await device.settle();
      await isPaused();
      tap();
      write();
      await movedOn(device, entries[0].id);
      await isReady();
      expect(await removedIds(device)).toEqual([entries[0].id]);
    });

    test("after a refused removal works at once", async () => {
      holdPause();
      const { device, entries } = await openTwo();
      const { powersync } = device.db;
      const getAll = powersync.getAll.bind(powersync);
      const groups = myGroupsQuery(device.user.id).sql;
      const refusing = vi
        .spyOn(powersync, "getAll")
        .mockImplementation((sql, params) => (sql === groups ? Promise.resolve([]) : getAll(sql, params)));
      el().focus();
      tap();
      await waitUntil(
        () => document.querySelector("[data-remove-last] [role=alert]")?.textContent,
        "the refusal",
      );
      refusing.mockRestore();
      expect(await removedIds(device)).toEqual([]);
      await isReady();
      expect(document.activeElement).toBe(el());
      tap();
      await movedOn(device, entries[0].id);
      expect(await removedIds(device)).toEqual([entries[0].id]);
    });
  });
});
