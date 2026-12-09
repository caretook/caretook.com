import type { DeviceRoute } from "../../../../../test/device";

import { describe, expect, test } from "vitest";
import { page } from "vitest/browser";
import * as account from "~/routes/app/settings/account/route";
import * as settingsLayoutAccount from "~/routes/app/settings/layout/route";
import * as details from "./details/route";
import * as settingsLayout from "./layout/route";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";

// Storage used by documents: the group's bytes against 1 GB on the group's
// details page, the person's against 2 GB on the account page, and neither
// while offline. What the numbers are is the server's (documents.usage).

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

const open = (target: "group" | "account", connected = true) => {
  const calls = apiCalls();
  const api = calls.record({
    "documents.usage": () => USAGE,
    "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
    "me.get": () => ({ id: TEST_USER.id, avatar: { color: null, icon: null } }),
    "me.contact": () => null,
  });
  return renderWithDevice({
    route: target === "group" ? GROUP_ROUTES : ACCOUNT_ROUTES,
    url: target === "group" ? `/app/groups/${TEST_GROUP.id}/settings/details` : "/app/settings/account",
    api,
    connected,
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

  test("account settings: the person's bytes of 2 GB", async () => {
    await open("account");
    const card = page.getByRole("region", { name: "Your document storage" });
    await expect.element(card.getByText("5 MB of 2 GB")).toBeVisible();
  });

  test.each(["group", "account"] as const)(
    "offline, the %s page shows none and asks nothing",
    async (target) => {
      const calls = await open(target, false);
      await expect.element(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(document.querySelector("[data-storage-used]")).toBeNull();
      expect(calls.of("documents.usage")).toEqual([]);
    },
  );
});
