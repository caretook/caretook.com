import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { frame } from "@caretook/data/i18n";
import { appUrls } from "~/lib/app-shell/appUrls";
import { textOf } from "~/lib/i18n/text";
import { renderWithDevice } from "../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../test/fixtures";
import { found } from "../../../../test/found";
import { PROBE } from "../../../../test/probe";

// The group menu's "Finish setting up" when it comes late (SetupMenuStep.tsx,
// its own chunk, mounts and answers with the menu already open): here the
// group's earliest member becomes an owner then, since the test device has
// the chunk from the start. A chunk that's slow or can't load is
// layoutChunk.browser.test.tsx's, what the item offers groupMenuPeriod's.

const SETUP_ROUTE = {
  path: "/app/groups/:groupId/setup/:step",
  module: { default: () => <p>Setup page</p> },
};
const open = () =>
  renderWithDevice({
    route: [PROBE, SETUP_ROUTE],
    url: appUrls.timeline(TEST_GROUP.id),
    frame: true,
    role: "caretaker",
    fixtures: [],
  });
type Device = Awaited<ReturnType<typeof open>>;

const setRole = async (device: Device, role: string) => {
  await device.db.powersync.execute("UPDATE care_group_member SET role = ? WHERE user_id = ?", [
    role,
    TEST_USER.id,
  ]);
};

const trigger = () => document.querySelector<HTMLButtonElement>('[data-region="group"] [data-menu-trigger]');
const rows = () =>
  [...document.querySelectorAll<HTMLElement>('[role="menu"] [role^="menuitem"]')].map((el) => ({
    text: el.textContent,
    top: el.getBoundingClientRect().top,
  }));
const labels = () => rows().map(({ text }) => text);
const finish = () => textOf(frame)("group.finishSetup");
const openMenu = async () => {
  await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
  await userEvent.click(await found(trigger));
  await expect.element(page.getByRole("menu")).toBeVisible();
  await expect.poll(() => !!document.activeElement?.closest('[role="menu"]')).toBe(true);
};
const closeMenu = async () => {
  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
};
/** The menu opened first, then the item's answer, which it holds (it watches the open menu's button). */
const openThenAnswer = async (device: Device) => {
  await openMenu();
  expect(labels()).not.toContain(finish());
  const watched = vi.spyOn(MutationObserver.prototype, "observe");
  await setRole(device, "owner");
  await expect.poll(() => watched.mock.calls.some(([node]) => node === trigger())).toBe(true);
  watched.mockRestore();
  await device.settle();
};

test("an open menu keeps its rows; the next open has it", async () => {
  const device = await open();
  await openMenu();
  const before = rows();
  await closeMenu();

  await openThenAnswer(device);
  expect(rows()).toEqual(before);

  await closeMenu();
  await openMenu();
  expect(labels()).toContain(finish());
  await userEvent.click(page.getByRole("menuitem", { name: finish(), exact: true }));
  await expect.poll(device.location).toBe(appUrls.setup(TEST_GROUP.id, "providers"));
});

test("a step done while it's held counts: the next open goes to the one after", async () => {
  const device = await open();
  await openThenAnswer(device);
  await device.sync(fx.provider());
  await device.settle();
  expect(labels()).not.toContain(finish());
  await closeMenu();
  await openMenu();
  await userEvent.click(page.getByRole("menuitem", { name: finish(), exact: true }));
  await expect.poll(device.location).toBe(appUrls.setup(TEST_GROUP.id, "medications"));
});

test("no longer an owner, they lose it", async () => {
  const device = await open();
  await setRole(device, "owner");
  await device.settle();
  await openMenu();
  expect(labels()).toContain(finish());
  await closeMenu();
  await setRole(device, "admin");
  await device.settle();
  await openMenu();
  expect(labels()).not.toContain(finish());
});
