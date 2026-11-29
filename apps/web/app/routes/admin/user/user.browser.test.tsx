import type { ApiOutputs } from "~/lib/core/rpc";

import { describe, expect, test } from "vitest";
import { formString } from "~/lib/core/form";
import { page, userEvent } from "vitest/browser";
import { ADMIN_STAFF, adminFx } from "../../../../test/adminFixtures";
import { found } from "../../../../test/found";
import { openAdmin, postedForms } from "../adminWorld";
import { accountActionDoneMessage, RESET_TWO_FACTOR_COPY } from "./accountActions";
import { helpDoneMessage } from "./helpActions";
import * as user from "./route";

// An account's staff page (admin.mjs steps 5, 11 and 12, on loader data):
// what it shows, the help actions and the admin-only access controls, each
// behind a reason, and who gets which. What the actions do on the server
// (sessions gone, the email queued, the audit entry, the refusals) is in
// packages/api/src/usersAdmin.int.test.ts, accountDisable.int.test.ts and
// packages/data/src/services/accountAdmin.int.test.ts.

type UserPage = ApiOutputs["admin"]["users"]["get"];
type GroupLimit = ApiOutputs["admin"]["users"]["groupLimit"];

const ID = "5a7d0c00-cccc-4000-8000-000000000001";
const USER_URL = `/admin/users/${ID}`;
const phone = adminFx.session({
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
});
const laptop = adminFx.session();
const group = adminFx.membership({
  displayName: "Grandma June",
  groupName: "Lindqvist Family",
  role: "owner",
});

type Options = {
  page?: (current: UserPage) => UserPage;
  canHelp?: boolean;
  canDisable?: boolean;
  canSetRole?: boolean;
  /** `users.limits`: both roles hold it, so false is a faked capability set. */
  canSetLimit?: boolean;
  isSelf?: boolean;
  staff?: "admin" | "support";
  answer?: (form: FormData) => unknown;
};

/** The account page, as admin by default; posts are recorded and answered by `answer` (ok by default). */
const openUser = async ({
  page: change = (p) => p,
  canHelp = true,
  canDisable = true,
  canSetRole = true,
  canSetLimit = true,
  isSelf = false,
  staff = "admin",
  answer = () => ({ ok: true, message: "Done." }),
}: Options = {}) => {
  let current = adminFx.userPage({
    account: { id: ID },
    signIn: { lastSignInAt: laptop.createdAt },
    sessions: [phone, laptop],
    groups: [group],
    mail: [adminFx.mail({ template: "verifyEmail", status: "failed", attempts: 3, errorCode: "bounced" })],
  });
  current = change(current);
  let groupLimit: GroupLimit = adminFx.groupLimit();
  const posted = postedForms((form) => {
    const result = answer(form);
    // The server's change, seen on the next load.
    if (form.get("intent") === "revokeSession")
      current = { ...current, sessions: current.sessions.filter((s) => s.id !== form.get("sessionId")) };
    if (form.get("intent") === "setGroupLimit") {
      const override = formString(form, "limit") ? Number(formString(form, "limit")) : null;
      groupLimit = { ...groupLimit, override, limit: override ?? 3 };
    }
    return result;
  });
  const device = await openAdmin({
    staff,
    routes: {
      path: "/admin/users/:userId",
      module: user,
      loaderData: () => ({
        page: current,
        groupLimit,
        canHelp,
        canDisable,
        canSetRole,
        canSetLimit,
        isSelf,
        history: {
          count: 1,
          entries: [
            adminFx.auditEntry({ action: "user.view", targetUser: { id: ID, name: null, email: null } }),
          ],
        },
      }),
      actionResult: posted.actionResult,
    },
    url: USER_URL,
  });
  return { device, posts: posted.posts };
};

const section = (id: string) => document.querySelector(`[data-user-section="${id}"]`);
const openDialog = () => document.querySelector("dialog[open]");
const dialogButton = (name: string) => page.getByRole("dialog").getByRole("button", { name, exact: true });

/** Opens an action's confirm, checks it waits for a reason, gives one and confirms. */
const confirmWithReason = async (
  button: ReturnType<typeof page.getByRole>,
  confirm: string,
  reason: string,
) => {
  await userEvent.click(button);
  await expect.poll(() => openDialog()).not.toBeNull();
  await expect.element(dialogButton(confirm)).toBeDisabled();
  await userEvent.fill(page.getByRole("dialog").getByRole("textbox", { name: /Reason/ }), reason);
  await expect.element(dialogButton(confirm)).toBeEnabled();
  await userEvent.click(dialogButton(confirm));
};

describe("an account's page", () => {
  test("its account, how it signs in, sessions by device, groups (to the group's staff page), mail and audit entries", async () => {
    const { device } = await openUser();
    const { screen } = device;
    await expect.element(screen.getByRole("heading", { name: "Pat Lindqvist", level: 1 })).toBeVisible();
    expect(section("account")?.textContent).toContain("Password, Emailed link or code");

    const sessions = [...document.querySelectorAll("[data-sessions] li")].map(
      (li) => li.querySelector("p")!.textContent,
    );
    expect(sessions).toEqual(["Safari on iPhone", "Chrome on macOS"]);

    await expect
      .element(screen.getByRole("link", { name: "Grandma June" }))
      .toHaveAttribute("href", `/admin/groups/${group.groupId}`);
    expect(section("groups")?.textContent).toContain("Lindqvist Family");
    expect(section("groups")?.textContent).toContain("Owner");

    const mail = document.querySelector('[data-mail] tr[data-mail-row="verifyEmail"]')!;
    expect(mail.textContent).toContain("Failed (3 tries)");
    expect(mail.textContent).toContain("bounced");

    const history = await found(() => section("history"));
    expect(history.querySelector('[data-action="user.view"]')).not.toBeNull();
  });

  test("signing one session out takes a reason, posts that session, and the page loses it", async () => {
    const { device, posts } = await openUser({
      answer: () => ({ ok: true, message: helpDoneMessage("revokeSession") }),
    });
    await confirmWithReason(
      device.screen.getByRole("button", { name: /^Sign out Safari on iPhone/ }),
      "Sign out",
      "Lost phone",
    );
    await expect.poll(() => document.querySelector(`[data-session="${phone.id}"]`)).toBeNull();
    expect(document.querySelector(`[data-session="${laptop.id}"]`)).not.toBeNull();
    expect(posts).toEqual([{ intent: "revokeSession", reason: "Lost phone", sessionId: phone.id }]);
  });

  test("a password reset: the dialog closes with a status; a refusal stays in the dialog", async () => {
    let refuse = false;
    const { device, posts } = await openUser({
      answer: () =>
        refuse
          ? { ok: false, error: "That account is disabled.", issues: [] }
          : { ok: true, message: helpDoneMessage("sendReset") },
    });
    const send = device.screen.getByRole("button", { name: "Send password reset" });
    await confirmWithReason(send, "Send it", "Locked out");
    await expect.element(device.screen.getByRole("status")).toHaveTextContent(helpDoneMessage("sendReset"));
    await expect.poll(openDialog).toBeNull();
    expect(posts.at(-1)).toEqual({ intent: "sendReset", reason: "Locked out" });

    refuse = true;
    await confirmWithReason(send, "Send it", "Asked again");
    await expect
      .element(page.getByRole("dialog").getByRole("alert"))
      .toHaveTextContent("That account is disabled.");
    expect(openDialog()).not.toBeNull();
  });

  test("an unconfirmed account also gets Resend confirmation email", async () => {
    const { device } = await openUser({
      page: (p) => ({ ...p, account: { ...p.account, emailVerified: false } }),
    });
    await expect
      .element(device.screen.getByRole("button", { name: "Resend confirmation email" }))
      .toBeVisible();
    await expect
      .poll(() => document.querySelector('[data-user-section="account"] [data-badge="unverified"]'))
      .not.toBeNull();
  });

  test("admin: Disable takes a reason and says how many sessions it signed out", async () => {
    const { device, posts } = await openUser({
      answer: () => ({ ok: true, message: accountActionDoneMessage("disable", { revoked: 2 }) }),
    });
    await confirmWithReason(
      device.screen.getByRole("button", { name: "Disable account" }),
      "Disable",
      "Compromised",
    );
    await expect
      .element(device.screen.getByRole("status"))
      .toHaveTextContent(accountActionDoneMessage("disable", { revoked: 2 }));
    expect(posts).toEqual([{ intent: "disable", reason: "Compromised" }]);
  });

  test("a disabled account: who, when and why, the Disabled badge, Re-enable, and no emails to send", async () => {
    const { device, posts } = await openUser({
      page: (p) => ({
        ...p,
        account: {
          ...p.account,
          disabledAt: "2026-11-12T09:15:00.000Z",
          disabledBy: ADMIN_STAFF,
          disabledReason: "Reported as compromised",
        },
      }),
      answer: () => ({ ok: true, message: accountActionDoneMessage("enable") }),
    });
    await expect.element(device.screen.getByRole("button", { name: "Re-enable account" })).toBeVisible();
    const account = section("account")!.textContent;
    expect(account).toContain("Disabled");
    expect(account).toContain(
      `Nov 12, 2026, 9:15 AM UTC by ${ADMIN_STAFF.name} (${ADMIN_STAFF.email}): Reported as compromised`,
    );
    expect(document.querySelector('[data-user-section="account"] [data-badge="disabled"]')).not.toBeNull();
    expect(document.querySelector("[data-help-actions]")).toBeNull();

    await confirmWithReason(
      device.screen.getByRole("button", { name: "Re-enable account" }),
      "Re-enable",
      "A mistake",
    );
    await expect
      .element(device.screen.getByRole("status"))
      .toHaveTextContent(accountActionDoneMessage("enable"));
    expect(posts).toEqual([{ intent: "enable", reason: "A mistake" }]);
  });

  test("admin: the staff role waits for a different choice, then confirms in the role's words", async () => {
    const { device, posts } = await openUser({
      answer: (form) => ({
        ok: true,
        message: accountActionDoneMessage("setRole", { role: formString(form, "role") }),
      }),
    });
    const change = device.screen.getByRole("button", { name: "Change role" });
    await expect.element(change).toBeDisabled();
    await userEvent.selectOptions(device.screen.getByRole("combobox", { name: /Staff role/ }), "Support");
    await confirmWithReason(change, "Make Support", "Joined support");
    await expect
      .element(device.screen.getByRole("status"))
      .toHaveTextContent(accountActionDoneMessage("setRole", { role: "support" }));
    expect(posts).toEqual([{ role: "support", intent: "setRole", reason: "Joined support" }]);
  });

  test("your own page: a note, and no disable or role controls", async () => {
    await openUser({ isSelf: true });
    const admin = await found(() => section("admin"));
    expect(admin.querySelector("[data-self-note]")).not.toBeNull();
    expect(admin.querySelectorAll("button, select")).toHaveLength(0);
  });

  test("the Groups section: how many it started of its limit, the default said", async () => {
    await openUser();
    const groups = await found(() => section("groups"));
    expect(groups.querySelector("[data-group-limit-count]")?.textContent).toBe("Started 2 of 3 (default)");
  });

  test("staff without users.limits see the limit but no form", async () => {
    await openUser({ staff: "support", canDisable: false, canSetRole: false, canSetLimit: false });
    const groups = await found(() => section("groups"));
    expect(groups.textContent).toContain("Started 2 of 3 (default)");
    expect(groups.querySelector("[data-group-limit-controls]")).toBeNull();
    expect(groups.querySelectorAll("input, button")).toHaveLength(0);
  });

  test("changing the limit waits for a new number, takes a reason, posts both, and the section shows it", async () => {
    const { device, posts } = await openUser({
      staff: "support",
      canDisable: false,
      canSetRole: false,
      answer: () => ({
        ok: true,
        message: accountActionDoneMessage("setGroupLimit", { limit: 5, override: 5 }),
      }),
    });
    const change = device.screen.getByRole("button", { name: "Change limit" });
    await expect.element(change).toBeDisabled();
    const field = device.screen.getByRole("spinbutton", { name: /Care group limit/ });
    await userEvent.fill(field, "0");
    await expect.element(field).toHaveAttribute("aria-invalid", "true");
    await expect.element(change).toBeDisabled();
    await userEvent.fill(field, "5");
    await confirmWithReason(change, "Change limit", "Cares for two families");
    await expect
      .element(device.screen.getByRole("status"))
      .toHaveTextContent(accountActionDoneMessage("setGroupLimit", { limit: 5, override: 5 }));
    expect(posts).toEqual([{ limit: "5", intent: "setGroupLimit", reason: "Cares for two families" }]);
    await expect
      .poll(() => section("groups")?.querySelector("[data-group-limit-count]")?.textContent)
      .toBe("Started 2 of 5");
  });

  test("admin: two-factor off in the sign-in methods, and no Reset two-factor", async () => {
    const { device } = await openUser();
    await expect.element(device.screen.getByRole("button", { name: "Disable account" })).toBeVisible();
    expect(section("account")?.querySelector("[data-two-factor]")?.getAttribute("data-two-factor")).toBe(
      "off",
    );
    expect(document.querySelector('[data-help-action="resetTwoFactor"]')).toBeNull();
  });

  test("support: two-factor on in the sign-in methods, but never Reset two-factor", async () => {
    const { device } = await openUser({
      page: (p) => ({ ...p, signIn: { ...p.signIn, twoFactor: true } }),
      staff: "support",
      canDisable: false,
      canSetRole: false,
    });
    await expect.element(device.screen.getByRole("button", { name: "Send password reset" })).toBeVisible();
    expect(section("account")?.querySelector("[data-two-factor]")?.getAttribute("data-two-factor")).toBe(
      "on",
    );
    expect(document.querySelector('[data-help-action="resetTwoFactor"]')).toBeNull();
  });

  test("admin: Reset two-factor takes a reason, posts it and says what it did; a refusal stays in the dialog", async () => {
    let refuse = false;
    const { device, posts } = await openUser({
      page: (p) => ({ ...p, signIn: { ...p.signIn, twoFactor: true } }),
      answer: () =>
        refuse
          ? { ok: false, error: "Two-factor is already off.", issues: [] }
          : { ok: true, message: accountActionDoneMessage("resetTwoFactor", { revoked: 2 }) },
    });
    const reset = device.screen.getByRole("button", { name: RESET_TWO_FACTOR_COPY.button });
    await confirmWithReason(reset, RESET_TWO_FACTOR_COPY.confirm, "Lost phone and codes");
    await expect
      .element(device.screen.getByRole("status"))
      .toHaveTextContent(accountActionDoneMessage("resetTwoFactor", { revoked: 2 }));
    await expect.poll(openDialog).toBeNull();
    expect(posts).toEqual([{ intent: "resetTwoFactor", reason: "Lost phone and codes" }]);

    refuse = true;
    await confirmWithReason(reset, RESET_TWO_FACTOR_COPY.confirm, "Asked again");
    await expect
      .element(page.getByRole("dialog").getByRole("alert"))
      .toHaveTextContent("Two-factor is already off.");
    expect(openDialog()).not.toBeNull();
  });

  test("support: the help actions, but no Access card", async () => {
    const { device } = await openUser({ staff: "support", canDisable: false, canSetRole: false });
    await expect.element(device.screen.getByRole("button", { name: "Send password reset" })).toBeVisible();
    await expect.element(device.screen.getByRole("button", { name: "Sign out everywhere" })).toBeVisible();
    expect(section("admin")).toBeNull();
  });
});
