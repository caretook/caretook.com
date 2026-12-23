import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { contactShare, fx } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";
import { labelled } from "../../../../../test/required";
import * as person from "../person/route";
import { directory, GROUP, MERCY, PROVIDER_ROUTES, PROVIDERS_URL } from "../providers/providerWorld";

// Inviting a saved person from their page (by email or a link to text),
// "Invited" while one waits, who sees it, and merging them with a member and
// separating them again, each with Undo. What the server allows and links is
// packages/data/src/services/careGroupInvite.int.test.ts's and
// contactMember.int.test.ts's.

const ROUTES: DeviceRoute[] = [
  ...PROVIDER_ROUTES,
  { path: "/app/groups/:groupId/people/:userId", module: person },
];
const JORDAN = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a71", name: "Jordan Ellis" });
const MEMBERSHIP = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b71";
const DEE_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1d71";
const dee = (over: Partial<Parameters<typeof fx.provider>[0]> = {}) =>
  fx.provider({
    id: DEE_ID,
    type: "friend",
    name: "Dee Walker",
    phones: [{ label: "Mobile", number: "(555) 010-7171" }],
    ...over,
  });
const OPTIONS = {
  emailInvites: true,
  linkInvites: true,
  link: { defaultDays: 14, maxDays: 30, maxUses: 50 },
};

const open = async ({
  url = appUrls.provider(GROUP, DEE_ID),
  role = "admin",
  connected = true,
  contact = dee(),
}: { url?: string; role?: GroupRole; connected?: boolean; contact?: ReturnType<typeof dee> } = {}) => {
  const calls = apiCalls();
  const state = {
    waiting: null as { id: string } | null,
    failing: false,
    sync: (_: string | null) => Promise.resolve(),
  };
  const invited = (id: string) => (state.waiting = { id });
  const device = await renderWithDevice({
    route: ROUTES,
    url,
    role,
    connected,
    fixtures: [
      directory(),
      JORDAN,
      fx.member({ id: MEMBERSHIP, userId: JORDAN.id, role: "caretaker" }),
      contactShare({ memberId: MEMBERSHIP, userId: JORDAN.id, phones: [] }),
      contact,
    ],
    api: calls.record({
      "me.contactNotices": () => [],
      "invite.forContact": () => {
        if (state.failing) throw new TypeError("Failed to fetch");
        return { ...OPTIONS, waiting: state.waiting };
      },
      "invite.createEmail": (input) => (
        invited("inv-e"),
        { id: "inv-e", email: (input as { email: string }).email }
      ),
      "invite.createLink": () => (invited("inv-l"), { invite: { id: "inv-l" }, token: "made-up-token" }),
      "careGroup.linkContact": async (input) => {
        await state.sync((input as { userId: string }).userId);
        return input;
      },
      "careGroup.unlinkContact": async (input) => (await state.sync(null), input),
    }),
  });
  state.sync = async (memberUserId) => void (await device.sync([dee({ memberUserId })]));
  return { device, calls, state };
};

const inviteButton = () => page.getByRole("button", { name: "Invite", exact: true });
const heading = (name: string) => page.getByRole("heading", { level: 1, name });
const menuItem = async (of: string, item: string) => {
  await userEvent.click(page.getByRole("button", { name: `Actions for ${of}` }));
  await userEvent.click(page.getByRole("menuitem", { name: item }));
};
const undo = () => userEvent.click(page.getByRole("button", { name: "Undo" }));

describe("inviting a saved person", () => {
  test("with a phone and no email it starts with a link: made for them, it's texted to their number or copied; then they read Invited", async () => {
    const { calls } = await open();
    await userEvent.click(inviteButton());
    await expect.element(page.getByRole("heading", { name: "Invite Dee Walker" })).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Create link" }));
    const text = getByCss("[data-text-link]");
    await expect.element(text).toBeVisible();
    const href = decodeURIComponent(text.element().getAttribute("href") ?? "");
    expect(href).toMatch(/^sms:5550107171\?/);
    expect(href).toContain("made-up-token");
    expect(calls.of("invite.createLink")).toEqual([
      expect.objectContaining({ groupId: GROUP, contactId: DEE_ID, role: "viewer", expiresInDays: 14 }),
    ]);
    // The button pressed is gone, and Escape still closes the sheet.
    await userEvent.keyboard("{Escape}");
    await expect
      .element(getByCss("[data-invited]"))
      .toHaveAttribute("href", `${appUrls.groupSettings(GROUP, "members")}#invite-inv-l`);
    await expect.element(inviteButton()).not.toBeInTheDocument();
  });

  test("they read Invited though every ask after the link is made fails", async () => {
    const { calls, state } = await open();
    await userEvent.click(inviteButton());
    state.failing = true;
    const asked = calls.of("invite.forContact").length;
    await userEvent.click(page.getByRole("button", { name: "Create link" }));
    await expect.element(getByCss("[data-text-link]")).toBeVisible();
    await expect.poll(() => calls.of("invite.forContact").length).toBeGreaterThan(asked);
    await userEvent.keyboard("{Escape}");
    await expect.element(getByCss("[data-invited]")).toBeVisible();
    await expect.element(inviteButton()).not.toBeInTheDocument();
  });

  test("with an email it starts with theirs filled in, and sending closes the sheet", async () => {
    const { calls } = await open({ contact: dee({ email: "dee.walker@example.com" }) });
    await userEvent.click(inviteButton());
    await expect.element(page.getByLabelText(labelled("Email"))).toHaveValue("dee.walker@example.com");
    await userEvent.click(page.getByRole("checkbox"));
    await userEvent.click(page.getByRole("button", { name: "Send invitation" }));
    await expect.element(getByCss("[data-invited]")).toBeVisible();
    expect(calls.of("invite.createEmail")).toEqual([
      expect.objectContaining({ contactId: DEE_ID, email: "dee.walker@example.com", attested: true }),
    ]);
  });

  test.each([
    ["a caretaker", "Dee Walker", { role: "caretaker" }],
    ["offline", "Dee Walker", { connected: false }],
    ["a place", "Mercy General Hospital", { url: appUrls.provider(GROUP, MERCY.id) }],
  ] as const)("isn't offered: %s", async (_, name, options) => {
    const { device, calls } = await open(options);
    await expect.element(heading(name)).toBeVisible();
    await device.settle();
    expect(calls.of("invite.forContact")).toEqual([]);
    await expect.element(inviteButton()).not.toBeInTheDocument();
  });
});

describe("merging and separating", () => {
  test("from their page: a member picked is them at once, on the member's page; Undo makes two again", async () => {
    const { device, calls } = await open();
    await menuItem("Dee Walker", "Merge with a member");
    await userEvent.click(page.getByRole("option", { name: /Jordan Ellis/ }));
    await expect.element(heading("Jordan Ellis")).toBeVisible();
    expect(device.location()).toBe(appUrls.memberPage(GROUP, JORDAN.id));
    expect(calls.of("careGroup.linkContact")).toEqual([
      { groupId: GROUP, contactId: DEE_ID, userId: JORDAN.id },
    ]);
    await expect.element(getByCss("[data-detail=savedAs]")).toBeVisible();
    await undo();
    await expect.element(getByCss("[data-detail=savedAs]")).not.toBeInTheDocument();
    await userEvent.click(page.getByRole("link", { name: "Providers" }).first());
    await expect.poll(device.location).toBe(PROVIDERS_URL);
    await expect.element(page.getByText("Dee Walker")).toBeVisible();
    await expect.element(page.getByText("Jordan Ellis")).toBeVisible();
  });

  test("from the member's page: a saved person nobody typed is offered, and Separate takes them apart later, with Undo", async () => {
    await open({ url: appUrls.memberPage(GROUP, JORDAN.id) });
    await menuItem("Jordan Ellis", "Merge with a saved person");
    await userEvent.click(page.getByRole("option", { name: /Dee Walker/ }));
    const saved = getByCss("[data-detail=savedAs]");
    await expect.element(saved).toBeVisible();
    await menuItem("Jordan Ellis", "Separate Dee Walker");
    await expect.element(saved).not.toBeInTheDocument();
    await undo();
    await expect.element(saved).toBeVisible();
  });

  test("from the member's page: a past contact is offered too", async () => {
    const { calls } = await open({
      url: appUrls.memberPage(GROUP, JORDAN.id),
      contact: dee({ status: "past" }),
    });
    await menuItem("Jordan Ellis", "Merge with a saved person");
    await userEvent.click(page.getByRole("option", { name: /Dee Walker/ }));
    await expect.element(getByCss("[data-detail=savedAs]")).toBeVisible();
    expect(calls.of("careGroup.linkContact")).toEqual([
      { groupId: GROUP, contactId: DEE_ID, userId: JORDAN.id },
    ]);
  });

  test("a caretaker has neither", async () => {
    await open({ role: "caretaker" });
    await userEvent.click(page.getByRole("button", { name: "Actions for Dee Walker" }));
    await expect.element(page.getByRole("menuitem", { name: "Edit" })).toBeVisible();
    await expect.element(page.getByRole("menuitem", { name: "Merge with a member" })).not.toBeInTheDocument();
  });
});
