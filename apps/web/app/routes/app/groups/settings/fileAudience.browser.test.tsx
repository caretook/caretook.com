import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { common, frame } from "@caretook/data/i18n";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
import * as details from "./details/route";
import * as settingsLayout from "./layout/route";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP } from "../../../../../test/fixtures";

// Group settings Details' "Who sees new files" card: owners and admins, online,
// pick the audience a new profile document and a new file on a note or event
// start at, through careGroup.update, with Undo; others see no card, and
// offline the choices are disabled.

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: settingsLayout, children: [{ path: `${BASE}/details`, module: details }] },
];
const DETAILS = `/app/groups/${TEST_GROUP.id}/settings/details`;
const ONLINE = {
  "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
};
const saved = frame.text.saved.replace("{{name}}", TEST_GROUP.name);

const open = ({
  role = "owner",
  api,
}: {
  role?: GroupRole;
  api?: Record<string, (input: unknown) => unknown>;
} = {}) =>
  renderWithDevice({
    route: ROUTES,
    url: DETAILS,
    role,
    fixtures: [fx.group({ documentAudience: "writers", entryFileAudience: "everyone" }), fx.recipient()],
    api: api && { ...ONLINE, ...api },
  });

const card = () => page.getByRole("region", { name: "Who sees new files" });
const profile = (level: string) =>
  card().getByRole("radiogroup", { name: "New profile documents" }).getByRole("radio", { name: level });
const entries = (level: string) =>
  card()
    .getByRole("radiogroup", { name: "New files on notes and events" })
    .getByRole("radio", { name: level });

afterEach(() => clearRecentActions());

describe("the Who sees new files card", () => {
  test("an owner changes the profile default; only it is sent, and Undo puts back Writers", async () => {
    const calls = apiCalls();
    await open({ api: calls.record({ "careGroup.update": () => null }) });
    await expect.element(profile("Writers and above")).toBeChecked();
    await expect.element(entries("Everyone")).toBeChecked();

    await userEvent.click(profile("Admins and above"));
    await userEvent.click(card().getByRole("button", { name: "Save" }));
    await expect
      .poll(() => calls.of("careGroup.update"))
      .toEqual([{ groupId: TEST_GROUP.id, documentAudience: "admins" }]);

    const undo = page
      .getByRole("alertdialog", { name: saved })
      .getByRole("button", { name: common.text.kit.undo, exact: true });
    await userEvent.click(undo);
    await expect
      .poll(() => calls.of("careGroup.update"))
      .toEqual([
        { groupId: TEST_GROUP.id, documentAudience: "admins" },
        { groupId: TEST_GROUP.id, documentAudience: "writers" },
      ]);
  });

  test("a caretaker sees no card", async () => {
    await open({ role: "caretaker", api: {} });
    await expect.element(page.getByRole("region", { name: "Easy mode tiles" })).toBeVisible();
    expect(card().elements()).toHaveLength(0);
  });

  test("offline, an owner's choices are disabled", async () => {
    await open();
    await expect.element(profile("Writers and above")).toBeChecked();
    await expect.element(profile("Admins and above")).toBeDisabled();
    await expect.element(entries("Writers and above")).toBeDisabled();
    expect(card().getByRole("button", { name: "Save" }).elements()).toHaveLength(0);
  });
});
