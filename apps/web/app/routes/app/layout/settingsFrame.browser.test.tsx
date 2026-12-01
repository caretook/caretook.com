import type { DeviceRoute } from "../../../../test/device";

import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { frame } from "@caretook/data/i18n";
import { JOT } from "~/components/quick-entry/quickEntryCopy";
import { toast } from "~/components/ui";
import { rememberedGroup, rememberGroup } from "~/lib/app-shell/lastGroup";
import { closeQuickEntry, quickEntryIsOffered } from "~/lib/assistant/quickEntryOpen";
import { textOf } from "~/lib/i18n/text";
import * as home from "~/routes/app/home/route";
import * as settingsIndex from "~/routes/app/settings/index/route";
import * as settingsLayout from "~/routes/app/settings/layout/route";
import * as units from "~/routes/app/settings/units/route";
import { renderWithDevice } from "../../../../test/device";
import { found } from "../../../../test/found";
import { fx, TEST_GROUP, TEST_USER } from "../../../../test/fixtures";
import { PROBE } from "../../../../test/probe";

// The account's settings pages keep the frame of the group last opened on
// this device, while it's still theirs: the group menu, section links, search
// and phone tab bar, with no section current and no Jot.

const ROUTES: DeviceRoute[] = [
  { path: "/app", id: "home", module: home },
  PROBE,
  {
    path: "/app/settings",
    module: settingsLayout,
    children: [
      { path: "/app/settings", id: "settings-index", module: settingsIndex },
      { path: "/app/settings/units", module: units },
    ],
  },
];

const UNITS = "/app/settings/units";
const G = `/app/groups/${TEST_GROUP.id}`;

/** A second group the user is in: Grandpa Lou's. */
const LOU = { id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b04", recipient: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c04" };
const louMember = fx.member({ userId: TEST_USER.id, groupId: LOU.id, role: "owner" });
const louGroup = [
  fx.group({ id: LOU.id, name: "Moreno Family 2" }),
  fx.recipient({ id: LOU.recipient, groupId: LOU.id, name: "Lou Moreno", preferredName: "Grandpa Lou" }),
  louMember,
];

const open = ({
  remembered = TEST_GROUP.id as string | null,
  ...options
}: { remembered?: string | null } & Parameters<typeof renderWithDevice>[0] = {}) => {
  if (remembered) rememberGroup(TEST_USER.id, remembered);
  return renderWithDevice({ route: ROUTES, url: UNITS, frame: true, ...options });
};

const header = () => document.querySelector("body header")!;
const heading = () => page.getByRole("heading", { name: "Units", level: 1 });
const userButton = () => page.getByRole("button", { name: `Account menu for ${TEST_USER.name}` });
const groupButton = () => page.getByRole("button", { name: /switch care group$/ });
const search = () => header().querySelector('[data-region="search"] a');
const headerLinks = () => [...header().querySelectorAll('[data-region="sections"] nav a')];
const bar = () => document.querySelector<HTMLElement>("nav[data-tab-bar]");
const barLinks = () => [...(bar()?.querySelectorAll("a") ?? [])];
const shown = (el: Element | null) =>
  !!el && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().height > 0;
const menuItems = () =>
  [...document.querySelectorAll('[role="menuitem"]')].map((el) => el.textContent?.trim());

const SECTION_PATHS = [`${G}/timeline`, `${G}/planner`, `${G}/medications/schedule`, `${G}/providers`];
const hrefs = (links: Element[]) => links.map((a) => a.getAttribute("href"));

const expectPlain = () => {
  expect(groupButton().query()).toBeNull();
  expect(headerLinks()).toEqual([]);
  expect(search()).toBeNull();
  expect(bar()).toBeNull();
  expect(document.querySelector("[data-tab-bar-spacer]")).toBeNull();
};

const expectNoJot = async () => {
  expect(page.getByRole("button", { name: JOT, exact: true }).query()).toBeNull();
  expect(document.querySelector("[data-jot-corner]")).toBeNull();
  expect(document.querySelector("[data-tab-bar-jot]")).toBeNull();
  expect(quickEntryIsOffered()).toBe(false);
  await userEvent.keyboard("/");
  expect(page.getByRole("dialog", { name: JOT }).query()).toBeNull();
};

afterEach(() => {
  closeQuickEntry();
  window.scrollTo(0, 0);
});

describe("a settings page, with a remembered group", () => {
  test("at 1280: its group menu, section links and search; no section current, no tab bar, no Jot", async () => {
    await open({ width: 1280 });
    await expect.element(heading()).toBeVisible();
    await expect.element(groupButton()).toHaveTextContent("Grandma June");
    expect(hrefs(headerLinks())).toEqual(SECTION_PATHS);
    expect(headerLinks().every(shown)).toBe(true);
    expect(header().querySelector('[data-region="sections"] [aria-current]')).toBeNull();
    expect(search()?.getAttribute("href")).toBe(`${G}/search`);
    expect(shown(bar())).toBe(false);
    await expectNoJot();
  });

  test.each(["/app/settings", UNITS])(
    "%s at 420: the tab bar, two halves of two sections, none current and no pill showing, no Jot circle",
    async (url) => {
      await open({ url });
      await expect.element(groupButton()).toHaveTextContent("Grandma June");
      expect(shown(bar())).toBe(true);
      expect(hrefs(barLinks())).toEqual(SECTION_PATHS);
      expect(bar()?.querySelector("[aria-current]")).toBeNull();
      expect(bar()?.querySelector("[data-tab-bar-indicator][data-current]")).toBeNull();
      const halves = [...(bar()?.querySelectorAll("[data-tab-bar-half]") ?? [])];
      expect(halves.map((h) => h.querySelectorAll("a").length)).toEqual([2, 2]);
      // No gap is left for the circle: the halves meet, equally wide.
      const [left, right] = halves.map((h) => h.getBoundingClientRect());
      expect(left?.right).toBeCloseTo(right?.left ?? 0, 0);
      expect(left?.width).toBeCloseTo(right?.width ?? 0, 0);
      await expectNoJot();
    },
  );

  test("the last control clears the tab bar at the page's end, and a toast sits above the bar", async () => {
    await open({ width: 420, height: 480 });
    await expect.element(heading()).toBeVisible();
    const tabBar = await found(bar);
    window.scrollTo(0, document.documentElement.scrollHeight);
    await expect.poll(() => window.scrollY).toBeGreaterThan(0);
    const last = [...document.querySelectorAll("main button, main input, main a")].at(-1);
    const r = (last ?? document.body).getBoundingClientRect();
    expect(last?.textContent).toBeTruthy();
    expect(r.bottom).toBeLessThanOrEqual(tabBar.getBoundingClientRect().top);
    expect(last?.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 4))).toBe(true);

    toast({ message: "A new version is ready", timeout: null });
    const news = page.getByRole("alertdialog", { name: "A new version is ready" });
    await expect.element(news).toBeVisible();
    expect(news.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
      tabBar.getBoundingClientRect().top,
    );
  });

  test("the group menu: the group checked, every entry there, and another group opens its timeline", async () => {
    const device = await open({ fixtures: louGroup });
    await userEvent.click(groupButton());
    await expect.element(page.getByRole("menuitemradio", { name: /Grandma June/ })).toBeChecked();
    // "Finish setting up" reads only the device, so it's here too once its chunk has loaded.
    const item = (text: string | undefined) => text === textOf(frame)("group.finishSetup");
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    await userEvent.click(groupButton());
    await expect.poll(() => menuItems().some(item)).toBe(true);
    expect(menuItems().slice(-4)).toEqual([
      textOf(frame)("group.finishSetup"),
      "Grandma June's profile",
      "Care periods",
      "Group settings",
    ]);
    await userEvent.click(page.getByRole("menuitemradio", { name: /Grandpa Lou/ }));
    await expect.poll(device.location).toBe(`/app/groups/${LOU.id}/timeline`);
    await expect.poll(() => rememberedGroup(TEST_USER.id)).toBe(LOU.id);
  });

  test("Finish setting up opens the group's first unfinished step", async () => {
    const device = await open();
    await userEvent.click(groupButton());
    await userEvent.click(page.getByRole("menuitem", { name: textOf(frame)("group.finishSetup") }));
    await expect.poll(device.location).toMatch(new RegExp(`^${G}/setup/`));
  });

  test("from the group, the header never loses its menu on the way to Settings", async () => {
    const device = await open({ remembered: null, url: `${G}/timeline` });
    await expect.element(groupButton()).toBeVisible();
    // The menu's own node: hidden from roles while the account menu is open.
    const menu = () => header().querySelector('[data-region="group"] button');
    const before = menu();
    let lost = false;
    const observer = new MutationObserver(() => (lost ||= !menu() || !bar()));
    observer.observe(document.body, { subtree: true, childList: true });
    await userEvent.click(userButton());
    await userEvent.click(page.getByRole("menuitem", { name: "Settings" }));
    await expect.poll(device.location).toBe("/app/settings");
    await expect.element(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    observer.disconnect();
    expect(lost).toBe(false);
    expect(menu()).toBe(before);
    expect(shown(bar())).toBe(true);
  });
});

describe("the plain header", () => {
  test.each([
    ["none remembered", null],
    ["a remembered group that isn't theirs", LOU.id],
  ])("%s: on a settings page, no group menu, sections, search or tab bar", async (_, remembered) => {
    await open({ remembered });
    await expect.element(heading()).toBeVisible();
    await expect.element(userButton()).toBeVisible();
    expectPlain();
  });

  test("a membership removed while there drops the group's header", async () => {
    const device = await open({ remembered: LOU.id, fixtures: louGroup });
    await expect.element(groupButton()).toHaveTextContent("Grandpa Lou");
    await device.unsync([louMember]);
    await device.settle();
    await expect.element(groupButton()).not.toBeInTheDocument();
    expectPlain();
    await expect.element(heading()).toBeVisible();
  });

  test("/app keeps it", async () => {
    await open({ url: "/app?groups=1" });
    await expect.element(page.getByRole("heading", { name: "Your care groups" })).toBeVisible();
    expectPlain();
  });
});

describe("an easy role", () => {
  test.each(["easy_helper", "easy_viewer"] as const)(
    "%s: the reduced header, as in the group: search and the reduced account menu only",
    async (role) => {
      await open({ role, width: 1280 });
      await expect.element(heading()).toBeVisible();
      expect(search()?.getAttribute("href")).toBe(`${G}/search`);
      expect(groupButton().query()).toBeNull();
      expect(headerLinks()).toEqual([]);
      expect(bar()).toBeNull();
      await userEvent.click(userButton());
      await expect.poll(menuItems).toEqual(["Settings", "Sign out"]);
    },
  );

  test("its group is remembered too, so Settings opened from the group has it", async () => {
    const device = await open({ role: "easy_helper", remembered: null, url: `${G}/timeline` });
    await expect.poll(() => rememberedGroup(TEST_USER.id)).toBe(TEST_GROUP.id);
    await userEvent.click(userButton());
    await userEvent.click(page.getByRole("menuitem", { name: "Settings" }));
    await expect.poll(device.location).toBe("/app/settings");
    await expect.poll(() => search()?.getAttribute("href")).toBe(`${G}/search`);
  });
});
