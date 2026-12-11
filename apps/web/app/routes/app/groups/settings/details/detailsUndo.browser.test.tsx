import type { GroupRole } from "../../../../../../test/fixtures";

import { common, frame } from "@caretook/data/i18n";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearRecentActions, recentActions } from "~/lib/app-shell/recentActions";
import { forgetUserData } from "~/lib/auth/forgetUserData";
import { cacheSessionUser } from "~/lib/auth/session";
import * as settingsLayout from "../layout/route";
import * as details from "./route";
import { apiCalls, refusal } from "../../../../../../test/api";
import { renderWithDevice } from "../../../../../../test/device";
import { fx, newId, TEST_GROUP, TEST_RECIPIENT } from "../../../../../../test/fixtures";

// The shared edit Undo (`recordEdit`) on the group's Details: saving the
// group's name, or the recipient's time zone, shows "Saved: <name>" with
// Undo, which sends the field the save changed back at its old value
// through the same API call. The server is the test's `api` handlers; every
// name is made up.

const DETAILS = `/app/groups/${TEST_GROUP.id}/settings/details`;
const UNDO = common.text.kit.undo;
const savedAs = (name: string) => frame.text.saved.replace("{{name}}", name);
const toast = (message: string) => page.getByRole("alertdialog", { name: message });
const undo = (message: string) => toast(message).getByRole("button", { name: UNDO, exact: true });
const labels = () => recentActions(TEST_GROUP.id).map((a) => a.label);

/** What the server answers on the Details page when it's online. */
const ONLINE = {
  "careGroup.recipient": () => ({
    id: "r",
    name: TEST_RECIPIENT.name,
    preferredName: TEST_RECIPIENT.preferredName,
  }),
};

const open = ({
  role = "owner",
  api = {},
}: {
  role?: GroupRole;
  api?: Record<string, (input: unknown) => unknown>;
}) =>
  renderWithDevice({
    route: [
      {
        path: "/app/groups/:groupId/settings",
        module: settingsLayout,
        children: [{ path: "/app/groups/:groupId/settings/details", module: details }],
      },
    ],
    url: DETAILS,
    role,
    api: { ...ONLINE, ...api },
  });

const section = (id: string) => document.querySelector(`main [data-section="${id}"]`);
const saveIn = (id: string) => section(id)!.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const alertIn = (id: string) => section(id)?.querySelector('[role="alert"]')?.textContent?.trim();
const NAME = () => page.getByRole("textbox", { name: "Name" });
const ZONE = () => page.getByRole("combobox", { name: "Time zone" });

afterEach(() => clearRecentActions());

describe("Details' Undo", () => {
  test("a rename or the recipient's zone shows Saved: <name> with Undo, in Recent actions, which sends only the old value back (after another device's rename, that name); a refused save offers no Undo", async () => {
    const calls = apiCalls();
    let refuse = false;
    const device = await open({
      api: calls.record({
        "careGroup.update": () => (refuse ? refusal("careGroupService:notFound") : null),
        "careGroup.updateRecipient": () => null,
      }),
    });
    // Renamed on another device first: Undo puts back that name, not the one the page opened with.
    await device.sync(fx.group({ name: "Moreno Household" }));
    await device.settle();
    await expect.element(NAME()).toHaveValue("Moreno Household");
    await userEvent.fill(NAME(), "The Morenos");
    await userEvent.click(saveIn("group-details"));
    await expect.element(undo(savedAs("The Morenos"))).toBeVisible();
    expect(labels()).toEqual([savedAs("The Morenos")]);
    await userEvent.click(undo(savedAs("The Morenos")));
    await expect
      .poll(() => calls.of("careGroup.update"))
      .toEqual([
        { groupId: TEST_GROUP.id, name: "The Morenos" },
        { groupId: TEST_GROUP.id, name: "Moreno Household" },
      ]);
    await expect.poll(labels).toEqual([]);

    // The recipient's time zone: Saved: <their name> with Undo, which sends the old zone back.
    await expect.element(ZONE()).toHaveValue("America/Los_Angeles");
    await userEvent.selectOptions(ZONE(), "America/New_York");
    await userEvent.click(saveIn("care-recipient"));
    const saved = savedAs(TEST_RECIPIENT.preferredName);
    await expect.element(undo(saved)).toBeVisible();
    expect(labels()).toEqual([saved]);
    await userEvent.click(undo(saved));
    await expect
      .poll(() => calls.of("careGroup.updateRecipient"))
      .toEqual([
        { groupId: TEST_GROUP.id, timeZone: "America/New_York" },
        { groupId: TEST_GROUP.id, timeZone: "America/Los_Angeles" },
      ]);
    await expect.poll(labels).toEqual([]);

    // A refused save offers no Undo.
    refuse = true;
    await userEvent.fill(NAME(), "Moreno Family Care");
    await userEvent.click(saveIn("group-details"));
    await expect.poll(() => calls.of("careGroup.update")).toHaveLength(3);
    await expect.poll(() => alertIn("group-details")).toBeTruthy();
    expect(labels()).toEqual([]);
  });

  test("another account signing in while a rename is out records no edit and shows no Saved: <name>", async () => {
    let answer!: () => void;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    const calls = apiCalls();
    await open({
      api: calls.record({ "careGroup.update": () => answered.then(() => null), ...ONLINE }),
    });
    await userEvent.fill(NAME(), "The Morenos");
    await userEvent.click(saveIn("group-details"));
    await expect.poll(() => calls.of("careGroup.update")).toHaveLength(1);
    // The switch, as another tab's sign-in makes it: the device's user changes and the last one's data is forgotten.
    cacheSessionUser({ id: newId(), name: "Sam Rivera", email: "sam.rivera@example.com" });
    void forgetUserData();
    const loads = calls.of("careGroup.recipient").length;
    answer();
    // The page loads again once the action has answered.
    await expect.poll(() => calls.of("careGroup.recipient").length).toBeGreaterThan(loads);
    expect(labels()).toEqual([]);
    expect(document.querySelector("[data-edit-undo]")).toBeNull();
  });

  test("a caretaker, who can't edit the details, has nothing to save and no Undo", async () => {
    await open({ role: "caretaker" });
    await expect.element(page.getByText(TEST_GROUP.name)).toBeVisible();
    expect(section("group-details")?.querySelectorAll("input:not([type=hidden]), button")).toHaveLength(0);
    expect(document.querySelector("[data-edit-undo]")).toBeNull();
    expect(labels()).toEqual([]);
  });
});
