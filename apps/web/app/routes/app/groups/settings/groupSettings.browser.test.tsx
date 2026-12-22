import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { GROUP_ROLES } from "@caretook/data/permissions";
import { describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { EXPORT_OFFLINE } from "~/components/export";
import * as timeline from "~/routes/app/groups/timeline/route";
import * as home from "~/routes/app/home/route";
import { DELETE_GROUP_EXPLAINED } from "./details/DeleteGroupCard";
import * as groupData from "./data/route";
import * as details from "./details/route";
import * as detailsTabs from "./detailsTabs/route";
import * as sharing from "./sharing/route";
import * as settingsIndex from "./index/route";
import * as settingsLayout from "./layout/route";
import * as members from "./members/route";
import { apiCalls, refusal } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { fixClock, waitUntil } from "../../../../../test/found";

// Group settings (app-shell.mjs's and ui.mjs's screen steps; the frame by
// width is settingsFrame.browser.test.tsx's): Details' tabs and Members by role,
// online and offline, the refusals the server sends shown as they are, and
// changes arriving from another device. The server is the
// test's `api` handlers; what the server itself decides is in the
// integration tests, and a role change or removal reaching a second device
// for real stays in app-shell.mjs.

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  { path: "/app", id: "home", module: home },
  { path: "/app/groups/:groupId/timeline", module: timeline },
  {
    path: BASE,
    module: settingsLayout,
    children: [
      { path: BASE, id: "group-settings-index", module: settingsIndex },
      {
        path: BASE,
        id: "details-tabs",
        module: detailsTabs,
        children: [
          { path: `${BASE}/details`, module: details },
          { path: `${BASE}/sharing`, module: sharing },
          { path: `${BASE}/data`, module: groupData },
        ],
      },
      { path: `${BASE}/members`, module: members },
    ],
  },
];
const SETTINGS = `/app/groups/${TEST_GROUP.id}/settings`;
const DETAILS = `${SETTINGS}/details`;
const SHARING = `${SETTINGS}/sharing`;
const DATA = `${SETTINGS}/data`;
const MEMBERS = `${SETTINGS}/members`;

const SAM = fx.person({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a02", name: "Sam Okafor", role: "caretaker" });
const RITA = fx.person({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a03", name: "Rita Okafor", role: "viewer" });

/** What the server answers on any settings page that's online. */
const ONLINE = {
  "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
  "invite.listForGroup": () => [],
  "invite.listLinks": () => [],
  "joinRequest.list": () => [],
  "joinRequest.mine": () => [],
  "me.contactNotices": () => [],
};

const open = ({
  url,
  role = "owner",
  online = true,
  api = {},
}: {
  url: string;
  role?: GroupRole;
  online?: boolean;
  api?: Record<string, (input: unknown) => unknown>;
}) =>
  renderWithDevice({
    route: ROUTES,
    url,
    role,
    fixtures: [SAM, RITA],
    api: online ? { ...ONLINE, ...api } : undefined,
    connected: online,
  });

/** The export card's button. */
const EXPORT_BUTTON = () =>
  page.getByRole("region", { name: "Download this care group's data" }).getByRole("button");
/** The open tab's cards, in order. */
const cards = () =>
  [...document.querySelectorAll<HTMLElement>("main [data-section]")].map((s) => s.dataset.section);
const tabs = () =>
  [...document.querySelectorAll("main nav[aria-label='Details pages'] a")].map((a) => a.textContent?.trim());
const openTab = (name: string) => userEvent.click(page.getByRole("link", { name, exact: true }));
const section = (id: string) => document.querySelector(`main [data-section="${id}"]`);
const controls = (el: Element | null) =>
  el?.querySelectorAll("input:not([type=hidden]), select, button").length;
const saveIn = (id: string) => section(id)!.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const NAME = () => page.getByRole("textbox", { name: "Name" });
const LOCATION_HREF = `/app/groups/${TEST_GROUP.id}/profile/location`;
const locationLink = () =>
  document.querySelector("main [data-location-note] a")?.getAttribute("href") ?? null;

/** A control's description: the text of what `aria-describedby` names. */
const described = (el: Element) =>
  (el.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent?.trim())
    .join(" | ");

describe("Details", () => {
  test("the owner, online: the forms and profile link, a blank name refused unsent, a trimmed rename, the zone as text and the link to Location", async () => {
    const calls = apiCalls();
    await open({
      url: DETAILS,
      api: calls.record({ "careGroup.update": () => null }),
    });
    await expect.element(NAME()).toHaveValue(TEST_GROUP.name);
    expect(tabs()).toEqual(["Group", "Sharing", "Data"]);
    expect(cards()).toEqual(["group-details", "care-recipient", "easy-tiles"]);
    expect(document.querySelector("main [data-profile-note] a")?.getAttribute("href")).toBe(
      `/app/groups/${TEST_GROUP.id}/profile`,
    );
    expect(document.querySelector("[data-needs-connection]")).toBeNull();
    // Every input is labelled: the name is the only one (easy mode's tiles card has its own tests).
    const labels = [...document.querySelectorAll<HTMLInputElement>("main input:not([type=hidden])")]
      .filter((i) => !i.closest("[data-section=easy-tiles]"))
      .map((i) => document.querySelector(`label[for="${i.id}"]`)?.textContent?.trim());
    expect(labels).toEqual(["Name"]);

    // A blank name: the field's error, described and invalid, and nothing is sent.
    await userEvent.clear(NAME());
    await userEvent.type(NAME(), "   ");
    await userEvent.click(saveIn("group-details"));
    await expect.element(NAME()).toHaveAttribute("aria-invalid", "true");
    expect(described(NAME().element())).not.toBe("");
    expect(calls.of("careGroup.update")).toEqual([]);

    // One save through the API, trimmed.
    await userEvent.clear(NAME());
    await userEvent.type(NAME(), "  Moreno Family Care ");
    await userEvent.click(saveIn("group-details"));
    await expect.element(page.getByCss('[data-section="group-details"] [role="status"]')).toBeVisible();
    expect(calls.of("careGroup.update")).toEqual([{ groupId: TEST_GROUP.id, name: "Moreno Family Care" }]);

    // The recipient's time zone is text, with a link to the Location sheet to change it.
    expect(section("care-recipient")?.textContent).toContain("America/Los Angeles");
    expect(document.querySelectorAll("main select")).toHaveLength(0);
    expect(locationLink()).toBe(LOCATION_HREF);

    // The other tabs' cards, under the same heading.
    await openTab("Sharing");
    await expect.poll(cards).toEqual(["file-audience", "details-outside-allowed"]);
    await openTab("Data");
    await expect.poll(cards).toEqual(["export", "delete-group"]);
    await expect.element(page.getByRole("heading", { level: 1 })).toHaveTextContent("Details");
    await expect.element(EXPORT_BUTTON()).toBeEnabled();
  });

  test("Sharing: an admin has who sees new files and not the owners' switch, each default's choices one to a line at 390", async () => {
    await page.viewport(390, 900);
    await open({ url: SHARING, role: "admin" });
    await expect.poll(cards).toEqual(["file-audience"]);
    const groups = page.getByRole("radiogroup").elements();
    expect(groups).toHaveLength(2);
    for (const group of groups) {
      const boxes = [...group.querySelectorAll("label")].map((label) => label.getBoundingClientRect());
      expect(boxes).toHaveLength(3);
      expect(new Set(boxes.map((box) => box.left)).size).toBe(1);
      expect(new Set(boxes.map((box) => box.top)).size).toBe(3);
    }
  });

  test.each(["caretaker", "viewer"] as const)(
    "Sharing isn't a %s's: no tab, and its address opens Group",
    async (role) => {
      const device = await open({ url: SHARING, role });
      await expect.poll(device.location).toBe(DETAILS);
      expect(tabs()).toEqual(["Group", "Data"]);
    },
  );

  test("a caretaker: the group's name is read-only, with no controls; the profile is linked; a synced rename shows without a reload; Download makes one careGroup.export call for this group, saves its answer under the group's name, and says so", async () => {
    // 9:30 PM on the device, already tomorrow in UTC.
    fixClock(new Date(2027, 5, 9, 21, 30));
    const saved: { name: string; blob: Promise<Blob> }[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push({ name: this.download, blob: fetch(this.href).then((r) => r.blob()) });
    });
    onTestFinished(() => click.mockRestore());
    const FILE = {
      format: "caretook-export",
      version: 1,
      exportedAt: "2027-06-10T04:30:00.000Z",
      groups: [],
    };
    const calls = apiCalls();
    const caretaker = await open({
      url: DETAILS,
      role: "caretaker",
      api: calls.record({ "careGroup.export": () => FILE, "account.export": () => FILE }),
    });
    await expect.element(page.getByText(TEST_GROUP.name)).toBeVisible();
    expect(controls(section("group-details"))).toBe(0);
    expect(document.querySelector("main [data-profile-note] a")?.getAttribute("href")).toBe(
      `/app/groups/${TEST_GROUP.id}/profile`,
    );
    // The rename comes back through sync; the read-only view follows it live.
    await caretaker.sync(fx.group({ name: "Familia Peña / Ríos" }));
    await expect.element(page.getByText("Familia Peña / Ríos")).toBeVisible();
    await openTab("Data");
    await expect.poll(cards).toEqual(["export"]);
    await expect.element(EXPORT_BUTTON()).toBeEnabled();
    await userEvent.click(EXPORT_BUTTON());
    await expect.element(page.getByCss('[data-section="export"] [role="status"]')).toBeVisible();
    expect(calls.of("careGroup.export")).toEqual([{ groupId: TEST_GROUP.id }]);
    expect(calls.of("account.export")).toEqual([]);
    expect(saved.map((file) => file.name)).toEqual(["caretook-export-familia-peña-ríos-2027-06-09.json"]);
    const file = await waitUntil(() => saved[0]);
    expect(JSON.parse(await (await file.blob).text())).toEqual(FILE);
  });

  test("a viewer: the time zone is read-only text, with no link to Location, no Delete card and the export button enabled", async () => {
    await open({ url: DETAILS, role: "viewer" });
    await expect.element(page.getByText("America/Los Angeles")).toBeVisible();
    expect(locationLink()).toBeNull();
    expect(document.querySelectorAll("main select")).toHaveLength(0);
    expect(controls(section("group-details"))).toBe(0);
    await openTab("Data");
    await expect.element(EXPORT_BUTTON()).toBeEnabled();
    expect(section("delete-group")).toBeNull();
  });

  test("offline: read-only from the device, with the notice, and nothing to save with; the Delete card has no button", async () => {
    await open({ url: DETAILS, online: false });
    // The page's notice (the export card has its own note).
    await expect
      .element(page.getByCss('main [data-needs-connection]:not([data-section="export"] *)'))
      .toBeVisible();
    expect(section("group-details")?.textContent).toContain(TEST_GROUP.name);
    expect(section("care-recipient")?.textContent).toContain("America/Los Angeles");
    expect(locationLink()).toBeNull();
    expect(document.querySelectorAll("main input, main select, main button, main form")).toHaveLength(0);
    // Owners' Delete card is on Data, with no button.
    await openTab("Data");
    await expect.poll(cards).toEqual(["export", "delete-group"]);
    expect(controls(section("delete-group"))).toBe(0);
    // The one control left is the export card's button, off with its reason.
    const button = page.getByRole("region", { name: "Download this care group's data" }).getByRole("button");
    expect(document.querySelectorAll("main input, main select, main button, main form")).toHaveLength(1);
    await expect.element(button).toBeDisabled();
    await expect.element(button).toHaveAccessibleDescription(EXPORT_OFFLINE);
  });
});

describe("Delete care group", () => {
  // The card's button (the dialog's confirm, later in the page, shares its name).
  const DELETE = () => page.getByRole("button", { name: "Delete care group" }).first();
  const dialog = () => document.querySelector("dialog[open]");
  const confirmButton = () => dialog()!.querySelector<HTMLButtonElement>("[data-form-cancel]")!;
  const typeName = () => page.getByRole("textbox", { name: `Type ${TEST_GROUP.name} to confirm` });

  test("an admin gets no card, and the export button enabled", async () => {
    await open({ url: DATA, role: "admin" });
    await expect.poll(() => section("export")).not.toBeNull();
    expect(section("delete-group")).toBeNull();
    await expect.element(EXPORT_BUTTON()).toBeEnabled();
  });

  test("Delete stays disabled until the name matches; a refusal shows the server's reason; a later yes takes the group from the device, then /app", async () => {
    const calls = apiCalls();
    let accepted = false;
    let device: Awaited<ReturnType<typeof open>> | null = null;
    device = await open({
      url: DATA,
      api: calls.record({
        "careGroup.delete": async () => {
          if (!accepted) return refusal("careGroupService:wrongName");
          // The server deletes it; the device loses it on its next sync.
          const [mine] = await device!.query<{ id: string }>(
            "SELECT id FROM care_group_member WHERE user_id = ?",
            [TEST_USER.id],
          );
          setTimeout(() => void device!.unsync([{ table: "care_group_member", id: mine!.id }]), 100);
          return { groupId: TEST_GROUP.id };
        },
      }),
    });
    await userEvent.click(DELETE());
    await expect.poll(() => dialog()?.querySelector("h2")?.textContent).toContain(TEST_GROUP.name);
    expect(dialog()?.textContent).toContain(DELETE_GROUP_EXPLAINED);
    expect(confirmButton().disabled).toBe(true);
    await userEvent.type(typeName(), TEST_GROUP.name.slice(0, -1));
    expect(confirmButton().disabled).toBe(true);
    await userEvent.click(page.getByRole("button", { name: "Cancel" }));
    await expect.poll(dialog).toBeNull();
    expect(calls.of("careGroup.delete")).toEqual([]);

    await userEvent.click(DELETE());
    await userEvent.type(typeName(), ` ${TEST_GROUP.name.toLowerCase()} `);
    await expect.poll(() => confirmButton().disabled).toBe(false);
    await userEvent.click(confirmButton());
    await expect
      .poll(() => calls.of("careGroup.delete"))
      .toEqual([{ groupId: TEST_GROUP.id, confirmName: ` ${TEST_GROUP.name.toLowerCase()} ` }]);
    await expect
      .poll(() => section("delete-group")?.querySelector('[role="alert"]')?.textContent)
      .toBeTruthy();

    // The server then says yes: the group goes from the device, then /app.
    accepted = true;
    await userEvent.click(DELETE());
    await userEvent.type(typeName(), TEST_GROUP.name);
    await expect.poll(() => confirmButton().disabled).toBe(false);
    await userEvent.click(confirmButton());
    await expect.poll(device.location).toBe("/app");
    await expect.element(page.getByRole("heading", { level: 1, name: "Your care groups" })).toBeVisible();
    expect(document.querySelector("[data-group-choice]")).toBeNull();
  });
});

describe("Members", () => {
  /** The list as shown: "name:role", "*" on a role menu, then the row's button. */
  const listed = () =>
    [...document.querySelectorAll("main [data-section='members'] li[data-member]")]
      .map((li) => {
        const select = li.querySelector("select");
        const role = select
          ? `${select.selectedOptions[0]?.textContent?.trim()}*`
          : li.querySelector("[data-role]")?.textContent?.trim();
        const button = li.querySelector("button:not([data-edit-details])")?.textContent?.trim();
        return `${li.querySelector("p")?.textContent?.trim()}:${role}${button ? `:${button}` : ""}`;
      })
      .join(",");
  const row = (name: string) =>
    [...document.querySelectorAll("main li[data-member]")].find((li) =>
      li.querySelector("p")?.textContent?.includes(name),
    )!;
  const alertOn = (name: string) => row(name)?.querySelector('[role="alert"]')?.textContent?.trim() ?? "";
  const ready = () => expect.poll(() => document.querySelectorAll("main li[data-member]").length).toBe(3);
  /** The link above the list opens every role; closing returns focus to it. */
  const expectRoleGuide = async () => {
    const link = page.getByRole("button", { name: "What can each role do?" });
    await userEvent.click(link);
    const dialog = page.getByRole("dialog", { name: "What can each role do?" });
    await expect.element(dialog).toBeVisible();
    for (const known of GROUP_ROLES) {
      await expect.element(dialog.getByText(known.label, { exact: true })).toBeVisible();
      await expect.element(dialog.getByText(known.description, { exact: true })).toBeVisible();
    }
    await userEvent.click(dialog.getByRole("button", { name: "Done" }));
    await expect
      .poll(() => document.querySelector("dialog[data-role-guide]")?.hasAttribute("open"))
      .toBe(false);
    await expect.element(link).toHaveFocus();
  };

  test("the owner, online: everyone by role and a role menu each, the easy roles grouped, the role guide, a refused self-demotion and Leave, a role change, a removal", async () => {
    const calls = apiCalls();
    const device = await open({
      url: MEMBERS,
      api: calls.record({
        // The only owner can't demote or remove themselves; anyone else can be changed.
        "careGroup.changeRole": (input) =>
          (input as { userId: string }).userId === TEST_USER.id
            ? refusal("careGroupMemberService:lastOwner")
            : null,
        "careGroup.removeMember": (input) =>
          (input as { userId: string }).userId === TEST_USER.id
            ? refusal("careGroupMemberService:lastOwner")
            : null,
      }),
    });
    await ready();
    expect(
      [...document.querySelectorAll<HTMLElement>("main [data-section]")].map((s) => s.dataset.section),
    ).toEqual(["members"]);
    expect(listed()).toBe(
      "Alex Moreno (you):Owner*:Leave,Sam Okafor:Caretaker*:Remove,Rita Okafor:Viewer*:Remove",
    );
    const list = section("members")!;
    expect(
      [...list.querySelectorAll("li[data-member] > div > span[aria-hidden]")].map((a) =>
        a.textContent?.trim(),
      ),
    ).toEqual(["AM", "SO", "RO"]);
    expect([...(row("Rita").querySelector("select")?.options ?? [])].map((o) => o.value)).toEqual([
      "owner",
      "admin",
      "caretaker",
      "viewer",
      "easy_helper",
      "easy_viewer",
    ]);
    expect(
      [...list.querySelectorAll("li[data-member] select, li[data-member] button")].map((el) =>
        el.getAttribute("aria-label"),
      ),
    ).toEqual([
      "Role for Alex Moreno",
      "Edit your details in this group",
      "Leave this care group",
      "Role for Sam Okafor",
      "Edit Sam Okafor's details",
      "Remove Sam Okafor",
      "Role for Rita Okafor",
      "Edit Rita Okafor's details",
      "Remove Rita Okafor",
    ]);
    // Sign-in emails never show (only shared contact details do).
    expect(list.textContent).not.toContain("@example.com");

    // The role menu groups the easy roles under Easier to use, with no per-option descriptions.
    const select = row("Rita").querySelector("select")!;
    const groups = [...select.querySelectorAll("optgroup")].map((g) => [
      g.label,
      [...g.querySelectorAll("option")].map((o) => o.textContent),
    ]);
    expect(groups).toEqual([
      ["Regular roles", ["Owner", "Admin", "Caretaker", "Viewer"]],
      ["Easier to use", ["Easy helper", "Easy viewer"]],
    ]);
    // Phones don't show an option's title: "What can each role do?" explains them instead.
    expect([...select.options].map((o) => o.title).filter(Boolean)).toEqual([]);
    await expectRoleGuide();

    // Demoting themselves shows the server's reason and the menu goes back.
    await userEvent.selectOptions(page.getByRole("combobox", { name: "Role for Alex Moreno" }), "viewer");
    await expect.poll(() => alertOn("Alex Moreno")).not.toBe("");
    await expect.element(page.getByRole("combobox", { name: "Role for Alex Moreno" })).toHaveValue("owner");

    // Changing another's role: it's sent, shows at once, and the synced change stays.
    await userEvent.selectOptions(page.getByRole("combobox", { name: "Role for Sam Okafor" }), "admin");
    await expect
      .poll(() => calls.of("careGroup.changeRole"))
      .toContainEqual({ groupId: TEST_GROUP.id, userId: SAM.id, role: "admin" });
    await expect.element(page.getByRole("combobox", { name: "Role for Sam Okafor" })).toHaveValue("admin");
    const membership = SAM.with![0]!;
    await device.sync(fx.member({ id: membership.id, userId: SAM.id, role: "admin" }));
    await device.settle();
    expect(listed()).toBe(
      "Alex Moreno (you):Owner*:Leave,Sam Okafor:Admin*:Remove,Rita Okafor:Viewer*:Remove",
    );

    // Removing a member: the confirm names them, Cancel sends nothing; Remove sends it, and the row goes when the sync does.
    const dialog = () => document.querySelector("dialog[open]");
    await userEvent.click(page.getByRole("button", { name: "Remove Sam Okafor" }));
    await expect.poll(() => dialog()?.querySelector("h2")?.textContent).toContain("Sam Okafor");
    await userEvent.click(page.getByRole("button", { name: "Cancel" }));
    await expect.poll(dialog).toBeNull();
    expect(calls.of("careGroup.removeMember")).toEqual([]);
    await userEvent.click(page.getByRole("button", { name: "Remove Sam Okafor" }));
    await userEvent.click(page.getByRole("button", { name: "Remove", exact: true }));
    await expect
      .poll(() => calls.of("careGroup.removeMember"))
      .toEqual([{ groupId: TEST_GROUP.id, userId: SAM.id }]);
    await device.unsync([membership]);
    await expect.poll(listed).toBe("Alex Moreno (you):Owner*:Leave,Rita Okafor:Viewer*:Remove");

    // Leaving asks first, Cancel sends nothing, and a refusal keeps them here.
    await userEvent.click(page.getByRole("button", { name: "Leave this care group" }));
    await expect.poll(() => dialog()?.querySelector("h2")).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Cancel" }));
    await expect.poll(dialog).toBeNull();
    expect(calls.of("careGroup.removeMember")).toHaveLength(1);
    await userEvent.click(page.getByRole("button", { name: "Leave this care group" }));
    await expect.poll(dialog).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Leave", exact: true }));
    await expect
      .poll(() => calls.of("careGroup.removeMember"))
      .toContainEqual({ groupId: TEST_GROUP.id, userId: TEST_USER.id });
    await expect.poll(() => alertOn("Alex Moreno")).not.toBe("");
    expect(device.location()).toBe(MEMBERS);
  });

  test("What can each role do? (B-677): admins get the link above the list, opening every role; closing returns focus", async () => {
    const device = await open({ url: MEMBERS, role: "admin" });
    await ready();
    await expectRoleGuide();
    await device.screen.unmount();
  });

  test("What can each role do? isn't offered offline", async () => {
    await open({ url: MEMBERS, role: "owner", online: false });
    await ready();
    expect(document.querySelector("[data-role-help]")).toBeNull();
  });

  const EASY_HELPER_DESCRIPTION = GROUP_ROLES.find((r) => r.name === "easy_helper")?.description ?? "";

  test("a member with an easy role reads as Easy helper: a menu for the owner, plain text for a caretaker", async () => {
    const helper = fx.person({
      id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a04",
      name: "June Park",
      role: "easy_helper",
    });
    for (const [role, expected] of [
      ["owner", "Easy helper*"],
      ["caretaker", "Easy helper"],
    ] as const) {
      const device = await renderWithDevice({
        route: ROUTES,
        url: MEMBERS,
        role,
        fixtures: [SAM, RITA, helper],
        api: ONLINE,
      });
      await expect.poll(() => document.querySelectorAll("main li[data-member]").length).toBe(4);
      expect(listed().split(",").at(-1)).toMatch(new RegExp(`^June Park:${expected.replace("*", "\\*")}`));
      // The description stays with the managers' menu: never on the member's row.
      expect(row("June Park").textContent).not.toContain(EASY_HELPER_DESCRIPTION);
      await device.screen.unmount();
    }
  });

  test("a caretaker: everyone and their roles, no role menus or role guide, Leave on their own row only; made an admin on another device: role menus and Remove arrive without a reload, nothing on the owner's row, no Owner offered; a forged Owner gets the server's reason", async () => {
    const owner = fx.person({
      id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a04",
      name: "Olga Moreno",
      role: "owner",
    });
    const device = await renderWithDevice({
      route: ROUTES,
      url: MEMBERS,
      role: "caretaker",
      fixtures: [owner, RITA],
      api: { ...ONLINE, "careGroup.changeRole": () => refusal("careGroupMemberService:ownerOnly") },
    });
    await ready();
    expect(listed()).toBe("Olga Moreno:Owner,Alex Moreno (you):Caretaker:Leave,Rita Okafor:Viewer");
    // The role guide isn't offered to a caretaker.
    expect(document.querySelector("[data-role-help]")).toBeNull();
    const [mine] = await device.query<{ id: string }>("SELECT id FROM care_group_member WHERE user_id = ?", [
      TEST_USER.id,
    ]);
    await device.sync(fx.member({ id: mine!.id, userId: TEST_USER.id, role: "admin" }));
    await expect
      .poll(listed)
      .toBe("Olga Moreno:Owner,Alex Moreno (you):Admin*:Leave,Rita Okafor:Viewer*:Remove");
    const rita = row("Rita").querySelector("select")!;
    expect([...rita.options].map((o) => o.value)).toEqual([
      "admin",
      "caretaker",
      "viewer",
      "easy_helper",
      "easy_viewer",
    ]);

    // A forged request (an Owner option added by hand) gets the owner-only message, and the menu goes back.
    rita.append(Object.assign(document.createElement("option"), { value: "owner", textContent: "Owner" }));
    await userEvent.selectOptions(rita, "owner");
    await expect.poll(() => alertOn("Rita")).not.toBe("");
    await expect.poll(() => rita.value).toBe("viewer");
  });

  test("a viewer: the only control is Leave; leaving asks, then lands on /app with no care group and no removed-member notice once the membership syncs away", async () => {
    let device: Awaited<ReturnType<typeof open>> | null = null;
    const calls = apiCalls();
    device = await open({
      url: MEMBERS,
      role: "viewer",
      api: calls.record({
        "careGroup.removeMember": async () => {
          // The server removes it; the device loses it on its next sync.
          const [mine] = await device!.query<{ id: string }>(
            "SELECT id FROM care_group_member WHERE user_id = ?",
            [TEST_USER.id],
          );
          setTimeout(() => void device!.unsync([{ table: "care_group_member", id: mine!.id }]), 100);
          return null;
        },
      }),
    });
    await ready();
    expect(listed()).toBe("Sam Okafor:Caretaker,Alex Moreno (you):Viewer:Leave,Rita Okafor:Viewer");
    const live = [...document.querySelectorAll("main input, main select, main button")].filter(
      (el) => !el.closest("dialog:not([open])") && !el.closest("[data-edit-details]"),
    );
    expect(live.map((el) => el.textContent?.trim())).toEqual(["Leave"]);

    await userEvent.click(page.getByRole("button", { name: "Leave this care group" }));
    await userEvent.click(page.getByRole("button", { name: "Leave", exact: true }));
    await expect.poll(device.location).toBe("/app");
    await expect.element(page.getByRole("heading", { level: 1, name: "Your care groups" })).toBeVisible();
    expect(document.querySelector("[data-group-choice]")).toBeNull();
    expect(document.querySelector("[data-lost-group]")).toBeNull();
  });

  test("demoted to viewer on another device: the timeline's writer controls go without a reload", async () => {
    const device = await renderWithDevice({
      route: ROUTES,
      url: `/app/groups/${TEST_GROUP.id}/timeline`,
      role: "caretaker",
      fixtures: [fx.symptom({ name: "Sore knee" })],
    });
    await expect.element(page.getByRole("button", { name: "Add to Today" })).toBeVisible();
    const [mine] = await device.query<{ id: string }>("SELECT id FROM care_group_member WHERE user_id = ?", [
      TEST_USER.id,
    ]);
    await device.sync(fx.member({ id: mine!.id, userId: TEST_USER.id, role: "viewer" }));
    await device.settle();
    await expect.element(page.getByRole("button", { name: /^Add to / })).not.toBeInTheDocument();
    expect(document.querySelectorAll('main ol [aria-label^="Edit "]')).toHaveLength(0);
    // The row's ⋯ stays (Copy link is anyone's), its writer items gone.
    await userEvent.click(page.getByRole("button", { name: /^Actions for symptom/ }));
    await expect
      .poll(() => [...document.querySelectorAll("[role=menuitem]")].map((m) => m.textContent?.trim()))
      .toEqual(["Copy link"]);
    await userEvent.keyboard("{Escape}");
  });
});
