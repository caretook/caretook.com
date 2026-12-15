import type { DeviceRoute } from "../../../../../test/device";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as settingsLayout from "../layout/route";
import { NAME_REQUIRED } from "./NameCard";
import * as account from "./route";
import { OTHER_USER, switchableUser, switchSession } from "./sessionWorld";
import { apiCalls, refusal } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { TEST_USER } from "../../../../../test/fixtures";

// The Name card: saving through `me.setName`, the header and the cached user
// taking the new name, an empty name held back, and a refusal kept on screen.

const ROUTES: DeviceRoute[] = [
  {
    path: "/app/settings",
    module: settingsLayout,
    children: [{ path: "/app/settings/account", module: account }],
  },
];

const server = (setName = (input: unknown): unknown => ({ name: (input as { name: string }).name })) => {
  const calls = apiCalls();
  const api = calls.record({
    "me.get": () => ({ id: TEST_USER.id, avatar: { color: null, icon: null } }),
    "me.setName": setName,
  });
  return { calls, api };
};

const card = () => page.getByRole("region", { name: "Name" });
const field = () => card().getByRole("textbox", { name: /Your name/ });
const save = () => userEvent.click(card().getByRole("button", { name: "Save" }));
const accountMenu = (name: string) => page.getByRole("button", { name: `Account menu for ${name}` });

describe("the Name card", () => {
  test("saves the trimmed name once, and the header shows it, then and on a fresh render", async () => {
    const { calls, api } = server();
    const framed = { route: ROUTES, url: "/app/settings/account", api, connected: true, frame: true };
    const first = await renderWithDevice(framed);
    await expect.element(field()).toHaveValue(TEST_USER.name);
    await expect.element(accountMenu(TEST_USER.name)).toBeVisible();

    await userEvent.fill(field(), "  Robin Example  ");
    await save();
    await expect.element(card().getByRole("status")).toBeVisible();
    expect(calls.of("me.setName")).toEqual([{ name: "Robin Example" }]);
    await expect.element(accountMenu("Robin Example")).toBeVisible();
    await expect.element(field()).toHaveValue("Robin Example");

    await first.screen.unmount();
    await renderWithDevice(framed);
    await expect.element(accountMenu("Robin Example")).toBeVisible();
    await expect.element(field()).toHaveValue("Robin Example");
    expect(calls.of("me.setName")).toHaveLength(1);
  });

  test("an empty name doesn't submit", async () => {
    const { calls, api } = server();
    await renderWithDevice({ route: ROUTES, url: "/app/settings/account", api, connected: true });
    await userEvent.fill(field(), "   ");
    await save();
    await expect.element(field()).toHaveAttribute("aria-invalid", "true");
    await expect.element(card().getByText(NAME_REQUIRED)).toBeVisible();
    expect(calls.of("me.setName")).toEqual([]);
  });

  test("a refusal says so and keeps the text", async () => {
    const { calls, api } = server(() => refusal("permissions:unauthorized"));
    await renderWithDevice({ route: ROUTES, url: "/app/settings/account", api, connected: true });
    await userEvent.fill(field(), "Casey Example");
    await save();
    await expect.element(card().getByRole("alert")).toBeVisible();
    await expect.element(field()).toHaveValue("Casey Example");
    expect(calls.of("me.setName")).toEqual([{ name: "Casey Example" }]);
  });

  test("offline, saving says it needs a connection and keeps the text", async () => {
    await renderWithDevice({ route: ROUTES, url: "/app/settings/account" });
    await userEvent.fill(field(), "Casey Example");
    await save();
    await expect.element(card().getByRole("alert")).toBeVisible();
    await expect.element(field()).toHaveValue("Casey Example");
  });
});

describe("the cookie someone else's now, in a tab that hasn't checked", () => {
  test("saving changes nobody's name, and keeps the text", async () => {
    const { calls, api } = server();
    const framed = { route: ROUTES, url: "/app/settings/account", api, connected: true, frame: true };
    await renderWithDevice(framed);
    await userEvent.fill(field(), "Casey Example");
    const { refused } = switchSession();
    await save();
    await expect.element(card().getByRole("alert")).toBeVisible();
    expect(refused).toContain("me.setName");
    expect(calls.of("me.setName")).toEqual([]);
    expect(card().getByRole("status").elements()).toHaveLength(0);
    await expect.element(field()).toHaveValue("Casey Example");
    await expect.element(accountMenu(TEST_USER.name)).toBeVisible();
  });

  test("once a load learns of them, the text typed before isn't in their field", async () => {
    const { calls, api } = server();
    const { user, learn } = switchableUser();
    const wide = { route: ROUTES, url: "/app/settings/account", api, connected: true, width: 1024 };
    await renderWithDevice({ ...wide, user });
    await userEvent.fill(field(), "Casey Example");
    switchSession();
    learn();
    await userEvent.click(page.getByCss("nav[data-settings-nav] a[href$='/account']"));
    await expect.element(field()).toHaveValue(OTHER_USER.name);
    expect(calls.of("me.setName")).toEqual([]);
  });
});
