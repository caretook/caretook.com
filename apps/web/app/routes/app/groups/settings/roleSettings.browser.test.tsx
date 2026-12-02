import type { DeviceRoute } from "../../../../../test/device";

import { customRole } from "@caretook/data/domain";
import { groupSettings } from "@caretook/data/i18n";
import { builtInRoleRowId } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as settingsIndex from "./index/route";
import * as settingsLayout from "./layout/route";
import * as rolesPage from "./roles/route";
import { renderWithDevice } from "../../../../../test/device";
import { entryMember, entryNeed, fx, groupRole, TEST_GROUP } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { textOf } from "~/lib/i18n/text";
import { roleText } from "~/lib/timeline/entryMembersText";

// The Roles page in group settings: Going, Driver and Phone support, then the
// group's own roles A to Z, each with "Built in" or who added it, "Hidden"
// when it is, and how many live events and notes use it, live as entries
// sync in. Which rows and counts the query gives is
// rolesPage.sync.browser.test.tsx's; this is the screen. Every name is made up.

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  {
    path: BASE,
    module: settingsLayout,
    children: [
      { path: BASE, id: "group-settings-index", module: settingsIndex },
      { path: `${BASE}/roles`, module: rolesPage },
    ],
  },
];
const SETTINGS = `/app/groups/${TEST_GROUP.id}/settings`;
const ROLES = `${SETTINGS}/roles`;

const t = textOf(groupSettings);
const used = (count: number) => t("roles.used", { count });
const line = (...facts: string[]) => facts.join(" · ");

const sam = fx.person({ name: "Sam Okafor" });
const interpreter = groupRole("Interpreter", { createdBy: sam.id });
const cook = groupRole("Cook", { createdBy: crypto.randomUUID(), hidden: 1 });
const drive = fx.event();
const call = fx.note();
const fixtures = [
  sam,
  interpreter,
  cook,
  groupRole("Driver", { id: builtInRoleRowId(TEST_GROUP.id, "driver"), builtin: "driver", hidden: 1 }),
  drive,
  call,
  entryMember(drive.id, "driver", { name: "Rosa Lind" }),
  entryMember(drive.id, "with", { name: "Ines Faro" }),
  entryNeed(drive.id, customRole(interpreter.id)),
  entryMember(call.id, customRole(interpreter.id), { name: "Ines Faro" }),
];

const open = (role: "owner" | "viewer" = "owner", url = ROLES) =>
  renderWithDevice({ route: ROUTES, url, role, fixtures });

const LIST = () => document.querySelector<HTMLElement>("main [data-role-list]");
const listed = () =>
  [...(LIST()?.querySelectorAll("[data-role-row]") ?? [])].map((r) => [
    r.querySelector("[data-role-name]")?.textContent?.trim(),
    r.querySelector("[data-role-facts]")?.textContent?.trim(),
  ]);

describe("the Roles page", () => {
  test("the settings list shows Roles after Symptoms, and it opens the page", async () => {
    const device = await open("owner", SETTINGS);
    const item = await found(() => document.querySelector<HTMLElement>('[data-settings-item="roles"]'));
    const ids = [...document.querySelectorAll("[data-settings-item]")].map((el) =>
      el.getAttribute("data-settings-item"),
    );
    expect(ids.indexOf("roles")).toBe(ids.indexOf("symptoms") + 1);
    expect(item.textContent).toContain(t("roles.title"));
    await userEvent.click(item);
    await expect.poll(device.location).toBe(ROLES);
    await expect.element(page.getByRole("heading", { level: 1, name: t("roles.title") })).toBeVisible();
    expect(document.querySelector("main")?.textContent).toContain(t("roles.about"));
  });

  test("lists each role with where it came from, whether it's hidden and how often it's used, live", async () => {
    const device = await open("owner");
    await found(LIST);
    const builtIn = t("roles.builtIn");
    expect(listed()).toEqual([
      [roleText("going", undefined), line(builtIn, used(1))],
      [roleText("driver", undefined), line(builtIn, t("roles.hidden"), used(1))],
      [roleText("phoneSupport", undefined), line(builtIn, used(0))],
      ["Cook", line(t("roles.addedByMember"), t("roles.hidden"), used(0))],
      ["Interpreter", line(t("roles.addedBy", { name: "Sam Okafor" }), used(2))],
    ]);

    // Another device adds Phone support to the note: its count follows.
    await device.sync([entryMember(call.id, "phoneSupport", { name: "Rosa Lind" })]);
    await device.settle();
    await expect
      .poll(() => listed()[2])
      .toEqual([roleText("phoneSupport", undefined), line(builtIn, used(1))]);
  });

  test("a reader sees the roles with no controls", async () => {
    await open("viewer");
    await found(LIST);
    expect(listed()).toHaveLength(5);
    expect(LIST()?.querySelectorAll("button, a, input, select")).toHaveLength(0);
  });
});
