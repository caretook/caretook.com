import type { Device, DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { common, entryMembers, groupSettings } from "@caretook/data/i18n";
import { builtInRoleRowId, groupRoleId } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as settingsLayout from "./layout/route";
import * as rolesPage from "./roles/route";
import { renderWithDevice } from "../../../../../test/device";
import { groupRole, TEST_GROUP } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { textOf } from "~/lib/i18n/text";
import { roleText } from "~/lib/timeline/entryMembersText";

// The Roles page's controls: owners and admins hide a role (Undo in the
// toast puts it back) and show it, and rename the group's own with the New
// role form, filled in, which says why a name is refused; writers only add
// one with + New role; readers get no controls. The writes' rules are
// customRoleWrites.sync.browser.test.tsx's; this is the screen. Every name is
// made up.

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: settingsLayout, children: [{ path: `${BASE}/roles`, module: rolesPage }] },
];
const ROLES = `/app/groups/${TEST_GROUP.id}/settings/roles`;

const t = textOf(groupSettings);
const people = textOf(entryMembers);
const UNDO = textOf(common)("kit.undo");
const DRIVER = roleText("driver", undefined);
const DRIVER_ROW = builtInRoleRowId(TEST_GROUP.id, "driver");
const interpreter = groupRole("Interpreter");
const cook = groupRole("Cook");

const open = (role: GroupRole) =>
  renderWithDevice({ route: ROUTES, url: ROLES, role, fixtures: [interpreter, cook] });

const ROW = (id: string) => document.querySelector<HTMLElement>(`main [data-role-row="${id}"]`);
const nameOf = (id: string) => ROW(id)?.querySelector("[data-role-name]")?.textContent?.trim();
const factsOf = (id: string) => ROW(id)?.querySelector("[data-role-facts]")?.textContent ?? "";
const hiddenIn = async (device: Device, id: string) =>
  (await device.query<{ hidden: number }>("SELECT hidden FROM group_role WHERE id = ?", [id]))[0]?.hidden ??
  0;
const nameIn = async (device: Device, id: string) =>
  (await device.query<{ name: string }>("SELECT name FROM group_role WHERE id = ?", [id]))[0]?.name;
const button = (name: string) => page.getByRole("button", { name, exact: true });
const nameField = () => page.getByRole("textbox", { name: people("sheet.newRole.name") });

describe.each<GroupRole>(["owner", "admin"])("an %s", (role) => {
  test("hides Driver, Undo puts it back, then hides and shows it", async () => {
    const device = await open(role);
    await found(() => ROW(DRIVER_ROW));
    // Built-ins can't be renamed.
    expect(ROW(DRIVER_ROW)?.querySelector("[data-role-rename]")).toBeNull();

    await userEvent.click(button(t("roles.hide", { name: DRIVER })));
    await expect.poll(() => hiddenIn(device, DRIVER_ROW)).toBe(1);
    await device.settle();
    await expect.poll(() => factsOf(DRIVER_ROW)).toContain(t("roles.hidden"));
    const toast = page.getByRole("alertdialog", { name: t("roles.hiddenToast", { name: DRIVER }) });
    await userEvent.click(toast.getByRole("button", { name: UNDO }));
    await expect.poll(() => hiddenIn(device, DRIVER_ROW)).toBe(0);
    await device.settle();
    await expect.poll(() => factsOf(DRIVER_ROW)).not.toContain(t("roles.hidden"));

    await userEvent.click(button(t("roles.hide", { name: DRIVER })));
    await expect.poll(() => hiddenIn(device, DRIVER_ROW)).toBe(1);
    await device.settle();
    const show = button(t("roles.show", { name: DRIVER }));
    await expect.element(show).toBeVisible();
    // Focus stays on the button it became.
    expect(document.activeElement).toBe(show.element());
    await userEvent.click(show);
    await expect.poll(() => hiddenIn(device, DRIVER_ROW)).toBe(0);
    await device.settle();
    await expect.poll(() => factsOf(DRIVER_ROW)).not.toContain(t("roles.hidden"));
  });

  test("renames one of the group's own roles, and is refused a name another role has", async () => {
    const device = await open(role);
    await found(() => ROW(interpreter.id));
    await userEvent.click(button(t("roles.rename", { name: "Interpreter" })));
    await expect.element(nameField()).toHaveValue("Interpreter");

    // Another role's name, in other case and spacing: refused, nothing written.
    await userEvent.fill(nameField(), "  COOK ");
    await userEvent.click(button(t("roles.save")));
    await expect.element(nameField()).toHaveAttribute("aria-invalid", "true");
    expect(await nameIn(device, interpreter.id)).toBe("Interpreter");
    // A built-in's label is refused too.
    await userEvent.fill(nameField(), DRIVER);
    await userEvent.click(button(t("roles.save")));
    await expect.element(nameField()).toHaveAttribute("aria-invalid", "true");
    expect(await nameIn(device, interpreter.id)).toBe("Interpreter");

    await userEvent.fill(nameField(), "Sign interpreter");
    await userEvent.click(button(t("roles.save")));
    await expect.poll(() => nameIn(device, interpreter.id)).toBe("Sign interpreter");
    await device.settle();
    await expect.poll(() => nameOf(interpreter.id)).toBe("Sign interpreter");
    // Back on the row, focus on its Rename.
    await expect.poll(() => document.activeElement?.getAttribute("data-role-rename")).toBe(interpreter.id);
  });
});

test("a writer sees only + New role, and adds one", async () => {
  const device = await open("caretaker");
  await found(() => ROW(interpreter.id));
  expect(document.querySelectorAll("main [data-role-row] button")).toHaveLength(0);

  await userEvent.click(button(people("sheet.newRole.button")));
  await expect.element(nameField()).toHaveValue("");
  // A built-in's label isn't a new role.
  await userEvent.fill(nameField(), DRIVER);
  await userEvent.click(button(people("sheet.newRole.add")));
  await expect.element(page.getByText(t("roles.builtInName"))).toBeVisible();

  await userEvent.fill(nameField(), "Night sitter");
  await userEvent.click(button(people("sheet.newRole.add")));
  const id = groupRoleId(TEST_GROUP.id, "Night sitter");
  await expect.poll(() => nameIn(device, id)).toBe("Night sitter");
  await device.settle();
  await expect.poll(() => nameOf(id)).toBe("Night sitter");
  await expect.element(button(people("sheet.newRole.button"))).toHaveFocus();
});

test("a reader sees no controls and no + New role", async () => {
  await open("viewer");
  await found(() => ROW(interpreter.id));
  expect(document.querySelectorAll("main [data-role-row] button, main [data-new-role-button]")).toHaveLength(
    0,
  );
});
