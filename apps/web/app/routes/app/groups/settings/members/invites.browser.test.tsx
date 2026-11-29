import type { DeviceRoute } from "../../../../../../test/device";
import type { GroupRole } from "../../../../../../test/fixtures";

import { GROUP_ROLES } from "@caretook/data/permissions";
import { ATTESTATION_TEXT } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { useNavigate, useRevalidator } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { apiCalls, refusal } from "../../../../../../test/api";
import { renderWithDevice } from "../../../../../../test/device";
import { getByCss } from "../../../../../../test/locators";
import { TEST_GROUP } from "../../../../../../test/fixtures";
import * as settingsLayout from "../layout/route";
import { INVITES_UNAVAILABLE } from "./linkRules";
import * as members from "./route";
import { labelled } from "../../../../../../test/required";

// The Members page's invite controls (invites.mjs's screen steps 5, 7, 8 and
// 9, on the test device): the Invite by email sheet (the roles offered, the
// call it makes, a refusal, offline and switched off), the Pending list (each
// invite's role, sender and expiry, Resend, Revoke after a confirm) and who
// sees any of it. What the server does with a sent invite (the email, the
// link, the attestation recorded, who may invite) is
// packages/api/src/invites.int.test.ts's; the real send, mail and sign-up
// are invites.mjs's step 5, and its step 9 keeps the API's 403s.

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  {
    path: BASE,
    module: settingsLayout,
    children: [{ path: `${BASE}/members`, module: members }],
  },
];
const MEMBERS = `/app/groups/${TEST_GROUP.id}/settings/members`;

const sentBy = { userId: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a09", name: "Sam Okafor" };
const invite = (over: Record<string, unknown> = {}) => ({
  id: "inv-1",
  email: "avery.invited@example.com",
  role: "caretaker",
  status: "pending",
  state: "usable",
  expiresAt: "2026-11-27T20:00:00Z",
  respondedAt: null,
  sentBy,
  ...over,
});

type Api = Record<string, (input: unknown) => unknown>;
const ONLINE: Api = {
  "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
  "invite.listForGroup": () => [],
  "invite.listLinks": () => [],
  "joinRequest.list": () => [],
  "joinRequest.mine": () => [],
  "me.contact": () => null,
};

const INVITE_OPTIONS = {
  emailInvites: true,
  linkInvites: true,
  link: { defaultDays: 7, maxDays: 30, maxUses: 50 },
};

const open = ({
  role = "owner",
  online = true,
  api = {},
  url = MEMBERS,
  routes = ROUTES,
}: {
  role?: GroupRole;
  online?: boolean;
  api?: Api;
  url?: string;
  routes?: DeviceRoute[];
} = {}) =>
  renderWithDevice({
    route: routes,
    url,
    role,
    api: online ? { ...ONLINE, ...api } : undefined,
  });

const inviteButton = () => page.getByRole("button", { name: "Invite by email" });
const sheet = () => document.querySelector<HTMLElement>("[data-invite-sheet]");
const row = (id = "inv-1") =>
  document.querySelector<HTMLElement>(`[data-pending-invites] li[data-invite="${id}"]`);

describe("the Invite by email sheet", () => {
  test("opens with an email, a role and the inviter's confirmation, and offers an owner every role", async () => {
    await open();
    await userEvent.click(inviteButton());
    await expect.element(page.getByRole("button", { name: "Send invitation" })).toBeVisible();
    await expect.element(page.getByLabelText(labelled("Email"))).toHaveValue("");
    const roles = [...sheet()!.querySelectorAll<HTMLOptionElement>('select[name="role"] option')];
    expect(roles.map((o) => o.value)).toEqual([
      "owner",
      "admin",
      "caretaker",
      "viewer",
      "easy_helper",
      "easy_viewer",
    ]);
    await expect
      .poll(() => sheet()?.querySelector<HTMLSelectElement>('select[name="role"]')?.value)
      .toBe("caretaker");
    await expect.element(page.getByLabelText(labelled(ATTESTATION_TEXT))).not.toBeChecked();
  });

  test("an admin can't offer the owner role", async () => {
    await open({ role: "admin" });
    await userEvent.click(inviteButton());
    const roles = [...sheet()!.querySelectorAll<HTMLOptionElement>('select[name="role"] option')];
    expect(roles.map((o) => o.value)).toEqual(["admin", "caretaker", "viewer", "easy_helper", "easy_viewer"]);
  });

  test("groups the roles, the easy ones under Easier to use, and describes the one chosen", async () => {
    await open();
    await userEvent.click(inviteButton());
    const groups = [...sheet()!.querySelectorAll<HTMLOptGroupElement>('select[name="role"] optgroup')];
    expect(groups.map((g) => [g.label, [...g.querySelectorAll("option")].map((o) => o.textContent)])).toEqual(
      [
        ["Regular roles", ["Owner", "Admin", "Caretaker", "Viewer"]],
        ["Easier to use", ["Easy helper", "Easy viewer"]],
      ],
    );
    // The chosen role's short line is the select's help (the guide's closed dialog repeats it).
    const select = page.getByLabelText("Role");
    const describes = (name: string) => GROUP_ROLES.find((r) => r.name === name)?.description ?? "";
    await expect.element(select).toHaveAccessibleDescription(describes("caretaker"));
    await userEvent.selectOptions(select, "easy_helper");
    await expect.element(select).toHaveAccessibleDescription(describes("easy_helper"));
    await userEvent.selectOptions(select, "easy_viewer");
    await expect.element(select).toHaveAccessibleDescription(describes("easy_viewer"));
  });

  test("Send invitation calls invite.createEmail with the role and the attestation, closes, and says to whom", async () => {
    const calls = apiCalls();
    await open({
      api: calls.record({ "invite.createEmail": () => ({ email: "avery.invited@example.com" }) }),
    });
    await userEvent.click(inviteButton());
    await userEvent.fill(page.getByLabelText(labelled("Email")), "  avery.invited@example.com ");
    await userEvent.selectOptions(page.getByLabelText("Role"), "viewer");
    await userEvent.click(page.getByLabelText(labelled(ATTESTATION_TEXT)));
    await userEvent.click(page.getByRole("button", { name: "Send invitation" }));
    await expect
      .poll(() => [...document.querySelectorAll('[role="status"]')].map((el) => el.textContent).join(" "))
      .toContain("avery.invited@example.com");
    await expect.poll(sheet).toBeNull();
    expect(calls.of("invite.createEmail")).toEqual([
      {
        groupId: TEST_GROUP.id,
        email: "avery.invited@example.com",
        role: "viewer",
        attested: true,
      },
    ]);
  });

  test("a refusal from the server is shown in the sheet, which stays open", async () => {
    await open({ api: { "invite.createEmail": () => refusal("careGroupInviteService:alreadyInvited") } });
    await userEvent.click(inviteButton());
    await userEvent.fill(page.getByLabelText(labelled("Email")), "avery.invited@example.com");
    await userEvent.click(page.getByLabelText(labelled(ATTESTATION_TEXT)));
    await userEvent.click(page.getByRole("button", { name: "Send invitation" }));
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(sheet()).not.toBeNull();
    await expect.element(page.getByLabelText(labelled("Email"))).toHaveValue("avery.invited@example.com");
  });

  test("offline, the button is disabled and says it needs a connection", async () => {
    await open({ online: false });
    await expect.element(inviteButton()).toBeDisabled();
    await expect.element(inviteButton()).toHaveAccessibleDescription(/\S/);
  });

  test("switched off in the admin settings, the button is disabled and says why", async () => {
    await open({ api: { "invite.options": () => ({ ...INVITE_OPTIONS, emailInvites: false }) } });
    await expect.element(inviteButton()).toBeDisabled();
    await expect.element(inviteButton()).toHaveAccessibleDescription(INVITES_UNAVAILABLE.email);
  });
});

describe("the sheet asked for in the address (?invite=1)", () => {
  const ASKED = appUrls.inviteMember(TEST_GROUP.id);
  const close = () => userEvent.click(page.getByRole("button", { name: "Close" }));
  const atRest = async (device: Awaited<ReturnType<typeof open>>) => {
    await device.settle();
    expect(sheet()).toBeNull();
  };

  /** The settings layout, handing out its router's navigation and revalidation. */
  const withRouter = () => {
    const router: { go?: ReturnType<typeof useNavigate>; reload?: () => Promise<void> } = {};
    const Layout = settingsLayout.default;
    const module: DeviceRoute["module"] = {
      ...settingsLayout,
      default: function Probed(props: Parameters<typeof Layout>[0]) {
        router.go = useNavigate();
        router.reload = useRevalidator().revalidate;
        return <Layout {...props} />;
      },
    };
    return { router, routes: ROUTES.map((route) => ({ ...route, module })) };
  };

  test("an owner's opens and the address loses it, keeping the rest; closed, it stays closed", async () => {
    const device = await open({ url: `${ASKED}&from=test` });
    await expect.element(page.getByRole("button", { name: "Send invitation" })).toBeVisible();
    await expect.poll(device.location).toBe(`${MEMBERS}?from=test`);
    expect(sheet()).not.toBeNull();
    await close();
    await expect.poll(sheet).toBeNull();
    await atRest(device);
  });

  test("arriving while the page is up opens it, each time; Back doesn't", async () => {
    const { router, routes } = withRouter();
    const device = await open({ url: `${MEMBERS}?from=test`, routes });
    await atRest(device);
    for (let time = 0; time < 2; time++) {
      await router.go?.(ASKED);
      await expect.poll(sheet).not.toBeNull();
      await expect.poll(device.location).toBe(MEMBERS);
      await close();
      await expect.poll(sheet).toBeNull();
    }
    await router.go?.(-2);
    await expect.poll(device.location).toBe(`${MEMBERS}?from=test`);
    await atRest(device);
  });

  test("offline, no sheet opens", async () => {
    const device = await open({ url: ASKED, online: false });
    await expect.element(inviteButton()).toBeDisabled();
    await atRest(device);
  });

  test("with email invites off, no sheet opens, nor once they're back on", async () => {
    const { router, routes } = withRouter();
    let off = true;
    const device = await open({
      url: ASKED,
      routes,
      api: { "invite.options": () => ({ ...INVITE_OPTIONS, emailInvites: !off }) },
    });
    await expect.element(inviteButton()).toBeDisabled();
    await atRest(device);
    off = false;
    await router.reload?.();
    await expect.element(inviteButton()).toBeEnabled();
    await atRest(device);
  });

  test("a caretaker's opens no sheet", async () => {
    const device = await open({ url: ASKED, role: "caretaker" });
    await expect.element(page.getByRole("heading", { name: "Members", level: 1 })).toBeVisible();
    await atRest(device);
  });
});

describe("who sees the invite controls", () => {
  test("owners and admins see Invite by email and Pending invitations", async () => {
    for (const role of ["owner", "admin"] as const) {
      const device = await open({ role });
      await expect.element(inviteButton()).toBeVisible();
      expect(document.querySelector("[data-pending-invites]")).not.toBeNull();
      await device.screen.unmount();
    }
  });

  // The easy roles never reach Members: the group route sends them to the timeline (timelineEasyLock.browser.test.tsx).
  test("caretakers and viewers see no invite or link controls, no Pending, no links and no requests, and make no invite calls", async () => {
    for (const role of ["caretaker", "viewer"] as const) {
      const calls = apiCalls();
      const device = await open({ role, api: calls.record({ ...ONLINE }) });
      await expect.element(page.getByRole("heading", { name: "Members", level: 1 })).toBeVisible();
      const shown = [
        "invite-controls",
        "pending-invites",
        "link-controls",
        "invite-links",
        "join-requests",
      ].map((name) => document.querySelector(`[data-${name}]`) !== null);
      expect(shown, role).toEqual([false, false, false, false, false]);
      expect(calls.of("invite.listForGroup"), role).toEqual([]);
      await device.screen.unmount();
    }
  });
});

describe("Pending invitations", () => {
  test("a waiting invite shows the address, role, who sent it and when it expires", async () => {
    await open({ api: { "invite.listForGroup": () => [invite()] } });
    await expect.element(page.getByText("avery.invited@example.com")).toBeVisible();
    await expect
      .poll(() => row()?.textContent)
      .toMatch(/Caretaker · Sent by Sam Okafor · Expires Nov 27, 2026/);
    await expect.poll(() => row()?.dataset.inviteStatus).toBe("usable");
    await expect.poll(() => row()?.querySelectorAll("button")).toHaveLength(2);
  });

  test("an expired one says so, and can still be sent again", async () => {
    await open({
      api: { "invite.listForGroup": () => [invite({ state: "expired", expiresAt: "2026-11-17T20:00:00Z" })] },
    });
    await expect.element(page.getByText(/Expired Nov 17, 2026/)).toBeVisible();
    await expect.element(page.getByRole("button", { name: /^Resend the invitation/ })).toBeVisible();
  });

  test("a declined one says when, and has no Resend or Revoke", async () => {
    await open({
      api: {
        "invite.listForGroup": () => [
          invite({ status: "declined", state: "declined", respondedAt: "2026-11-18T20:00:00Z" }),
        ],
      },
    });
    await expect.element(page.getByText(/Declined Nov 18, 2026 · Sent by Sam Okafor/)).toBeVisible();
    await expect.poll(() => row()?.querySelectorAll("button")).toHaveLength(0);
  });

  test("with none waiting, it says so", async () => {
    await open();
    await expect.element(getByCss("[data-pending-invites]")).toBeVisible();
    expect(document.querySelector("[data-pending-invites] li[data-invite]")).toBeNull();
  });

  test("an admin can't resend an owner's invite, but can revoke it", async () => {
    await open({
      role: "admin",
      api: { "invite.listForGroup": () => [invite({ role: "owner" })] },
    });
    await expect.element(page.getByRole("button", { name: /^Revoke the invitation/ })).toBeVisible();
    expect(page.getByRole("button", { name: /^Resend the invitation/ }).elements()).toHaveLength(0);
  });

  test("Resend calls invite.resend and says a new link went out", async () => {
    const calls = apiCalls();
    await open({
      api: calls.record({
        "invite.listForGroup": () => [invite()],
        "invite.resend": () => ({ email: "avery.invited@example.com" }),
      }),
    });
    await userEvent.click(
      page.getByRole("button", { name: "Resend the invitation to avery.invited@example.com" }),
    );
    await expect.element(getByCss("[data-pending-invites] [role=status]")).toBeVisible();
    expect(calls.of("invite.resend")).toEqual([{ id: "inv-1" }]);
  });

  test("Revoke asks first, naming the address; confirming calls invite.revoke, and cancelling does nothing", async () => {
    const calls = apiCalls();
    await open({
      api: calls.record({ "invite.listForGroup": () => [invite()], "invite.revoke": () => ({}) }),
    });
    const revoke = page.getByRole("button", { name: "Revoke the invitation to avery.invited@example.com" });
    await userEvent.click(revoke);
    const dialog = () => document.querySelector("dialog[open]");
    await expect
      .poll(() => dialog()?.querySelector("h2")?.textContent)
      .toContain("avery.invited@example.com");
    await userEvent.click(page.getByRole("button", { name: "Cancel" }));
    await expect.poll(dialog).toBeNull();
    expect(calls.of("invite.revoke")).toEqual([]);

    await userEvent.click(revoke);
    await expect.poll(dialog).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Revoke", exact: true }));
    await expect.poll(() => calls.of("invite.revoke")).toEqual([{ id: "inv-1" }]);
  });

  test("a refused Resend shows the server's message on that invite", async () => {
    await open({
      api: {
        "invite.listForGroup": () => [invite()],
        "invite.resend": () => refusal("careGroupInviteService:notFound"),
      },
    });
    await userEvent.click(page.getByRole("button", { name: /^Resend the invitation/ }));
    await expect.element(page.getByRole("alert")).toBeVisible();
  });
});

describe("the invite sheets ask before losing changes (B-603)", () => {
  const asked = () => document.querySelector("dialog[open]") !== null;
  const close = () => userEvent.click(page.getByRole("button", { name: "Close" }));
  const discard = () => userEvent.click(page.getByRole("button", { name: "Discard" }));
  const linkButton = () => page.getByRole("button", { name: "Create a link" });
  const linkSheet = () => document.querySelector<HTMLElement>("[data-link-sheet]");
  const roleValue = (root: HTMLElement | null) =>
    root?.querySelector<HTMLSelectElement>('select[name="role"]')?.value;

  test("Invite by email: a changed form asks, Discard closes, and the next open starts fresh and asks again", async () => {
    await open();
    await userEvent.click(inviteButton());
    await userEvent.fill(page.getByLabelText(labelled("Email")), "avery.invited@example.com");
    await userEvent.selectOptions(page.getByLabelText("Role"), "viewer");
    await close();
    await expect.poll(asked).toBe(true);
    await discard();
    await expect.poll(sheet).toBeNull();

    await userEvent.click(inviteButton());
    await expect.element(page.getByLabelText(labelled("Email"))).toHaveValue("");
    await expect.poll(() => roleValue(sheet())).toBe("caretaker");
    await userEvent.fill(page.getByLabelText(labelled("Email")), "avery.invited@example.com");
    await close();
    await expect.poll(asked).toBe(true);
  });

  test("Invite by email: an unchanged form closes without asking", async () => {
    await open();
    await userEvent.click(inviteButton());
    await close();
    await expect.poll(sheet).toBeNull();
    expect(asked()).toBe(false);
  });

  test("Invite by email: a successful send closes without asking", async () => {
    await open({ api: { "invite.createEmail": () => ({ email: "avery.invited@example.com" }) } });
    await userEvent.click(inviteButton());
    await userEvent.fill(page.getByLabelText(labelled("Email")), "avery.invited@example.com");
    await userEvent.click(page.getByLabelText(labelled(ATTESTATION_TEXT)));
    await userEvent.click(page.getByRole("button", { name: "Send invitation" }));
    await expect.poll(sheet).toBeNull();
    expect(asked()).toBe(false);
  });

  test("Create a link: a changed form asks, Discard closes, and the next open starts fresh", async () => {
    await open();
    await userEvent.click(linkButton());
    await userEvent.selectOptions(page.getByLabelText("Role"), "caretaker");
    await close();
    await expect.poll(asked).toBe(true);
    await discard();
    await expect.poll(linkSheet).toBeNull();

    await userEvent.click(linkButton());
    await expect.poll(() => roleValue(linkSheet())).toBe("viewer");
  });

  test("Create a link: an unchanged form closes without asking", async () => {
    await open();
    await userEvent.click(linkButton());
    await close();
    await expect.poll(linkSheet).toBeNull();
    expect(asked()).toBe(false);
  });

  test("Create a link: a successful create closes without asking", async () => {
    await open({ api: { "invite.createLink": () => ({ id: "link-1" }) } });
    await userEvent.click(linkButton());
    await userEvent.selectOptions(page.getByLabelText("Role"), "caretaker");
    await userEvent.click(page.getByRole("button", { name: "Create link", exact: true }));
    await expect.poll(linkSheet).toBeNull();
    expect(asked()).toBe(false);
  });
});

describe("What can each role do? (B-677)", () => {
  // The sheet's own link (owners also have one above the members list).
  const help = () => getByCss("form [data-role-help]");
  const guide = () => page.getByRole("dialog", { name: "What can each role do?" });
  const guideOpen = () => document.querySelector("dialog[data-role-guide]")?.hasAttribute("open");

  /** The link beside Role opens every role with its description, what it sees and what it changes. */
  const opensEveryRole = async () => {
    await userEvent.click(help());
    await expect.element(guide()).toBeVisible();
    for (const role of GROUP_ROLES) {
      const entry = getByCss(`[data-role-guide-role="${role.name}"]`, { within: guide() });
      await expect.element(entry.getByText(role.label, { exact: true })).toBeVisible();
      await expect.element(entry.getByText(role.description, { exact: true })).toBeVisible();
      expect(entry.element().textContent).toContain(`Sees: ${role.sees}`);
      expect(entry.element().textContent).toContain(`Changes: ${role.changes}`);
    }
  };

  test("Invite by email: beside Role, it opens over the sheet, and Done returns focus to it with the sheet still open", async () => {
    await open();
    await userEvent.click(inviteButton());
    // Beside the label: in the role field, just before it.
    expect(sheet()?.querySelector('[data-role-help] ~ fieldset select[name="role"]')).not.toBeNull();
    await opensEveryRole();
    await userEvent.click(guide().getByRole("button", { name: "Done" }));
    await expect.poll(guideOpen).toBe(false);
    await expect.element(help()).toHaveFocus();
    expect(sheet()).not.toBeNull();
  });

  test("Create a link: Escape closes only the dialog, returning focus to the link, and the sheet stays", async () => {
    await open();
    await userEvent.click(page.getByRole("button", { name: "Create a link" }));
    await opensEveryRole();
    await userEvent.keyboard("{Escape}");
    await expect.poll(guideOpen).toBe(false);
    await expect.element(help()).toHaveFocus();
    expect(document.querySelector("[data-link-sheet]")).not.toBeNull();
    // Nothing changed in the form, so closing the sheet still asks nothing.
    expect(document.querySelector("dialog[open]")).toBeNull();
  });
});
