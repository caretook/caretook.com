import type { DeviceRoute } from "../../../../../../test/device";

import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as groupSettingsLayout from "../layout/route";
import * as members from "./route";
import { apiCalls } from "../../../../../../test/api";
import { renderWithDevice } from "../../../../../../test/device";
import { TEST_GROUP } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";

// A join request on the Members page shows the email, role and date whole,
// and its buttons sit under the text on a phone.

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: groupSettingsLayout, children: [{ path: `${BASE}/members`, module: members }] },
];
const MEMBERS = `/app/groups/${TEST_GROUP.id}/settings/members`;

const REQUEST = {
  id: "req-1",
  role: "easy_helper",
  name: "Rowan Pike",
  email: "rowan.pike.with.a.long.address@example.com",
  createdAt: "2026-11-20T20:00:00Z",
};

const open = (width: number, calls: ReturnType<typeof apiCalls>) =>
  renderWithDevice({
    route: ROUTES,
    url: MEMBERS,
    role: "admin",
    width,
    api: calls.record({
      "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
      "careGroup.memberStatuses": () => [],
      "invite.listForGroup": () => [],
      "invite.listLinks": () => [],
      "invite.options": () => ({
        emailInvites: true,
        linkInvites: true,
        link: { defaultDays: 7, maxDays: 30, maxUses: 50 },
      }),
      "joinRequest.list": () => [REQUEST],
      "me.contactNotices": () => [],
      "joinRequest.approve": () => ({}),
      "joinRequest.decline": () => ({}),
    }),
  });

test("at phone width the email, role and date show whole with the buttons below; Approve posts at once and Decline asks first", async () => {
  const calls = apiCalls();
  await open(390, calls);
  const row = await found(() => document.querySelector<HTMLElement>("li[data-join-request]"));
  const email = await found(() => row.querySelector<HTMLElement>("[data-request-email]"));
  const role = await found(() => row.querySelector<HTMLElement>("[data-request-role]"));
  const date = await found(() => row.querySelector<HTMLElement>("[data-request-date]"));
  expect(email.textContent).toBe(REQUEST.email);
  expect(role.textContent).toBe("Easy helper");
  for (const el of [row, email, role, date, row.querySelector("p")!]) {
    expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
  }
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  const buttons = row.querySelector("button")!.getBoundingClientRect();
  expect(buttons.top).toBeGreaterThanOrEqual(date.getBoundingClientRect().bottom);

  await userEvent.click(page.getByRole("button", { name: /^Decline Rowan Pike/ }));
  expect(calls.of("joinRequest.decline")).toEqual([]);
  await userEvent.click(page.getByRole("button", { name: "Decline", exact: true }));
  await expect.poll(() => calls.of("joinRequest.decline")).toEqual([{ id: REQUEST.id }]);

  await userEvent.click(page.getByRole("button", { name: /^Approve Rowan Pike/ }));
  await expect.poll(() => calls.of("joinRequest.approve")).toEqual([{ id: REQUEST.id }]);
});
