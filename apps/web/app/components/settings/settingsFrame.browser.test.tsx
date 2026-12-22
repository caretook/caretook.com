import type { DeviceRoute } from "../../../test/device";

import { useLayoutEffect } from "react";
import { Link, useNavigate } from "react-router";
import { frame as frameText } from "@caretook/data/i18n";
import { afterEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { HELP_SITE } from "~/lib/app-shell/helpSite";
import { textOf } from "~/lib/i18n/text";
import * as account from "~/routes/app/settings/account/route";
import * as settingsIndex from "~/routes/app/settings/index/route";
import * as settingsLayout from "~/routes/app/settings/layout/route";
import * as display from "~/routes/app/settings/display/route";
import * as accountTabs from "~/routes/app/settings/accountTabs/route";
import * as detailsTabs from "~/routes/app/groups/settings/detailsTabs/route";
import * as groupDetails from "~/routes/app/groups/settings/details/route";
import * as groupIndex from "~/routes/app/groups/settings/index/route";
import * as groupLayout from "~/routes/app/groups/settings/layout/route";
import * as groupMembers from "~/routes/app/groups/settings/members/route";
import { groupSettingsPages } from "~/routes/app/groups/settings/layout/settingsPages";
import { ACCOUNT_SETTINGS, accountSettings } from "~/routes/app/settings/layout/settingsPages";
import { List, ListRow } from "~/components/ui";
import { SettingsList } from "./SettingsList";
import { renderInRouter, renderWithDevice } from "../../../test/device";
import { found } from "../../../test/found";
import { fx, TEST_GROUP } from "../../../test/fixtures";

// The settings frame's navigation, one table for the account's and a group's
// subpages (routing.mjs's settings steps): on phones the list is its own page
// and each subpage stands alone under a back link to it; wide, the index opens
// the first subpage, the side nav switches subpages with aria-current
// following, and a window widening on the list opens the first subpage in its
// place. Each subpage's content is its own test's (settings, groupSettings,
// contact, calendar, assistants: they open subpages directly, as a link or a
// reload does, and don't test the frame again); aria-current's rule is
// settingsNav.test.ts's.

/** Back (history −1), as the browser's button does. */
let back = () => {};
function BackProbe() {
  const navigate = useNavigate();
  useLayoutEffect(() => {
    back = () => void navigate(-1);
  }, [navigate]);
  return null;
}
function LayoutWithBack() {
  const Layout = settingsLayout.default;
  return (
    <>
      <BackProbe />
      <Layout />
    </>
  );
}
function StartPage() {
  return (
    <main>
      <BackProbe />
      <h1>Start</h1>
      <Link to="/app/settings">Open settings</Link>
    </main>
  );
}

const ACCOUNT_ROUTES: DeviceRoute[] = [
  { path: "/app/start", module: { default: StartPage } },
  {
    path: "/app/settings",
    module: { ...settingsLayout, default: LayoutWithBack },
    children: [
      { path: "/app/settings", id: "settings-index", module: settingsIndex },
      {
        path: "/app/settings",
        id: "account-tabs",
        module: accountTabs,
        children: [{ path: "/app/settings/account", module: account }],
      },
      { path: "/app/settings/display", module: display },
    ],
  },
];
const GS = "/app/groups/:groupId/settings";
const GROUP_ROUTES: DeviceRoute[] = [
  {
    path: GS,
    module: groupLayout,
    children: [
      { path: GS, id: "group-settings-index", module: groupIndex },
      {
        path: GS,
        id: "details-tabs",
        module: detailsTabs,
        children: [{ path: `${GS}/details`, module: groupDetails }],
      },
      { path: `${GS}/members`, module: groupMembers },
    ],
  },
];

const nav = () => document.querySelector<HTMLElement>("nav[data-settings-nav]")!;
const shown = (el: Element | null | undefined) => !!el && el.getClientRects().length > 0;
const items = () =>
  [...nav().querySelectorAll("[data-settings-item]")].map((a) =>
    a.querySelector("span span")?.textContent?.trim(),
  );
const current = () =>
  [...nav().querySelectorAll("[aria-current]")].map(
    (a) => `${(a as HTMLElement).dataset.settingsItem}=${a.getAttribute("aria-current")}`,
  );
const headings = () =>
  [...document.querySelectorAll("main h1")].filter((h) => shown(h)).map((h) => h.textContent?.trim());
const backLink = (to: string, label: string) =>
  [...document.querySelectorAll<HTMLAnchorElement>("main a")].find(
    (a) => a.getAttribute("href") === to && a.textContent?.trim() === label,
  );

const SETTINGS = `/app/groups/${TEST_GROUP.id}/settings`;
/** A subpage as the tests open it: its id and its name (the nav's label, and its page's heading). */
const opened = ({ id, label }: { id: string; label: string }) => [id, label] as const;
const GROUP_PAGES = groupSettingsPages(TEST_GROUP.id);
/** Each frame: its routes, its index and heading, its subpages' labels, and the two it opens. */
const FRAMES = [
  {
    name: "account settings",
    routes: ACCOUNT_ROUTES,
    index: "/app/settings",
    heading: "Settings",
    items: ACCOUNT_SETTINGS.map((p) => p.label),
    first: opened(ACCOUNT_SETTINGS[0]!),
    second: opened(ACCOUNT_SETTINGS[1]!),
  },
  {
    name: "group settings",
    routes: GROUP_ROUTES,
    index: SETTINGS,
    heading: "Group settings",
    items: GROUP_PAGES.map((p) => p.label),
    first: opened(GROUP_PAGES[0]!),
    second: opened(GROUP_PAGES[1]!),
  },
];

const openFrame = ({ routes, index }: (typeof FRAMES)[number], width?: number) =>
  renderWithDevice({ route: routes, url: index, width, fixtures: [fx.person({ name: "Sam Okafor" })] });

describe.each(FRAMES)("$name", (frame) => {
  const { index, heading, items: subpages, second } = frame;

  test("at 420: the index is the list of every subpage, named by the frame; one opens alone under a back link, which returns to the list", async () => {
    const device = await openFrame(frame);
    await expect.poll(headings).toEqual([heading]);
    expect(nav().getAttribute("aria-label")).toBe(heading);
    expect(items()).toEqual(subpages);
    expect(shown(nav())).toBe(true);
    expect(shown(backLink(index, heading))).toBe(false);

    await userEvent.click(await found(() => nav().querySelector(`[data-settings-item="${second[0]}"]`)));
    await expect.poll(device.location).toBe(`${index}/${second[0]}`);
    await expect.poll(headings).toEqual([second[1]]);
    expect(shown(nav())).toBe(false);
    expect(shown(backLink(index, heading))).toBe(true);

    await userEvent.click(await found(() => backLink(index, heading)));
    await expect.poll(device.location).toBe(index);
    await expect.poll(() => shown(nav())).toBe(true);
  });
});

test("account settings: widening the window on the list opens the first subpage in its place; Back goes to the page before the list", async () => {
  const device = await renderWithDevice({ route: ACCOUNT_ROUTES, url: "/app/start" });
  await userEvent.click(page.getByRole("link", { name: "Open settings" }));
  await expect.poll(device.location).toBe("/app/settings");
  await page.viewport(1280, 900);
  await expect.poll(device.location).toBe(ACCOUNT_SETTINGS[0]!.path);
  back();
  await expect.poll(device.location).toBe("/app/start");
});

test("account settings at 1280: the index opens the first subpage beside the side nav, current, with no back link; a click switches, and aria-current follows", async () => {
  const { index, heading, first, second } = FRAMES[0]!;
  const device = await openFrame(FRAMES[0]!, 1280);
  await expect.poll(device.location).toBe(`${index}/${first[0]}`);
  await expect.poll(headings).toEqual([first[1]]);
  expect(current()).toEqual([`${first[0]}=page`]);
  expect(shown(backLink(index, heading))).toBe(false);

  await userEvent.click(await found(() => nav().querySelector(`[data-settings-item="${second[0]}"]`)));
  await expect.poll(device.location).toBe(`${index}/${second[0]}`);
  await expect.poll(headings).toEqual([second[1]]);
  expect(current()).toEqual([`${second[0]}=page`]);
  expect(shown(nav())).toBe(true);
  expect(shown(backLink(index, heading))).toBe(false);
});

test("the account's rows, in order; Flags isn't in production's", () => {
  const ids = (env: string) => accountSettings(env).map((row) => row.id);
  expect(ids("staging")).toEqual(["account", "display", "devices", "not-saved", "flags"]);
  expect(ids("production")).toEqual(["account", "display", "devices", "not-saved"]);
});

test("a group's rows, in order; the demo has no Assistants", () => {
  onTestFinished(() => void vi.unstubAllEnvs());
  const ids = () => groupSettingsPages(TEST_GROUP.id).map((row) => row.id);
  expect(ids()).toEqual(["details", "members", "assistants", "calendar", "tags", "recent"]);
  vi.stubEnv("APP_ENV", "demo");
  expect(ids()).toEqual(["details", "members", "calendar", "tags", "recent"]);
});

describe("Help, the row that leaves the app", () => {
  afterEach(() => vi.restoreAllMocks());
  const rows = () => [...nav().querySelectorAll<HTMLAnchorElement>("li a")];
  const help = () => nav().querySelector<HTMLAnchorElement>('[data-settings-outside="help"]')!;

  test("at 320: last in the list, at least 44px tall, nothing overflowing; it opens the help site outside the app, and offline says it needs a connection and opens nothing", async () => {
    const device = await openFrame(FRAMES[0]!, 320);
    await found(help);
    expect(rows().at(-1)).toBe(help());
    expect(help().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
    expect(new URL(help().href).origin).toBe(HELP_SITE);
    expect(help().target).toBe("_blank");
    expect(help().rel).toBe("noreferrer");

    // Whether each press would open, noted after the row's own handler; no tab opens in the test.
    const opens: boolean[] = [];
    const note = (event: MouseEvent) => {
      opens.push(!event.defaultPrevented);
      event.preventDefault();
    };
    window.addEventListener("click", note);
    try {
      const online = vi.spyOn(Navigator.prototype, "onLine", "get").mockReturnValue(true);
      await userEvent.click(help());
      expect(opens).toEqual([true]);
      online.mockReturnValue(false);
      await userEvent.click(help());
      expect(opens).toEqual([true, false]);
      await expect.element(page.getByText(textOf(frameText)("helpOffline"))).toBeVisible();
    } finally {
      window.removeEventListener("click", note);
    }
    expect(device.location()).toBe("/app/settings");
  });

  test("at 1280: last in the side nav and never current, the first subpage open", async () => {
    const device = await openFrame(FRAMES[0]!, 1280);
    await expect.poll(device.location).toBe(ACCOUNT_SETTINGS[0]!.path);
    expect(rows().at(-1)).toBe(help());
    expect(help().hasAttribute("aria-current")).toBe(false);
  });

  test("a group's settings have none", async () => {
    await openFrame(FRAMES[1]!);
    await found(() => rows()[0]);
    expect(nav().querySelector("[data-settings-outside]")).toBeNull();
  });
});

test("a settings list stands on the page in its own box, no card around it, in a region named by its title", async () => {
  await renderInRouter(
    <SettingsList
      id="fictional"
      title="Fictional helpers"
      help="People who help."
      actions={<button>Explain</button>}
    >
      <List label="Helpers, A to Z">
        <ListRow>Rosa</ListRow>
      </List>
    </SettingsList>,
  );
  const region = page.getByRole("region", { name: "Fictional helpers" });
  await expect.element(region.getByRole("button", { name: "Explain" })).toBeVisible();
  const list = region.getByRole("list", { name: "Helpers, A to Z" });
  await expect.element(list).toBeVisible();
  expect(list.element().closest(".card")).toBeNull();
  expect(region.element().getAttribute("data-section")).toBe("fictional");
});
