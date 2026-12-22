import type { DeviceRoute } from "../../../../../../test/device";
import type { Fixture, Fixtures } from "../../../../../../test/fixtures";

import { ERRORS } from "@caretook/data/errors";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as groupSettingsLayout from "../layout/route";
import { changeRole, chooseFor, memberSheet, menuOf, roleField, saveMember } from "./memberMenu";
import * as members from "./route";
import { apiCalls, refusal } from "../../../../../../test/api";
import { renderWithDevice } from "../../../../../../test/device";
import { fx, TEST_GROUP } from "../../../../../../test/fixtures";

// A member's sheet, opened from their row's menu: one Save makes up to two calls, the
// details' and the role's. (Who gets which menu: groupSettings; the details alone: memberSharing.)

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: groupSettingsLayout, children: [{ path: `${BASE}/members`, module: members }] },
];
const MEMBERS = `/app/groups/${TEST_GROUP.id}/settings/members`;

const SAM = fx.user({ id: "3b6f0d2a-9c41-4e7a-b5d8-1f2e3a4b5c03", name: "Sam Okafor" });
const sam = (v: { role: string; relationship?: string; contactEmail?: string }) =>
  fx.member({ id: "3b6f0d2a-9c41-4e7a-b5d8-1f2e3a4b5c13", userId: SAM.id, ...v });

const NO_CONTACT = { phones: null, email: null, address: null };
const DETAILS = "careGroup.updateMemberDetails";
const ROLE = "careGroup.changeRole";
const WHO = { groupId: TEST_GROUP.id, userId: SAM.id };

/** An owner on Members with Sam, a viewer; each saved change syncs back. `refuse`: the role's refusal, while it says so. `theirs`: contact details changed elsewhere, as a save answers them. */
const open = async (
  refuse: () => boolean = () => false,
  more: Fixtures = [],
  theirs: { email?: string } = {},
) => {
  const calls = apiCalls();
  const now: { role: string; relationship?: string } = { role: "viewer" };
  const push: { sync?: (row: Fixture) => Promise<void> } = {};
  const device = await renderWithDevice({
    route: ROUTES,
    url: MEMBERS,
    role: "owner",
    fixtures: [SAM, sam(now), more],
    api: calls.record({
      "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
      "invite.listForGroup": () => [],
      "invite.listLinks": () => [],
      "joinRequest.list": () => [],
      "me.contactNotices": () => [],
      [DETAILS]: async (input) => {
        now.relationship = (input as { relationship: string }).relationship;
        await push.sync?.(sam({ ...now, contactEmail: theirs.email }));
        return { userId: SAM.id, relationship: now.relationship, ...NO_CONTACT, ...theirs, share: null };
      },
      [ROLE]: async (input) => {
        if (refuse()) return refusal("careGroupMemberService:lastOwner");
        now.role = (input as { role: string }).role;
        await push.sync?.(sam(now));
        return null;
      },
    }),
  });
  push.sync = (row) => device.sync(row);
  await expect.element(menuOf("Sam Okafor")).toBeVisible();
  const saves = () => calls.calls.filter(({ path }) => path === DETAILS || path === ROLE);
  return { device, saves };
};
const relationship = () => memberSheet().getByRole("textbox", { name: /^How / });
const closed = () => expect.element(memberSheet()).not.toBeInTheDocument();
const focusIsBack = () => expect.element(menuOf("Sam Okafor")).toHaveFocus();

test("one Save sends the details, then the role, each only when changed; the row then says both, and focus is back on the menu", async () => {
  const { saves } = await open();
  await chooseFor("Sam Okafor", "Edit");
  await expect.element(roleField()).toHaveValue("viewer");
  await userEvent.selectOptions(roleField(), "admin");
  await userEvent.fill(relationship(), "Nephew");
  await saveMember();
  await closed();
  const both = [
    { path: DETAILS, input: { ...WHO, relationship: "Nephew" } },
    { path: ROLE, input: { ...WHO, role: "admin" } },
  ];
  expect(saves()).toEqual(both);
  const row = page.getByRole("listitem").filter({ hasText: "Sam Okafor" });
  await expect.element(row.getByText("Admin", { exact: true })).toBeVisible();
  await expect.element(row.getByText("Nephew", { exact: true })).toBeVisible();
  await focusIsBack();

  await changeRole("Sam Okafor", "caretaker");
  await closed();
  const role = { path: ROLE, input: { ...WHO, role: "caretaker" } };
  expect(saves()).toEqual([...both, role]);

  await chooseFor("Sam Okafor", "Edit");
  await userEvent.fill(relationship(), "Neighbour");
  await saveMember();
  await closed();
  const details = { path: DETAILS, input: { ...WHO, relationship: "Neighbour" } };
  expect(saves()).toEqual([...both, role, details]);
});

test("a refused role keeps the sheet open with the reason and what was chosen; a second Save works", async () => {
  let refused = true;
  const { saves } = await open(() => refused);
  await changeRole("Sam Okafor", "admin");
  await expect
    .element(memberSheet().getByRole("alert"))
    .toHaveTextContent(ERRORS["careGroupMemberService:lastOwner"].message);
  await expect.element(roleField()).toHaveValue("admin");
  refused = false;
  await saveMember();
  await closed();
  expect(saves()).toHaveLength(2);
});

test("details typed, saved with a refused role, then taken back are sent back too", async () => {
  const { saves } = await open(() => true);
  await chooseFor("Sam Okafor", "Edit");
  await userEvent.selectOptions(roleField(), "admin");
  await userEvent.fill(relationship(), "Nephew");
  await saveMember();
  await expect.element(memberSheet().getByRole("alert")).toBeVisible();
  await userEvent.selectOptions(roleField(), "viewer");
  await userEvent.clear(relationship());
  await saveMember();
  await closed();
  expect(saves()).toEqual([
    { path: DETAILS, input: { ...WHO, relationship: "Nephew" } },
    { path: ROLE, input: { ...WHO, role: "admin" } },
    { path: DETAILS, input: { ...WHO, relationship: "" } },
  ]);
});

test("after a refused role, a second Save leaves alone a detail someone else changed while the sheet was open", async () => {
  let refused = true;
  const { saves } = await open(() => refused, [], { email: "sam.new@example.com" });
  await chooseFor("Sam Okafor", "Edit");
  await userEvent.selectOptions(roleField(), "admin");
  await userEvent.fill(relationship(), "Nephew");
  await saveMember();
  await expect.element(memberSheet().getByRole("alert")).toBeVisible();
  refused = false;
  await saveMember();
  await closed();
  const role = { path: ROLE, input: { ...WHO, role: "admin" } };
  expect(saves()).toEqual([{ path: DETAILS, input: { ...WHO, relationship: "Nephew" } }, role, role]);
});

test("at 360, a long name and relationship show whole beside the menu, and nothing scrolls sideways", async () => {
  const LONG_NAME = "Maximiliana Josephine Featherstonehaugh-Abernathy";
  const long = fx.user({ id: "3b6f0d2a-9c41-4e7a-b5d8-1f2e3a4b5c02", name: LONG_NAME });
  const relationship = "Grand-niece, visits on weekends from out of town";
  await open(undefined, [long, fx.member({ userId: long.id, role: "caretaker", relationship })]);
  await page.viewport(360, 900);
  await expect.element(menuOf(LONG_NAME)).toBeInViewport({ ratio: 1 });
  const row = page.getByRole("listitem").filter({ hasText: LONG_NAME }).element();
  for (const el of [row, ...row.querySelectorAll("p, [data-member-relationship]")])
    expect(el.scrollWidth).toBeLessThanOrEqual(Math.max(el.clientWidth, el.getBoundingClientRect().width));
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
});

test("a role someone else changed while the sheet was open isn't sent back", async () => {
  const { device, saves } = await open();
  await chooseFor("Sam Okafor", "Edit");
  await userEvent.fill(relationship(), "Nephew");
  await device.sync(sam({ role: "caretaker" }));
  await saveMember();
  await expect.poll(saves).toEqual([{ path: DETAILS, input: { ...WHO, relationship: "Nephew" } }]);
  await closed();
});

test("Cancel and Escape send nothing and put focus back on the menu", async () => {
  const { saves } = await open();
  await chooseFor("Sam Okafor", "Edit");
  await userEvent.click(memberSheet().getByRole("button", { name: "Cancel" }));
  await closed();
  await focusIsBack();
  await chooseFor("Sam Okafor", "Edit");
  await expect.element(roleField()).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await closed();
  await focusIsBack();
  expect(saves()).toEqual([]);
});
