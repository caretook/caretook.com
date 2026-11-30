import type { DeviceRoute } from "../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../test/fixtures";

import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as home from "~/routes/app/home/route";
import * as settingsLayout from "~/routes/app/settings/layout/route";
import * as timelineSettings from "~/routes/app/settings/timeline/route";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { entryDeletedLabel } from "~/components/entry";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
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
});
