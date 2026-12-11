import type { DeviceRoute } from "../../../../../test/device";

import { ERRORS } from "@caretook/data/errors";
import { common } from "@caretook/data/i18n";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as settingsLayout from "../layout/route";
import { EXPORT_FAILED, EXPORT_OFFLINE } from "~/components/export";
import * as account from "./route";
import { switchSession } from "./sessionWorld";
import { apiCalls, refusal } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { fixClock, waitUntil } from "../../../../../test/found";
import { TEST_USER } from "../../../../../test/fixtures";

// The Download my data card: one `account.export` call saved as a JSON file
// named for the device's today, the button off with the reason while offline,
// and a refusal (or a lost connection) shown with nothing saved. What the
// file holds is the server's, pinned in its integration tests.

const URL_PATH = "/app/settings/account";
const ROUTES: DeviceRoute[] = [
  {
    path: "/app/settings",
    module: settingsLayout,
    children: [{ path: URL_PATH, module: account }],
  },
];

const EXPORTED_AT = "2027-06-10T04:30:00.000Z";
const FILE = {
  format: "caretook-export",
  version: 1,
  exportedAt: EXPORTED_AT,
  account: { profile: { id: TEST_USER.id, createdAt: EXPORTED_AT } },
  groups: [{ group: { id: "group-fictional" }, tables: {} }],
};

/** The server's answer as oRPC sends it, with one timestamp a Date. */
const exported = () => Response.json({ json: FILE, meta: [[1, "account", "profile", "createdAt"]] });

/** Every file the page saved: its name and what its URL held. */
let saved: { name: string; blob: Promise<Blob> }[] = [];

beforeEach(() => {
  saved = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download, blob: fetch(this.href).then((r) => r.blob()) });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

const open = (exportAnswer: () => unknown, connected = true) => {
  const calls = apiCalls();
  const api = calls.record({
    "me.get": () => ({ id: TEST_USER.id, avatar: { color: null, icon: null } }),
    "account.export": exportAnswer,
  });
  return renderWithDevice({ route: ROUTES, url: URL_PATH, api, connected }).then((device) => ({
    device,
    calls,
  }));
};

const card = () => page.getByRole("region", { name: "Download my data" });
const button = () => card().getByRole("button");

describe("the Download my data card", () => {
  test("calls account.export once and saves its JSON in a file named for the device's today", async () => {
    // 9:30 PM on the device, already tomorrow in UTC.
    fixClock(new Date(2027, 5, 9, 21, 30));
    const { calls } = await open(exported);
    await userEvent.click(button());
    await expect.element(card().getByRole("status")).toBeVisible();
    expect(calls.of("account.export")).toHaveLength(1);
    expect(saved.map((file) => file.name)).toEqual(["caretook-export-2027-06-09.json"]);
    const file = await waitUntil(() => saved[0]);
    const blob = await file.blob;
    expect(blob.type).toBe("application/json");
    expect(JSON.parse(await blob.text())).toEqual(FILE);
    await expect.element(button()).toBeEnabled();
  });

  test("offline, the button is disabled with the reason; back online it's enabled", async () => {
    const { device, calls } = await open(exported, false);
    await expect.element(button()).toHaveAccessibleDescription(EXPORT_OFFLINE);
    await expect.element(button()).toBeDisabled();
    device.connect(true);
    await expect.element(button()).toBeEnabled();
    await expect.element(button()).not.toHaveAccessibleDescription();
    expect(calls.of("account.export")).toEqual([]);
  });

  test("a refusal shows the server's message and saves nothing", async () => {
    const { calls } = await open(() => refusal("userModel:notFound"));
    await userEvent.click(button());
    await expect.element(card().getByRole("alert")).toHaveTextContent(ERRORS["userModel:notFound"].message);
    expect(calls.of("account.export")).toHaveLength(1);
    expect(saved).toEqual([]);
    await expect.element(button()).toBeEnabled();
  });

  test("a connection lost on the way says so and saves nothing", async () => {
    await open(() => {
      throw new TypeError("Failed to fetch");
    });
    await userEvent.click(button());
    await expect.element(card().getByRole("alert")).toHaveTextContent(EXPORT_FAILED);
    expect(saved).toEqual([]);
  });
});

test("the cookie someone else's now: their file is never asked for or saved", async () => {
  const { calls } = await open(exported);
  const { refused } = switchSession();
  await userEvent.click(button());
  await expect.element(card().getByRole("alert")).toHaveTextContent(common.text.errors.signedOut);
  expect(refused).toContain("account.export");
  expect(calls.of("account.export")).toEqual([]);
  expect(saved).toEqual([]);
  expect(card().getByRole("status").elements()).toHaveLength(0);
});
