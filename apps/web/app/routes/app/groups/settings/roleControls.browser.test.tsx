import { renderWithDevice } from "../../../../../test/device";
import type { DeviceRoute, Device } from "../../../../../test/device";
import { afterEach, expect, test, describe } from "vitest";
import { applyLanguage } from "~/lib/i18n/language";
import * as catalogTabs from "./catalogTabs/route";
import * as groupData from "./data/route";
import * as details from "./details/route";
import * as detailsTabs from "./detailsTabs/route";
import * as settingsLayout from "./layout/route";
import { TEST_GROUP, entryMember, entryNeed, fx, groupRole } from "../../../../../test/fixtures";
import type { GroupRole } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { customRole } from "@caretook/data/domain";
import { groupSettings, common, entryMembers } from "@caretook/data/i18n";
import { builtInRoleRowId, groupRoleId } from "@caretook/data/schema";
import { page, userEvent } from "vitest/browser";
import * as settingsIndex from "./index/route";
import * as rolesPage from "./roles/route";
import * as tagsPage from "./tags/route";
import { textOf } from "~/lib/i18n/text";
import { roleText } from "~/lib/timeline/entryMembersText";

describe("settings spanish", () => {
  // Group settings Details in Spanish: the page's title and tab title, the list beside it, each card's words,
  // and the sentence with a link in it.

  const BASE = "/app/groups/:groupId/settings";
  const ROUTES: DeviceRoute[] = [
    {
      path: BASE,
      module: settingsLayout,
      children: [
        {
          path: BASE,
          id: "details-tabs",
          module: detailsTabs,
          children: [
            { path: `${BASE}/details`, module: details },
            { path: `${BASE}/data`, module: groupData },
          ],
        },
      ],
    },
  ];
  const DETAILS = `/app/groups/${TEST_GROUP.id}/settings/details`;

  const ONLINE = {
    "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
  };

  afterEach(() => applyLanguage("en"));

  test("Details, its title and the list beside it are in Spanish", async () => {
    await applyLanguage("es");
    await renderWithDevice({ route: ROUTES, url: DETAILS, role: "owner", api: ONLINE });
    const heading = await found(() => document.querySelector("main h1"));
    expect(heading.textContent).toBe("Detalles");
    expect(details.meta()[0]?.title).toBe("Grupo · Detalles · Caretook");

    const note = await found(() => document.querySelector("[data-profile-note]"));
    expect(note.querySelector("a")?.textContent).toMatch(/^el perfil de /);
    expect(document.querySelector("[data-section=easy-tiles]")?.textContent).toContain(
      "Botones del modo fácil",
    );
    expect(document.querySelector("nav")?.textContent).toContain("Acciones recientes");
    await userEvent.click(page.getByRole("link", { name: "Datos", exact: true }));
    const remove = await found(() => document.querySelector("[data-section=delete-group]"));
    expect(remove.textContent).toContain("Eliminar el grupo de cuidado");
  });
});

describe("role settings", () => {
  // The Roles page in group settings: Going, Driver and Phone support, then the
  // group's own roles A to Z, each with "Built in" or who added it, "Archived"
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
        {
          path: BASE,
          id: "catalog-tabs",
          module: catalogTabs,
          children: [
            { path: `${BASE}/tags`, module: tagsPage },
            { path: `${BASE}/roles`, module: rolesPage },
          ],
        },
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
  const call = fx.event();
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
    test("the settings list's Tags, symptoms & roles row, then its Event roles tab, opens the page, listing each role with where it came from, whether it's hidden and how often it's used, live", async () => {
      const device = await open("owner", SETTINGS);
      await userEvent.click(await found(() => document.querySelector('[data-settings-item="tags"]')));
      await userEvent.click(page.getByRole("link", { name: t("roles.title"), exact: true }));
      await expect.poll(device.location).toBe(ROLES);
      await expect
        .element(page.getByRole("heading", { level: 1, name: t("pages.tags.label") }))
        .toBeVisible();
      expect(document.querySelector("main")?.textContent).toContain(t("roles.about"));
      await found(LIST);
      const builtIn = t("roles.builtIn");
      expect(listed()).toEqual([
        [roleText("going", undefined), line(builtIn, used(1))],
        [roleText("driver", undefined), line(builtIn, t("roles.archived"), used(1))],
        [roleText("phoneSupport", undefined), line(builtIn, used(0))],
        ["Cook", line(t("roles.addedByMember"), t("roles.archived"), used(0))],
        ["Interpreter", line(t("roles.addedBy", { name: "Sam Okafor" }), used(2))],
      ]);

      // Another device adds Phone support to the other event: its count follows.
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
});

describe("role settings controls", () => {
  // The Roles page's controls: owners and admins archive a role (Undo in the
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
    test("archives Driver, Undo puts it back, then archives and unarchives it; renames one of the group's own roles, refused a name another role has", async () => {
      const device = await open(role);
      await found(() => ROW(DRIVER_ROW));
      // Built-ins can't be renamed.
      expect(ROW(DRIVER_ROW)?.querySelector("[data-role-rename]")).toBeNull();

      await userEvent.click(button(t("roles.archive", { name: DRIVER })));
      await expect.poll(() => hiddenIn(device, DRIVER_ROW)).toBe(1);
      await device.settle();
      await expect.poll(() => factsOf(DRIVER_ROW)).toContain(t("roles.archived"));
      const toast = page.getByRole("alertdialog", { name: t("roles.archivedToast", { name: DRIVER }) });
      await userEvent.click(toast.getByRole("button", { name: UNDO }));
      await expect.poll(() => hiddenIn(device, DRIVER_ROW)).toBe(0);
      await device.settle();
      await expect.poll(() => factsOf(DRIVER_ROW)).not.toContain(t("roles.archived"));

      await userEvent.click(button(t("roles.archive", { name: DRIVER })));
      await expect.poll(() => hiddenIn(device, DRIVER_ROW)).toBe(1);
      await device.settle();
      const show = button(t("roles.unarchive", { name: DRIVER }));
      await expect.element(show).toBeVisible();
      await expect.element(toast).toBeVisible();
      // Focus stays on the button it became.
      expect(document.activeElement).toBe(show.element());
      await userEvent.click(show);
      await expect.poll(() => hiddenIn(device, DRIVER_ROW)).toBe(0);
      await device.settle();
      await expect.poll(() => factsOf(DRIVER_ROW)).not.toContain(t("roles.archived"));
      // Back already, so its Undo goes.
      await expect.element(toast).not.toBeInTheDocument();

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
    expect(
      document.querySelectorAll("main [data-role-row] button, main [data-new-role-button]"),
    ).toHaveLength(0);
  });
});
