import type { DeviceRoute } from "../../../../test/device";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { frame } from "@caretook/data/i18n";
import { appUrls } from "~/lib/app-shell/appUrls";
import { textOf } from "~/lib/i18n/text";
import { found, waitUntil } from "../../../../test/found";
import { renderWithDevice } from "../../../../test/device";
import { PROBE } from "../../../../test/probe";
import { at, condition, fx, hoursAgo, TEST_GROUP, TEST_USER } from "../../../../test/fixtures";
import { HOSPITAL, PERIOD_ROUTES, PERIODS_URL, track } from "../groups/periods/periodWorld";

// The group menu's care period (care-periods.mjs's group menu steps; GroupMenuPeriod.tsx, its own chunk
// off the /app shell, so every step here runs through the lazy load): the
// current period's icon after the recipient's name on the group's screens at
// 420 and 1280, its name in the button's accessible name and as the icon's
// hover hint; the open menu's order (no "Now" line); and
// switching to a group without periods, a period arriving there, and back.
// The real /app frame (`frame: true`) around the periods pages and a
// probe route (test/probe.tsx) at the timeline's path. The rest of the menu is frame.browser.test.tsx's.

const timelineUrl = (groupId: string) => `/app/groups/${groupId}/timeline`;
const ROUTES: DeviceRoute[] = [...PERIOD_ROUTES, PROBE];

/** A second group the user owns, with no periods: Grandpa Lou's. */
const LOU = { id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b02", recipient: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c02" };
const louGroup = [
  fx.group({ id: LOU.id, name: "Moreno Family 2" }),
  fx.recipient({ id: LOU.recipient, groupId: LOU.id, name: "Lou Moreno", preferredName: "Grandpa Lou" }),
  fx.member({ userId: TEST_USER.id, groupId: LOU.id, role: "owner" }),
];

const open = (options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({
    route: ROUTES,
    url: timelineUrl(TEST_GROUP.id),
    frame: true,
    fixtures: [...track(), louGroup],
    ...options,
  });

const groupButton = () =>
  document.querySelector<HTMLButtonElement>('header button[aria-label$="switch care group"]');
const menuState = () => {
  const b = groupButton();
  const icon = b?.querySelector<HTMLElement>("[data-period-icon]");
  return {
    label: b?.getAttribute("aria-label") ?? null,
    type: icon?.dataset.periodIcon ?? null,
    hint: icon?.getAttribute("title") ?? null,
    visible: !!icon && icon.getBoundingClientRect().width > 0,
  };
};
const HOME_STATE = {
  label: "Grandma June, Home: switch care group",
  type: "home",
  hint: "Home",
  visible: true,
};
/**
 * Open the group menu once the last one is gone: reopened while it still plays its exit, the menu
 * never takes focus, so a later Escape is lost and the page behind it stays inert. Resolves with
 * focus in the open menu.
 */
const openMenu = async () => {
  await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
  await userEvent.click(await found(groupButton));
  await expect.element(page.getByRole("menu")).toBeVisible();
  await expect.poll(() => !!document.activeElement?.closest('[role="menu"]')).toBe(true);
};
/** Close the open menu with Escape and wait until it's gone. */
const closeMenu = async () => {
  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
};
const items = () =>
  [...document.querySelectorAll('[role="menu"] [role="menuitem"], [role="menu"] [role="menuitemradio"]')].map(
    (el) => el.textContent?.trim() ?? "",
  );

const finishSetup = () => textOf(frame)("group.finishSetup");
const finishItem = () => page.getByRole("menuitem", { name: finishSetup(), exact: true });
const SETUP_ROUTE: DeviceRoute = {
  path: "/app/groups/:groupId/setup/:step",
  module: { default: () => <p>Setup page</p> },
};

describe("the group menu's Finish setting up", () => {
  test.each([
    ["nothing done", [], "providers"],
    ["a provider added", [fx.provider()], "profile"],
  ] as const)("with %s, the setter's opens the first unfinished step", async (_, fixtures, step) => {
    const device = await open({ route: [...ROUTES, SETUP_ROUTE], fixtures: [...fixtures] });
    await openMenu();
    await userEvent.click(finishItem());
    await expect.poll(device.location).toBe(appUrls.setup(TEST_GROUP.id, step));
    await expect.element(page.getByText("Setup page")).toBeVisible();
  });

  test("goes once the last step is done", async () => {
    const device = await open({ fixtures: [fx.provider(), condition(), fx.medication()] });
    await openMenu();
    await expect.element(finishItem()).toBeVisible();
    await closeMenu();
    await device.sync(fx.period());
    await device.settle();
    await openMenu();
    expect(items()).not.toContain(finishSetup());
  });

  test("is never a second owner's, nor after a switch from a group they set up", async () => {
    const earlier = fx.user({ name: "Sam Okafor" });
    const second = [
      louGroup,
      earlier,
      fx.member({ userId: earlier.id, groupId: LOU.id, role: "owner", createdAt: hoursAgo(24 * 60) }),
    ];
    const device = await open({ fixtures: second });
    await openMenu();
    await expect.element(finishItem()).toBeVisible();
    await userEvent.click(page.getByRole("menuitemradio", { name: /Grandpa Lou/ }));
    await expect.poll(device.location).toBe(timelineUrl(LOU.id));
    await device.settle();
    await openMenu();
    expect(items()).toContain("Care periods");
    expect(items()).not.toContain(finishSetup());
  });
});

const periodsFlow = async (device: Awaited<ReturnType<typeof open>>) => {
  await openMenu();
  await userEvent.click(page.getByRole("menuitem", { name: "Care periods" }));
  await expect.poll(device.location).toBe(PERIODS_URL);
  await waitUntil(() => !!document.querySelector("main [data-period-list]"), "the list");
  expect(menuState(), "the periods page").toEqual(HOME_STATE);

  await userEvent.click(await found(() => document.querySelector(`main [data-period="${HOSPITAL.id}"] a`)));
  await waitUntil(() => !!document.querySelector(`main[data-period-page="${HOSPITAL.id}"]`), "the page");
  expect(menuState(), "a period's page").toEqual(HOME_STATE);
};

describe("the group menu's care period", () => {
  test("at 1280: the current period's icon on the timeline, the periods page and a period's page, named in the button's label and as its hint", async () => {
    const device = await open({ width: 1280 });
    await waitUntil(() => menuState().type !== null, "the icon");
    expect(menuState(), "the timeline").toEqual(HOME_STATE);
    await periodsFlow(device);
  });

  test("at 420: the open menu lists the groups, New care group, then Finish setting up, the profile, Care periods, Print care booklet and Group settings last, with no Now item; a group without periods has no icon (Care periods stays); a period arriving there shows without a reload; switching back shows the first group's own; the icon on the periods page and a period's page", async () => {
    const device = await open();
    await waitUntil(() => menuState().type !== null, "the icon");
    expect(menuState(), "the timeline").toEqual(HOME_STATE);
    await openMenu();
    expect(items()).toEqual([
      "Grandma JuneMoreno Family",
      "Grandpa LouMoreno Family 2",
      "New care group",
      finishSetup(),
      "Grandma June's profile",
      "Care periods",
      "Print care booklet",
      "Group settings",
    ]);
    await userEvent.click(page.getByRole("menuitemradio", { name: /Grandpa Lou/ }));
    await expect.poll(device.location).toBe(timelineUrl(LOU.id));
    await waitUntil(() => !!menuState().label?.startsWith("Grandpa Lou"), "Grandpa Lou's menu");
    await device.settle();
    expect(menuState()).toMatchObject({ label: "Grandpa Lou: switch care group", type: null });
    await openMenu();
    expect(items()).toContain("Care periods");
    await closeMenu();

    // Another device adds one there.
    await device.sync(
      fx.period({
        groupId: LOU.id,
        recipientId: LOU.recipient,
        type: "rehab",
        startedAt: at(new Date(Date.now() - 60_000)),
      }),
    );
    await device.settle();
    expect(menuState()).toMatchObject({ label: "Grandpa Lou, Rehab: switch care group", type: "rehab" });
    await openMenu();
    await userEvent.click(page.getByRole("menuitemradio", { name: /Grandma June/ }));
    await expect.poll(device.location).toBe(timelineUrl(TEST_GROUP.id));
    await waitUntil(() => menuState().type === "home", "the first group's icon");
    expect(menuState()).toEqual(HOME_STATE);

    await periodsFlow(device);
  });
});
