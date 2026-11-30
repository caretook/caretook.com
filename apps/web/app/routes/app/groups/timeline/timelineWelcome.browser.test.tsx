import type { DeviceOptions } from "../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../test/fixtures";

import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { appUrls } from "~/lib/app-shell/appUrls";
import { closeQuickEntry, quickEntryIsOpen } from "~/lib/assistant/quickEntryOpen";
import * as timeline from "./route";
import { chooseEasyMode } from "./timelineWorld";

// The card under the Timeline's header: no setup steps for
// anyone; the welcome for every member who didn't set the group up, by role,
// dismissed for good; and nothing else there.

const ROUTE = { path: "/app/groups/:groupId/timeline", module: timeline };
const URL = `/app/groups/${TEST_GROUP.id}/timeline`;
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const joined = (role: GroupRole = "owner", createdAt = hoursAgo(1)) =>
  fx.member({ userId: TEST_USER.id, role, createdAt });
/** An owner who joined a month ago, so they set the group up and you didn't. */
const SETTER = fx.person({ name: "Robin Vale", role: "owner" });
const invited = (role: GroupRole, createdAt = hoursAgo(1)) => [SETTER, joined(role, createdAt)];
const open = (fixtures: Fixtures, options: Partial<DeviceOptions> = {}) =>
  renderWithDevice({ route: ROUTE, url: URL, role: null, fixtures, ...options });
const setupCard = () => document.querySelector("[data-setup-card], [data-setup-step]");
/** A card inviting others would link here; nothing else on the page does. */
const membersLink = () =>
  document.querySelector(`a[href="${appUrls.groupSettings(TEST_GROUP.id, "members")}"]`);
const emptyToday = () => document.querySelector("[data-empty-today]");
const welcome = () => document.querySelector("[data-welcome-card]");
const heading = () => page.getByRole("heading", { name: "Timeline", level: 1 });
const easyView = () => document.querySelector("[data-easy-timeline]");
const easyToday = () => document.querySelector("[data-easy-today]");
const quickField = () => document.querySelector("[data-quick-entry] textarea");

beforeEach(() => localStorage.clear());
afterEach(() => closeQuickEntry());

describe("the setter", () => {
  test("a lone owner's full timeline has none of the cards", async () => {
    await open([joined()]);
    await expect.element(heading()).toBeVisible();
    await expect.poll(emptyToday).not.toBeNull();
    expect(setupCard()).toBeNull();
    expect(welcome()).toBeNull();
    expect(membersLink()).toBeNull();
  });

  test("a lone owner's easy timeline has none of them", async () => {
    chooseEasyMode();
    await open([joined()]);
    await expect.poll(easyToday).not.toBeNull();
    await expect.poll(() => document.querySelector("[data-quick-entry] textarea")).not.toBeNull();
    expect(setupCard()).toBeNull();
    expect(welcome()).toBeNull();
    expect(membersLink()).toBeNull();
  });

  test("once someone else joins, no welcome comes", async () => {
    const device = await open([joined()]);
    await expect.poll(emptyToday).not.toBeNull();
    const helper = fx.user({ name: "Jo Marsh" });
    await device.sync([helper, fx.member({ userId: helper.id, createdAt: hoursAgo(0.5) })]);
    await device.settle();
    expect(welcome()).toBeNull();
  });
});

describe("the welcome", () => {
  test.each(["owner", "admin", "caretaker", "viewer"] as const)(
    "an invited %s gets it on the full timeline, with nothing to do in it",
    async (role) => {
      await open(invited(role));
      await expect.poll(welcome).not.toBeNull();
      expect(easyView()).toBeNull();
      expect(welcome()?.querySelectorAll("a")).toHaveLength(0);
      expect(welcome()?.querySelectorAll("button")).toHaveLength(1);
      expect(setupCard()).toBeNull();
      expect(membersLink()).toBeNull();
    },
  );

  test.each(["easy_helper", "easy_viewer"] as const)("%s gets it on the easy timeline", async (role) => {
    await open(invited(role));
    await expect.poll(welcome).not.toBeNull();
    expect(easyView()?.contains(welcome())).toBe(true);
    expect(welcome()?.querySelectorAll("a")).toHaveLength(0);
    expect(setupCard()).toBeNull();
  });

  test.each(["caretaker", "viewer"] as const)("an invited %s in Easy mode gets it too", async (role) => {
    chooseEasyMode();
    await open(invited(role));
    await expect.poll(welcome).not.toBeNull();
    expect(easyView()?.contains(welcome())).toBe(true);
    expect(setupCard()).toBeNull();
  });

  test("an invited caretaker dismisses it, and it stays gone after a reload", async () => {
    const fixtures = invited("caretaker");
    const first = await open(fixtures);
    await expect.poll(welcome).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Dismiss welcome" }));
    await expect.poll(welcome).toBeNull();
    await first.screen.unmount();

    await open(fixtures);
    await expect.element(heading()).toBeVisible();
    await expect.poll(emptyToday).not.toBeNull();
    expect(welcome()).toBeNull();
  });

  test("dismissing it on the easy timeline survives a reload", async () => {
    const fixtures = invited("easy_viewer");
    const first = await open(fixtures);
    await expect.poll(welcome).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Dismiss welcome" }));
    await expect.poll(welcome).toBeNull();
    await first.screen.unmount();

    await open(fixtures);
    await expect.poll(easyView).not.toBeNull();
    await expect.poll(easyToday).not.toBeNull();
    expect(welcome()).toBeNull();
  });

  test("past 14 days there's no welcome", async () => {
    await open(invited("easy_helper", hoursAgo(24 * 14 + 1)));
    await expect.poll(easyView).not.toBeNull();
    await expect.poll(easyToday).not.toBeNull();
    expect(welcome()).toBeNull();
  });

  test("an earliest member who's no longer an owner gets it, and nothing in its place once it's dismissed", async () => {
    const device = await open([joined("admin")]);
    await expect.poll(welcome).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Dismiss welcome" }));
    await expect.poll(welcome).toBeNull();
    await device.settle();
    expect(setupCard()).toBeNull();
    expect(membersLink()).toBeNull();
  });
});

// B-629: the dismiss button leaves with its card, so focus moves on instead of falling to the body.
describe("focus after dismissing", () => {
  const dismissByKeyboard = async () => {
    page.getByRole("button", { name: "Dismiss welcome" }).element().focus();
    await userEvent.keyboard("{Enter}");
  };

  test("a caretaker's goes to the Timeline heading", async () => {
    await open(invited("caretaker"));
    await expect.poll(welcome).not.toBeNull();
    await dismissByKeyboard();
    await expect.poll(welcome).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(heading().element());
  });

  test("a viewer's goes to the Timeline heading", async () => {
    await open(invited("viewer"));
    await expect.poll(welcome).not.toBeNull();
    await dismissByKeyboard();
    await expect.poll(welcome).toBeNull();
    expect(document.activeElement).toBe(heading().element());
  });

  test("in the easy view, a caretaker's goes to the box", async () => {
    chooseEasyMode();
    await open(invited("caretaker"));
    await expect.poll(welcome).not.toBeNull();
    await dismissByKeyboard();
    await expect.poll(welcome).toBeNull();
    expect(document.activeElement).toBe(quickField());
  });

  test("an Easy viewer's goes to the name heading", async () => {
    await open(invited("easy_viewer"));
    await expect.poll(welcome).not.toBeNull();
    await dismissByKeyboard();
    await expect.poll(welcome).toBeNull();
    expect(document.activeElement).toBe(easyView()?.querySelector("h1"));
  });
});

// Quick entry is the Jot window (the group layout's), not a box on the full timeline.
describe("the full timeline and Jot", () => {
  test("a caretaker's full timeline has no quick-entry box; Add an entry on the empty Today opens Jot", async () => {
    await open(invited("caretaker"));
    await expect.element(heading()).toBeVisible();
    const add = page.getByRole("button", { name: "Add an entry" });
    await expect.element(add).toBeVisible();
    expect(quickField()).toBeNull();
    expect(page.getByRole("textbox", { name: "What happened?" }).query()).toBeNull();
    expect(quickEntryIsOpen()).toBe(false);

    await userEvent.click(add);
    await expect.poll(quickEntryIsOpen).toBe(true);
    // The box is the Jot window's (the frame's sheet), not the page's.
    await expect.poll(() => quickField()?.closest("dialog, [role=dialog]")).toBeTruthy();
    expect(document.querySelector("main [data-quick-entry]")).toBeNull();
  });
});
