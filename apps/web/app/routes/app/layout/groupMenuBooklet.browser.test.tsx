import type { DeviceRoute } from "../../../../test/device";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import * as booklet from "../groups/booklet/route";
import { found, waitUntil } from "../../../../test/found";
import { renderWithDevice } from "../../../../test/device";
import { PROBE } from "../../../../test/probe";
import { TEST_GROUP, TEST_USER } from "../../../../test/fixtures";

// The group menu's Print care booklet: just above Group settings, opening the
// whole booklet, for the roles the booklet serves; the easy roles, whom the
// booklet turns away, never see it; the booklet's Back returns to the page it
// was opened from. The real /app frame (`frame: true`) around a probe at the
// timeline's path and the booklet at its own.

const BOOKLET_ROUTE: DeviceRoute = { path: "/app/groups/:groupId/booklet", module: booklet };

const open = (role: "owner" | "easy_helper") =>
  renderWithDevice({
    route: [PROBE, BOOKLET_ROUTE],
    url: appUrls.timeline(TEST_GROUP.id),
    frame: true,
    role,
  });

const groupButton = () =>
  document.querySelector<HTMLButtonElement>('header button[aria-label$="switch care group"]');
const items = () =>
  [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((el) => el.textContent?.trim() ?? "");

describe("the group menu's Print care booklet", () => {
  test("an owner's sits just above Group settings and opens the whole booklet", async () => {
    const device = await open("owner");
    await userEvent.click(await found(groupButton));
    await expect.element(page.getByRole("menu")).toBeVisible();
    expect(items().slice(-2)).toEqual(["Print care booklet", "Group settings"]);
    await userEvent.click(page.getByRole("menuitem", { name: "Print care booklet" }));
    await expect.poll(device.location).toBe(appUrls.booklet(TEST_GROUP.id));
    await expect.element(page.getByRole("heading", { name: "Care booklet", level: 1 })).toBeVisible();

    // Back returns to the page it was opened from, a step back in history.
    await userEvent.click(page.getByRole("link", { name: "Back", exact: true }));
    await expect.poll(device.location).toBe(appUrls.timeline(TEST_GROUP.id));
  });

  test("an easy role has none", async () => {
    await open("easy_helper");
    await waitUntil(
      () => !!document.querySelector(`header button[aria-label="Account menu for ${TEST_USER.name}"]`),
      "the header",
    );
    expect(groupButton()).toBeNull();
    expect(document.querySelector(`a[href="${appUrls.booklet(TEST_GROUP.id)}"]`)).toBeNull();
  });
});
