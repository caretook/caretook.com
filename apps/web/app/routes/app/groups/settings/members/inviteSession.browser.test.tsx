import type { DeviceRoute } from "../../../../../../test/device";

import { common } from "@caretook/data/i18n";
import { ATTESTATION_TEXT } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { sessionOf, switchableUser, switchSession } from "../../../settings/account/sessionWorld";
import { apiCalls, refusal } from "../../../../../../test/api";
import { renderWithDevice } from "../../../../../../test/device";
import { TEST_GROUP, TEST_USER } from "../../../../../../test/fixtures";
import { labelled } from "../../../../../../test/required";
import * as settingsLayout from "../layout/route";
import * as members from "./route";

// The Members page's invites, links and requests with the session gone, or
// someone else's (they signed in from another tab): nothing is read or done as
// them, nothing claims it was, and what was typed stays.

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: settingsLayout, children: [{ path: `${BASE}/members`, module: members }] },
  { path: "/sign-in", module: { default: () => <p>Sign in</p> } },
];
const MEMBERS = `/app/groups/${TEST_GROUP.id}/settings/members`;
const EMAIL = "avery.invited@example.com";

const INVITE = {
  id: "inv-1",
  email: EMAIL,
  role: "caretaker",
  status: "pending",
  state: "usable",
  expiresAt: "2099-11-27T20:00:00Z",
  respondedAt: null,
  sentBy: null,
};
const LINK = {
  id: "link-1",
  role: "viewer",
  status: "pending",
  state: "usable",
  expiresAt: "2099-11-27T20:00:00Z",
  createdAt: "2026-11-20T20:00:00Z",
  maxUses: null,
  useCount: 0,
  sentBy: null,
};
const REQUEST = {
  id: "req-1",
  role: "viewer",
  name: "Rowan Pike",
  email: "rowan.pike@example.com",
  createdAt: "2026-11-20T20:00:00Z",
};

type Api = Record<string, (input: unknown) => unknown>;
const READS: Api = {
  "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
  "careGroup.memberStatuses": () => [],
  "invite.listForGroup": () => [INVITE],
  "invite.listLinks": () => [LINK],
  "invite.options": () => ({
    emailInvites: true,
    linkInvites: true,
    link: { defaultDays: 7, maxDays: 30, maxUses: 50 },
  }),
  "invite.copyLink": () => ({ token: "fictional-token" }),
  "joinRequest.list": () => [REQUEST],
  "me.contactNotices": () => [],
};
const WRITES: Api = {
  "invite.createEmail": () => ({ email: EMAIL }),
  "invite.resend": () => ({ email: EMAIL }),
  "invite.revoke": () => ({}),
  "invite.createLink": () => ({ id: "link-2" }),
  "joinRequest.approve": () => ({}),
  "joinRequest.decline": () => ({}),
};

const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
const ready = () => expect.element(button("Copy the viewer link")).toBeEnabled();

const open = async (api: Api = {}) => {
  const calls = apiCalls();
  const { user, learn } = switchableUser();
  const device = await renderWithDevice({
    route: ROUTES,
    url: MEMBERS,
    api: calls.record({ ...READS, ...WRITES, ...api }),
    user,
    // An owner's load may also wait for settings (the setup redirect), refused before the page's own calls.
    role: "admin",
    width: 1024,
  });
  await ready();
  return { device, calls, learn };
};
/** The page's own link in the settings nav: a load of it again. */
const openAgain = () => userEvent.click(page.getByCss("nav[data-settings-nav] a[href$='/members']"));

const confirm = (name: string) => userEvent.click(page.getByRole("dialog").getByRole("button", { name }));

/** Each change: the procedure it calls, what comes before the session switches, and what sends it. */
const CHANGES: {
  call: string;
  prepare?: () => Promise<void>;
  send: () => Promise<void>;
  kept?: () => Promise<void>;
}[] = [
  {
    call: "invite.createEmail",
    prepare: async () => {
      await userEvent.click(button("Invite by email"));
      await userEvent.fill(page.getByLabelText(labelled("Email")), EMAIL);
      await userEvent.click(page.getByLabelText(labelled(ATTESTATION_TEXT)));
    },
    send: () => userEvent.click(button("Send invitation")),
    kept: () => expect.element(page.getByLabelText(labelled("Email"))).toHaveValue(EMAIL),
  },
  {
    call: "invite.createLink",
    prepare: async () => {
      await userEvent.click(button("Create a link"));
      await userEvent.fill(page.getByLabelText("Most people who can use it"), "4");
    },
    send: () => userEvent.click(button("Create link")),
    kept: () => expect.element(page.getByLabelText("Most people who can use it")).toHaveValue(4),
  },
  { call: "invite.resend", send: () => userEvent.click(button(`Resend the invitation to ${EMAIL}`)) },
  {
    call: "invite.revoke",
    prepare: () => userEvent.click(button(`Revoke the invitation to ${EMAIL}`)),
    send: () => confirm("Revoke"),
  },
  {
    call: "invite.revoke",
    prepare: () => userEvent.click(button("Revoke the viewer link")),
    send: () => confirm("Revoke"),
  },
  { call: "joinRequest.approve", send: () => userEvent.click(button(/^Approve Rowan Pike/)) },
  {
    call: "joinRequest.decline",
    prepare: () => userEvent.click(button(/^Decline Rowan Pike/)),
    send: () => confirm("Decline"),
  },
];

// This tab may have learned of the other person (a background check) or not: one failure path, so both on one change.
const CASES = CHANGES.flatMap((change, i) =>
  (i === 0 ? [false, true] : [false]).map((learned) => ({
    ...change,
    name: `${i + 1}. ${change.call}`,
    learned,
  })),
);

describe("a change under someone else's session", () => {
  test.each(CASES)(
    "$name is never made as them, says so, and loads nothing (this tab has learned of them: $learned)",
    async ({ call, prepare, send, kept, learned }) => {
      const { device, calls, learn } = await open();
      await prepare?.();
      const { refused } = switchSession();
      if (learned) learn();
      const loads = calls.calls.length;
      await send();
      await expect.element(page.getByRole("alert")).toHaveTextContent(common.text.errors.signedOut);
      // The settings check in the background may be refused too.
      expect(refused.filter((path) => path !== "me.get")).toEqual([call]);
      await device.settle();
      // Nothing was made, and nothing read again.
      expect(calls.calls.slice(loads).filter(({ path }) => path !== "me.get")).toEqual([]);
      expect(document.querySelector("[role=status]")?.textContent ?? "").toBe("");
      await expect.element(page.getByText("Rowan Pike")).toBeInTheDocument();
      expect(document.querySelector("[data-invite='inv-1']")).not.toBeNull();
      expect(document.querySelector("[data-invite-link='link-1']")).not.toBeNull();
      await kept?.();
      expect(device.location()).toBe(MEMBERS);
    },
  );

  test("with the session theirs still, a change refused as signed out is the same line", async () => {
    await open({
      "invite.resend": () => refusal("permissions:unauthenticated"),
      "/api/auth/get-session": () => sessionOf(TEST_USER),
    });
    await userEvent.click(button(`Resend the invitation to ${EMAIL}`));
    await expect.element(page.getByRole("alert")).toHaveTextContent(common.text.errors.signedOut);
  });
});

describe("a load under someone else's session", () => {
  test("no list is read as them: the load goes to sign-in, which asks who's signed in", async () => {
    const lists = ["invite.listForGroup", "invite.listLinks", "invite.options", "joinRequest.list"];
    // The session switches as the page's first read is answered: refused, that one would keep the rest from being sent.
    let switching = false;
    let world: ReturnType<typeof switchSession> | undefined;
    const { device, calls } = await open({
      "careGroup.recipient": (input) => {
        if (switching) world ??= switchSession();
        return READS["careGroup.recipient"]?.(input);
      },
    });
    switching = true;
    await openAgain();
    await expect.poll(() => device.location()).toContain("/sign-in");
    expect(calls.of("careGroup.recipient")).toHaveLength(2);
    expect(world?.refused).toEqual(expect.arrayContaining(lists));
    for (const call of lists) expect(calls.of(call), call).toHaveLength(1);
  });

  test.each(["invite.listForGroup", "invite.listLinks"])(
    "%s refused with the session lost goes to sign-in, not an error page",
    async (call) => {
      let lost = false;
      const { device } = await open({
        [call]: () => (lost ? refusal("permissions:unauthenticated") : READS[call]?.(null)),
      });
      lost = true;
      await openAgain();
      await expect.poll(() => device.location()).toContain("/sign-in");
    },
  );

  test("once a load learns of them, what was typed before isn't in their page", async () => {
    const { calls, learn } = await open();
    await userEvent.click(button("Invite by email"));
    await userEvent.fill(page.getByLabelText(labelled("Email")), EMAIL);
    switchSession();
    learn();
    // Under the open sheet: a load from elsewhere (Back, a link followed by a script).
    (document.querySelector("nav[data-settings-nav] a[href$='/members']") as HTMLElement).click();
    await expect.poll(() => calls.of("invite.listForGroup").length).toBe(2);
    await expect.poll(() => document.querySelector("[data-invite-sheet]")).toBeNull();
  });
});

describe("a link's address under someone else's session", () => {
  test("isn't fetched: it says so, and asks who's signed in once, without looping", async () => {
    let world: ReturnType<typeof switchSession> | undefined;
    const calls = apiCalls();
    const device = await renderWithDevice({
      route: ROUTES,
      url: MEMBERS,
      role: "admin",
      // The session switches as the page's last read is answered, before the link's own call.
      api: calls.record({
        ...READS,
        "invite.options": () => {
          world ??= switchSession({ answered: 0 });
          return READS["invite.options"]?.(null);
        },
      }),
    });
    await expect.element(page.getByText("Couldn't load this link.", { exact: false })).toBeVisible();
    await expect.poll(() => world?.asked()).toBe(1);
    await device.settle();
    expect(calls.of("invite.copyLink")).toEqual([]);
    expect(world?.refused.filter((call) => call === "invite.copyLink")).toHaveLength(1);
    expect(world?.asked()).toBe(1);
    await expect.element(button("Copy the viewer link")).toBeDisabled();
    expect(device.location()).toBe(MEMBERS);
  });
});
