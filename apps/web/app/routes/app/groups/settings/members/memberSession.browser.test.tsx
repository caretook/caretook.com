import type { DeviceRoute } from "../../../../../../test/device";

import { common } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { OTHER_USER, sessionOf, switchableUser, switchSession } from "../../../settings/account/sessionWorld";
import { apiCalls, refusal } from "../../../../../../test/api";
import { renderWithDevice } from "../../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../../test/fixtures";
import * as settingsLayout from "../layout/route";
import * as members from "./route";

// The Members page's roles, details, removing and leaving when the cookie is
// someone else's and this tab still shows the first person (they signed in
// from another tab): nothing is read or changed as them, nothing claims it
// was, and what was typed stays. (Invites and links: inviteSession.)

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: settingsLayout, children: [{ path: `${BASE}/members`, module: members }] },
  { path: "/sign-in", module: { default: () => <p>Sign in</p> } },
  { path: "/app", module: { default: () => <p>Home</p> } },
];
const MEMBERS = `/app/groups/${TEST_GROUP.id}/settings/members`;

const DEV = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c31", name: "Dev Caretaker" });
const DEV_MEMBERSHIP = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c32";
// The next person is in the group too: their own calls would be let through.
const OTHER_MEMBERSHIP = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c33";
const FIXTURES = [
  DEV,
  fx.member({ id: DEV_MEMBERSHIP, userId: DEV.id, role: "caretaker" }),
  fx.user({ id: OTHER_USER.id, name: OTHER_USER.name }),
  fx.member({ id: OTHER_MEMBERSHIP, userId: OTHER_USER.id, role: "caretaker" }),
];
const TYPED = "Daughter, typed by the first person";

type Api = Record<string, (input: unknown) => unknown>;
const ANSWERS: Api = {
  // The device has its settings already, so no load waits for them (a refused one goes to sign-in).
  "me.get": () => ({ id: TEST_USER.id, avatar: { color: null, icon: null } }),
  "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
  "careGroup.memberStatuses": () => [],
  "invite.listForGroup": () => [],
  "invite.listLinks": () => [],
  "invite.options": () => ({
    emailInvites: true,
    linkInvites: true,
    link: { defaultDays: 7, maxDays: 30, maxUses: 50 },
  }),
  "joinRequest.list": () => [],
  "me.contactNotices": () => [],
  "careGroup.changeRole": () => null,
  "careGroup.updateMemberDetails": () => null,
  "careGroup.removeMember": () => null,
};
const READS = ["careGroup.recipient", "careGroup.memberStatuses", "me.contactNotices"];

const role = () => page.getByRole("combobox", { name: "Role for Dev Caretaker" });
const relationship = () => page.getByRole("textbox", { name: /^How you're related to/ });
const confirm = (name: string) =>
  userEvent.click(page.getByRole("dialog").getByRole("button", { name, exact: true }));

type Change = {
  what: string;
  call: string;
  prepare?: () => Promise<void>;
  send: () => Promise<void>;
  kept?: () => Promise<void>;
  /** The one change that runs every way `failedSaveFor` answers, which every change's failure goes through. */
  every?: true;
};
const LEAVE: Change = {
  what: "leaving",
  call: "careGroup.removeMember",
  prepare: () => userEvent.click(page.getByRole("button", { name: "Leave this care group" })),
  send: () => confirm("Leave"),
};
const CHANGES: Change[] = [
  {
    what: "a role",
    call: "careGroup.changeRole",
    send: () => userEvent.selectOptions(role(), "viewer"),
    // Not a thing typed: it shows what's saved.
    kept: () => expect.element(role()).toHaveValue("caretaker"),
  },
  {
    what: "your details",
    every: true,
    call: "careGroup.updateMemberDetails",
    prepare: async () => {
      await userEvent.click(page.getByRole("button", { name: "Edit your details in this group" }));
      await userEvent.fill(relationship(), TYPED);
    },
    send: () =>
      userEvent.click(
        page.getByCss("[data-member-details]").getByRole("button", { name: "Save", exact: true }),
      ),
    kept: () => expect.element(relationship()).toHaveValue(TYPED),
  },
  {
    what: "removing a member",
    call: "careGroup.removeMember",
    prepare: () => userEvent.click(page.getByRole("button", { name: "Remove Dev Caretaker" })),
    send: () => confirm("Remove"),
  },
  {
    ...LEAVE,
    what: "removing the next person themselves",
    prepare: () => userEvent.click(page.getByRole("button", { name: `Remove ${OTHER_USER.name}` })),
    send: () => confirm("Remove"),
  },
  LEAVE,
];

const open = async (api: Api = {}) => {
  const calls = apiCalls();
  const { user, learn } = switchableUser();
  const device = await renderWithDevice({
    route: ROUTES,
    url: MEMBERS,
    api: calls.record({ ...ANSWERS, ...api }),
    user,
    // An owner's load may also wait for settings (the setup redirect).
    role: "admin",
    fixtures: FIXTURES,
    width: 1024,
  });
  await expect.element(role()).toBeVisible();
  const memberships = () =>
    device.query<{ id: string }>("SELECT id, user_id, role, relationship FROM care_group_member ORDER BY id");
  return { device, calls, learn, memberships };
};
/** The page's own link in the settings nav: a load of it again. */
const openAgain = () => userEvent.click(page.getByCss("nav[data-settings-nav] a[href$='/members']"));
const notMine = ({ path }: { path: string }) => path !== "me.get";

describe.each(CHANGES)("$what, the session someone else's", ({ call, prepare, send, kept, every }) => {
  const start = async (api?: Api) => {
    const opened = await open(api);
    await prepare?.();
    return { ...opened, before: await opened.memberships(), loads: opened.calls.calls.length };
  };
  const expectRefused = async ({
    device,
    calls,
    memberships,
    before,
    loads,
  }: Awaited<ReturnType<typeof start>>) => {
    await expect.element(page.getByRole("alert")).toHaveTextContent(common.text.errors.signedOut);
    await device.settle();
    await kept?.();
    // Nothing was made, and nothing read again.
    expect(calls.calls.slice(loads).filter(notMine)).toEqual([]);
    expect(await memberships()).toEqual(before);
    expect(device.location()).toBe(MEMBERS);
  };

  // This tab may have learned of them (a background check) or not.
  test.each(every ? [false, true] : [false])(
    "is never made as them (this tab has learned of them: %s)",
    async (learned) => {
      const opened = await start();
      const { refused } = switchSession();
      if (learned) opened.learn();
      await send();
      await expectRefused(opened);
      expect(refused.filter((path) => path !== "me.get")).toEqual([call]);
    },
  );

  if (!every) return;

  test("with no answer about whose it is, nothing loads again either", async () => {
    const opened = await start();
    switchSession({ answered: 0 });
    opened.learn();
    await send();
    await expectRefused(opened);
  });

  test("refused with the session theirs still, it's the same line", async () => {
    const { memberships, before } = await start({
      [call]: () => refusal("permissions:unauthenticated"),
      "/api/auth/get-session": () => sessionOf(TEST_USER),
    });
    await send();
    await expect.element(page.getByRole("alert")).toHaveTextContent(common.text.errors.signedOut);
    expect(await memberships()).toEqual(before);
  });
});

describe("a load", () => {
  test("reads nothing as them: it goes to sign-in", async () => {
    const { device, calls } = await open();
    const before = READS.map((call) => calls.of(call).length);
    const { refused } = switchSession();
    await openAgain();
    await expect.poll(device.location).toContain("/sign-in");
    expect(READS.map((call) => calls.of(call).length)).toEqual(before);
    expect(refused).toContain("careGroup.recipient");
  });

  // The session may switch between the page's first read and the rest.
  // Each is refused in its own right, not only kept from being sent by the first.
  test("that switches after its first read doesn't read the rest as them", async () => {
    const rest = ["careGroup.memberStatuses", "me.contactNotices"];
    let switching = false;
    let world: ReturnType<typeof switchSession> | undefined;
    const { device, calls } = await open({
      "careGroup.recipient": (input) => {
        if (switching) world ??= switchSession();
        return ANSWERS["careGroup.recipient"]?.(input);
      },
    });
    const before = rest.map((call) => calls.of(call).length);
    switching = true;
    await openAgain();
    await expect.poll(device.location).toContain("/sign-in");
    expect(world?.refused).toEqual(expect.arrayContaining(rest));
    expect(rest.map((call) => calls.of(call).length)).toEqual(before);
  });

  test("once it learns of them, what was typed before isn't in their page", async () => {
    const { learn } = await open();
    await userEvent.click(page.getByRole("button", { name: "Edit your details in this group" }));
    await userEvent.fill(relationship(), TYPED);
    learn();
    // The open sheet covers the nav, so its link is pressed from script.
    document.querySelector<HTMLElement>("nav[data-settings-nav] a[href$='/members']")!.click();
    await expect
      .poll(() => document.querySelector(`li[data-member="${OTHER_USER.id}"]`)?.textContent)
      .toContain("(you)");
    expect(
      [...document.querySelectorAll("input, textarea")]
        .map((el) => el as HTMLInputElement)
        .map(({ value }) => value),
    ).not.toContain(TYPED);
  });

  test.each(["permissions:unauthorized", "careGroupMemberService:notFound"] as const)(
    "with the statuses refused (%s) still shows the members",
    async (code) => {
      const { calls } = await open({ "careGroup.memberStatuses": () => refusal(code) });
      expect(calls.of("careGroup.memberStatuses")).toHaveLength(1);
      await expect.element(page.getByText("Dev Caretaker").first()).toBeVisible();
    },
  );
});

describe("after the server's yes, whoever's copy is open", () => {
  test("leaving waits for the form's user's membership to go, then opens home", async () => {
    const { device, calls } = await open();
    const [mine] = await device.query<{ id: string }>("SELECT id FROM care_group_member WHERE user_id = ?", [
      TEST_USER.id,
    ]);
    await LEAVE.prepare?.();
    Object.assign(device.db, { userId: OTHER_USER.id });
    await LEAVE.send();
    await expect.poll(() => calls.of("careGroup.removeMember")).toHaveLength(1);
    await device.settle();
    expect(device.location()).toBe(MEMBERS);
    await device.unsync([{ table: "care_group_member", id: mine?.id ?? "" }]);
    await expect.poll(device.location).toBe("/app");
  });

  test("removing the next person isn't leaving: the page stays", async () => {
    const { device, calls } = await open();
    await userEvent.click(page.getByRole("button", { name: `Remove ${OTHER_USER.name}` }));
    Object.assign(device.db, { userId: OTHER_USER.id });
    await confirm("Remove");
    await expect.poll(() => calls.of("careGroup.removeMember")).toHaveLength(1);
    await device.unsync([{ table: "care_group_member", id: OTHER_MEMBERSHIP }]);
    await device.settle();
    expect(device.location()).toBe(MEMBERS);
  });
});
