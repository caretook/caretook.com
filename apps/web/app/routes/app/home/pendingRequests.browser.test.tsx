import type { DeviceRoute } from "../../../../test/device";
import type { MyJoinRequest } from "./PendingRequests";

import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { common, groupPages } from "@caretook/data/i18n";
import { Link } from "react-router";
import { apiCalls, refusal } from "../../../../test/api";
import { TEST_USER } from "../../../../test/fixtures";
import { sessionOf, switchableUser, switchSession } from "../settings/account/sessionWorld";
import { renderWithDevice } from "../../../../test/device";
import { applyLanguage } from "~/lib/i18n/language";
import { textOf } from "~/lib/i18n/text";
import * as home from "./route";

// /app home's "Waiting for approval" (invites.mjs test 12's one-device steps):
// Withdraw needs a connection, asks first naming the group, and the row goes
// once the server has it. Withdrawing for real, with the owner's Requests
// following, is the invites check's.

const ROUTES: DeviceRoute[] = [{ path: "/app", id: "home", module: home }];

const REQUEST: MyJoinRequest = {
  id: "5a0e2f4c-8d3b-4c71-9e26-1b7f3a9d0c41",
  groupId: "7c1d9e3a-2b4f-4a86-b0d5-6e8f1a2c3b47",
  status: "pending",
  groupName: "Grandpa Lou",
};

/** The server's requests for this person; `withdrawn` records each withdraw call. */
const server = () => {
  let requests = [REQUEST];
  const withdrawn: unknown[] = [];
  const api = {
    "joinRequest.mine": () => requests,
    "joinRequest.withdraw": (input: unknown) => {
      withdrawn.push(input);
      requests = [];
      return {};
    },
  };
  return { api, withdrawn };
};

const open = (api: ReturnType<typeof server>["api"]) =>
  renderWithDevice({ route: ROUTES, url: "/app", bareDevice: true, api });

const withdraw = () => page.getByRole("button", { name: "Withdraw your request to join Grandpa Lou" });
const emptyMessage = textOf(groupPages)("home.empty");
const row = () => document.querySelector(`[data-my-request="${REQUEST.groupId}"]`);

/** The browser's own idea of a connection, as the page reads it. */
const setOnline = (online: boolean) => {
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
};

afterEach(() => {
  delete (navigator as { onLine?: boolean }).onLine;
});

describe("a waiting request", () => {
  test("offline, Withdraw is disabled and says it needs a connection; back online it's enabled, asks first naming the group; Cancel sends nothing; confirming withdraws it and the row goes", async () => {
    const { api, withdrawn } = server();
    await open(api);
    await expect.element(withdraw()).toBeEnabled();
    setOnline(false);
    await expect.element(withdraw()).toBeDisabled();
    await expect.element(withdraw()).toHaveAccessibleDescription("Needs a connection");
    setOnline(true);
    await expect.element(withdraw()).toBeEnabled();
    await userEvent.click(withdraw());
    const dialog = page.getByRole("dialog", { name: "Withdraw your request to join Grandpa Lou?" });
    await expect.element(dialog).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
    expect(withdrawn).toEqual([]);

    await userEvent.click(withdraw());
    await userEvent.click(dialog.getByRole("button", { name: "Withdraw" }));
    await expect.poll(row).toBeNull();
    expect(withdrawn).toEqual([{ id: REQUEST.id }]);
    await expect.element(page.getByText(emptyMessage)).toBeVisible();
  });

  test("with no groups, home leaves out the empty message while a request waits", async () => {
    await open(server().api);
    await expect.element(withdraw()).toBeEnabled();
    expect(document.body.textContent).not.toContain(emptyMessage);
  });

  test("with no groups and only a declined request, home shows the empty message", async () => {
    await open({ ...server().api, "joinRequest.mine": () => [{ ...REQUEST, status: "declined" as const }] });
    await expect.element(page.getByText(emptyMessage)).toBeVisible();
  });
});

describe("another member's language", () => {
  afterEach(() => applyLanguage("en"));

  test("the page is in theirs, the group's name as written, and follows a switch back", async () => {
    const help = () => row()?.textContent;
    const english = textOf(groupPages)("requests.pendingHelp");
    await applyLanguage("es");
    const spanish = textOf(groupPages)("requests.pendingHelp");
    expect(spanish).not.toBe(english);
    await open(server().api);
    await expect.poll(help).toContain(spanish);
    expect(help()).toContain("Grandpa Lou");
    await applyLanguage("en");
    await expect.poll(help).toContain(english);
  });
});

// The cookie is someone else's and this tab still shows the first person.
describe("under someone else's session", () => {
  const THEIRS = { ...REQUEST, id: "5a0e2f4c-8d3b-4c71-9e26-1b7f3a9d0c42", groupName: "Aunt Bea" };
  const openAs = async (more: Record<string, (input: unknown) => unknown> = {}) => {
    const calls = apiCalls();
    const { user, learn } = switchableUser();
    const device = await renderWithDevice({
      route: [
        ...ROUTES,
        { path: "/app/groups/new", module: { default: () => <Link to="/app">Back home</Link> } },
      ],
      url: "/app",
      bareDevice: true,
      user,
      api: calls.record({
        "me.get": () => ({ id: TEST_USER.id, avatar: { color: null, icon: null } }),
        ...server().api,
        ...more,
      }),
    });
    await expect.element(withdraw()).toBeEnabled();
    return { device, calls, learn };
  };
  const dialog = () => page.getByRole("dialog", { name: "Withdraw your request to join Grandpa Lou?" });
  const ask = () => userEvent.click(withdraw());
  const confirm = () => userEvent.click(dialog().getByRole("button", { name: "Withdraw" }));
  /** Another page, then home again: a load of it. */
  const openAgain = async () => {
    await userEvent.click(page.getByCss('a[href="/app/groups/new"]'));
    await userEvent.click(page.getByRole("link", { name: "Back home" }));
  };

  test.each([
    { learned: false, answered: Infinity },
    { learned: true, answered: Infinity },
    { learned: true, answered: 0 },
  ])("Withdraw is never made as them, says so, and loads nothing (%o)", async ({ learned, answered }) => {
    const { device, calls, learn } = await openAs();
    await ask();
    const { refused } = switchSession({ answered });
    if (learned) learn();
    await confirm();
    await expect.element(page.getByRole("alert")).toHaveTextContent(common.text.errors.signedOut);
    await device.settle();
    expect(refused).toContain("joinRequest.withdraw");
    expect(calls.of("joinRequest.withdraw")).toEqual([]);
    expect(calls.of("joinRequest.mine")).toHaveLength(1);
    expect(row()).not.toBeNull();
  });

  test.each([
    ["nobody's", () => null],
    ["theirs still", () => sessionOf(TEST_USER)],
  ])("refused with the session %s, home loads again as after any refusal", async (_, session) => {
    const { calls } = await openAs({
      "joinRequest.withdraw": () => refusal("permissions:unauthenticated"),
      "/api/auth/get-session": session,
    });
    await ask();
    await confirm();
    await expect.poll(() => calls.of("joinRequest.mine")).toHaveLength(2);
  });

  test("home's load reads no requests as them, and still shows home", async () => {
    let requests = [REQUEST];
    const { device, calls } = await openAs({ "joinRequest.mine": () => requests });
    requests = [THEIRS];
    const { refused } = switchSession();
    await openAgain();
    await expect.poll(() => refused).toContain("joinRequest.mine");
    await device.settle();
    expect(calls.of("joinRequest.mine")).toHaveLength(1);
    expect(device.location()).toBe("/app");
    expect(document.body.textContent).not.toContain("Aunt Bea");
  });

  test("once a load learns of them, their withdrawal is made as them", async () => {
    const { calls, learn } = await openAs();
    const { refused } = switchSession();
    learn();
    await openAgain();
    await expect.poll(() => calls.of("joinRequest.mine")).toHaveLength(2);
    await ask();
    await confirm();
    await expect.poll(() => calls.of("joinRequest.withdraw")).toHaveLength(1);
    expect(refused).not.toContain("joinRequest.withdraw");
  });
});
