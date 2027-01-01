import type { DeviceRoute } from "../../../../../test/device";

import { setup } from "@caretook/data/i18n";
import { afterEach, describe, expect, onTestFinished, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { requiredLabels } from "../../../../../test/required";
import { resetAppOffer } from "~/lib/app-shell/appOffer";
import { textOf } from "~/lib/i18n/text";
import * as setupLayout from "../setup/layout/route";
import * as setupApp from "../setup/app/route";
import * as setupProviders from "../setup/providers/route";
import * as newGroup from "./route";

// The New care group sheet (groups.mjs steps 2 and 7, on the test device):
// the group menu's "New care group" opens it and closing it goes back; a
// typed URL closes to /app; the group name defaults to the preferred name;
// Create calls `careGroup.create` once and, when the new membership syncs
// in, opens the new group, on setup's page that offers the app (the first-open
// redirect, `layout/setupRedirect.ts`); offline
// it says it needs a connection. The server's side (the group, recipient
// and creator as owner in one go) is packages/api/src/groups.int.test.ts's;
// the real create syncing into a signed-in device is first-sync.mjs's.

const NEW = {
  group: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b09",
  recipient: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c09",
};
const timelineUrl = (groupId: string) => `/app/groups/${groupId}/timeline`;

const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/new", module: newGroup },
  {
    path: "/app",
    id: "home",
    module: {
      default: () => (
        <main>
          <h1>Your care groups</h1>
        </main>
      ),
    },
  },
  {
    path: "/app/groups/:groupId/setup",
    module: setupLayout,
    children: [
      { path: "/app/groups/:groupId/setup/contacts", module: setupProviders },
      { path: "/app/groups/:groupId/setup/app", module: setupApp },
    ],
  },
  {
    path: "/app/groups/:groupId/timeline",
    module: {
      default: () => (
        <main>
          <h1>Timeline</h1>
        </main>
      ),
    },
  },
];

const open = (options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({ route: ROUTES, url: "/app/groups/new", ...options });

// By name: the group menu's popover is a dialog too, so a bare `dialog` finds the
// menu while the navigation it starts hasn't landed (B-769).
const sheet = () => page.getByRole("dialog", { name: "New care group", exact: true });
// By accessible name: a required label's `*` is aria-hidden, so it isn't part of it.
const field = (label: string) => sheet().getByRole("textbox", { name: label, exact: true });

afterEach(() => localStorage.clear());

describe("the New care group sheet", () => {
  test("the group menu's New care group opens it; closing it goes back to the timeline", async () => {
    const device = await open({ url: timelineUrl(TEST_GROUP.id), frame: true });
    await userEvent.click(page.getByRole("button", { name: /switch care group$/ }));
    await userEvent.click(page.getByRole("menuitem", { name: "New care group" }));
    await expect.element(sheet()).toBeVisible();
    expect(device.location()).toBe("/app/groups/new");
    await expect.element(sheet().getByRole("heading", { name: "New care group" })).toBeVisible();
    await userEvent.click(sheet().getByRole("button", { name: "Close" }));
    await expect.poll(device.location).toBe(timelineUrl(TEST_GROUP.id));
    expect(document.querySelector("[data-new-group-form]")).toBeNull();
  });

  test("opened from a typed URL: marks only their name required, not Optional; closing it goes to /app", async () => {
    const device = await open();
    await expect.element(field("Their name")).toHaveAttribute("aria-required", "true");
    expect(requiredLabels(sheet().element())).toEqual(["Their name"]);
    await expect.element(field("What you call them")).not.toHaveAttribute("aria-required");
    expect(sheet().element().textContent).not.toMatch(/optional/i);
    await userEvent.click(sheet().getByRole("button", { name: "Close" }));
    await expect.poll(device.location).toBe("/app");
  });

  test("Create makes the group once, then opens it when it syncs in, on setup's page that offers the app", async () => {
    onTestFinished(() => resetAppOffer());
    resetAppOffer({ appleId: null, play: true });
    // This device knows the account's settings (it has opened another group before).
    localStorage.setItem(`caretook:settings:${TEST_USER.id}`, "{}");
    localStorage.setItem(`caretook:settings:${TEST_USER.id}:known`, "true");
    const calls = apiCalls();
    let arrive = (): Promise<void> => Promise.resolve();
    const device = await open({
      noSetupRecord: true,
      api: calls.record({
        "careGroup.create": () => {
          // The new group reaches the device a moment after the API answers.
          setTimeout(() => void arrive(), 50);
          return { groupId: NEW.group, name: "Lou's care" };
        },
      }),
    });
    arrive = () =>
      device.sync([
        fx.group({ id: NEW.group, name: "Lou's care" }),
        fx.recipient({ id: NEW.recipient, groupId: NEW.group, name: "Lou Moreno", preferredName: "Lou" }),
        fx.member({ userId: TEST_USER.id, groupId: NEW.group, role: "owner" }),
      ]);

    await userEvent.fill(field("Their name"), "Lou Moreno");
    await userEvent.fill(field("What you call them"), "Lou");
    await expect.element(field("Group name")).toHaveAttribute("placeholder", "Lou's care");
    // A double click still makes one: the calls below hold one.
    await userEvent.dblClick(sheet().getByRole("button", { name: "Create care group" }));

    await expect.poll(device.location).toBe(`/app/groups/${NEW.group}/setup/app`);
    await expect
      .element(page.getByRole("heading", { name: textOf(setup)("app.title"), level: 1 }))
      .toBeVisible();
    // A new group takes the zone of the device creating it, wherever the test runs.
    const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(calls.of("careGroup.create")).toEqual([
      { recipientName: "Lou Moreno", preferredName: "Lou", groupName: "", timeZone: deviceZone },
    ]);
  });

  test("offline, Create says it needs a connection and the sheet stays", async () => {
    const device = await open();
    await userEvent.fill(field("Their name"), "Lou Moreno");
    await userEvent.click(sheet().getByRole("button", { name: "Create care group" }));
    await expect.element(sheet().getByRole("alert").filter({ hasText: "connection" })).toBeVisible();
    expect(device.location()).toBe("/app/groups/new");
  });
});
