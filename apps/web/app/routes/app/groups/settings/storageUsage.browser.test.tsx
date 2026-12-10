import type { DeviceRoute } from "../../../../../test/device";

import { describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import * as account from "~/routes/app/settings/account/route";
import * as settingsLayoutAccount from "~/routes/app/settings/layout/route";
import * as details from "./details/route";
import * as settingsLayout from "./layout/route";
import { apiCalls, refusal } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";

// Storage used by documents: the group's bytes against 1 GB on the group's
// details page, the person's against 2 GB on the account page, and neither
// while offline. What the numbers are is the server's: documents.usage for
// the group, documents.myUsage (no group needed) for the person.

const BASE = "/app/groups/:groupId/settings";
const GROUP_ROUTES: DeviceRoute[] = [
  {
    path: BASE,
    module: settingsLayout,
    children: [{ path: `${BASE}/details`, module: details }],
  },
];
const ACCOUNT_ROUTES: DeviceRoute[] = [
  {
    path: "/app/settings",
    module: settingsLayoutAccount,
    children: [{ path: "/app/settings/account", module: account }],
  },
];
const MB = 1024 ** 2;
const GB = 1024 ** 3;
const USAGE = {
  group: { bytes: 300 * MB, limit: GB },
  person: { bytes: 5 * MB, limit: 2 * GB },
};

const open = (target: "group" | "account", connected = true, usage: () => unknown = () => USAGE) => {
  const calls = apiCalls();
  const api = calls.record({
    "documents.usage": usage,
    "documents.myUsage": () => USAGE.person,
    "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
    "me.get": () => ({ id: TEST_USER.id, avatar: { color: null, icon: null } }),
    "me.contact": () => null,
  });
  return renderWithDevice({
    route: target === "group" ? GROUP_ROUTES : ACCOUNT_ROUTES,
    url: target === "group" ? `/app/groups/${TEST_GROUP.id}/settings/details` : "/app/settings/account",
    api,
    connected,
    // The account card needs no group: the device has none.
    bareDevice: target === "account",
  }).then(() => calls);
};

describe("storage used", () => {
  test("group settings: the group's bytes of 1 GB, asked for that group", async () => {
    const calls = await open("group");
    const card = page.getByRole("region", { name: "Document storage" });
    await expect.element(card.getByText("300 MB of 1 GB")).toBeVisible();
    await expect
      .element(card.getByRole("progressbar", { name: "Storage used" }))
      .toHaveAttribute("max", String(GB));
    expect(calls.of("documents.usage")).toEqual([{ groupId: TEST_GROUP.id }]);
  });

  test("account settings, with no group on the device: the person's bytes of 2 GB, from myUsage", async () => {
    const calls = await open("account");
    const card = page.getByRole("region", { name: "Your document storage" });
    await expect.element(card.getByText("5 MB of 2 GB")).toBeVisible();
    expect(calls.of("documents.myUsage")).toHaveLength(1);
    expect(calls.of("documents.usage")).toEqual([]);
  });

  test("a failed call hides the card and reports the error", async () => {
    const reported = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const calls = await open("group", true, () => refusal("permissions:unauthorized"));
    await expect.poll(() => reported.mock.calls.length).toBeGreaterThan(0);
    expect(calls.of("documents.usage")).toHaveLength(1);
    expect(document.querySelector("[data-storage-used]")).toBeNull();
    reported.mockRestore();
  });

  test.each(["group", "account"] as const)(
    "offline, the %s page shows none and asks nothing",
    async (target) => {
      const calls = await open(target, false);
      await expect.element(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(document.querySelector("[data-storage-used]")).toBeNull();
      expect(calls.of("documents.usage")).toEqual([]);
      expect(calls.of("documents.myUsage")).toEqual([]);
    },
  );
});
