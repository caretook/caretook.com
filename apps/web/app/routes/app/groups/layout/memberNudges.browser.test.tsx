import type { OfferedNudge } from "~/lib/app-shell/setupNudges";
import type { DeviceRoute } from "../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../test/fixtures";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { SETUP_WINDOW_DAYS } from "~/lib/app-shell/gettingStarted";
import { SETUP_NUDGE_FOLLOW_UP_MS } from "~/lib/app-shell/setupNudges";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { fx, hoursAgo, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { fixClock } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { dismissWelcomeInSettings, EARLIER_OWNER, invitedHere } from "../timeline/timelineWorld";
import { forgetShownNudges } from "./useSetupNudges";

// The nudges of a member who was invited (the group has an earlier owner):
// by role, once they dismissed the welcome, done by their own contact details
// in this group and their own entry. The group's pages are stand-ins; the
// order and timing rules are `setupNudges.test.ts`'s.

const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/timeline", module: { default: () => <p>Timeline page</p> } },
  { path: "/app/groups/:groupId/entries/:entryId", module: { default: () => <p>Entry page</p> } },
  { path: "/app/groups/:groupId/settings/members", module: { default: () => <p>Members page</p> } },
];
const LIST = "connector.listMine";

/** Another group of yours, where your membership gives everything. */
const OTHER_GROUP = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b02";
const otherGroup = [
  fx.group({ id: OTHER_GROUP, name: "Moreno Family 2" }),
  fx.member({
    userId: TEST_USER.id,
    groupId: OTHER_GROUP,
    relationship: "Grandchild",
    sharedFields: '["phones"]',
  }),
  fx.note({ groupId: OTHER_GROUP }),
];

/** What this device knows: the account's settings (`dismissed`: the welcome's), as the server has answered. */
const settingsKnown = ({ dismissed = true } = {}) => {
  if (dismissed) dismissWelcomeInSettings();
  else localStorage.setItem(`caretook:settings:${TEST_USER.id}`, "{}");
  localStorage.setItem(`caretook:settings:${TEST_USER.id}:known`, "true");
};

/** The timeline page as an invited member, with `mine` as their membership; counts assistant reads. */
const open = async ({
  role = "caretaker",
  mine = invitedHere(role),
  fixtures,
}: { role?: GroupRole; mine?: Fixtures; fixtures?: Fixtures } = {}) => {
  const calls = apiCalls();
  const device = await renderWithDevice({
    route: ROUTES,
    url: appUrls.timeline(TEST_GROUP.id),
    role: null,
    noSetupRecord: true,
    fixtures: [EARLIER_OWNER, mine, fixtures],
    api: calls.record({ [LIST]: () => [] }),
  });
  return { device, reads: () => calls.of(LIST).length };
};

/** Their membership, with these columns over an invited caretaker's. */
const caretakerWith = (over: Partial<Parameters<typeof fx.member>[0]>) =>
  fx.member({ userId: TEST_USER.id, role: "caretaker", createdAt: hoursAgo(1), ...over });

const nudge = (which: OfferedNudge) => getByCss(`[role=alertdialog][data-setup-nudge="${which}"]`);
const anyNudge = () => document.querySelector("[data-setup-nudge]");
const dontAskAgain = (which: OfferedNudge) =>
  userEvent.click(nudge(which).getByRole("button", { name: "Don't ask again" }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  forgetShownNudges();
  settingsKnown();
});
afterEach(() => vi.restoreAllMocks());

describe("an invited member's nudges", () => {
  test("a caretaker gets contact, whatever they share elsewhere; Open reaches Members", async () => {
    const { device } = await open({ fixtures: otherGroup });
    await userEvent.click(nudge("contact").getByRole("button", { name: "Open" }));
    await expect.poll(device.location).toBe(appUrls.groupSettings(TEST_GROUP.id, "members"));
    await expect.element(page.getByText("Members page")).toBeVisible();
    await expect.element(nudge("contact")).not.toBeInTheDocument();
  });

  test("after contact's Don't ask again, entry follows, with someone else's entry there; Open starts a note", async () => {
    fixClock();
    const { device, reads } = await open({ fixtures: fx.note({ createdBy: EARLIER_OWNER.id }) });
    await expect.element(nudge("contact")).toBeVisible();
    await dontAskAgain("contact");
    await expect.element(nudge("contact")).not.toBeInTheDocument();
    await device.settle();
    expect(anyNudge()).toBeNull();

    vi.advanceTimersByTime(SETUP_NUDGE_FOLLOW_UP_MS);
    await userEvent.click(nudge("entry").getByRole("button", { name: "Open" }));
    await expect.poll(device.location).toBe(appUrls.newEntry(TEST_GROUP.id, "note"));
    await expect.element(page.getByText("Entry page")).toBeVisible();
    expect(reads()).toBe(0);
  });

  test.each([
    ["a field shared", { sharedFields: '["phones"]' }],
    ["a relationship given", { sharedFields: "[]", relationship: "Friend" }],
  ])("with %s, entry comes first", async (_, over) => {
    await open({ mine: caretakerWith(over) });
    await expect.element(nudge("entry")).toBeVisible();
  });

  test.each([
    ["nothing shared", { sharedFields: "[]", relationship: null }],
    ["a blank relationship", { sharedFields: "[]", relationship: " " }],
    ["sharing that can't be read", { sharedFields: "[" }],
  ])("with %s, contact still shows", async (_, over) => {
    await open({ mine: caretakerWith(over) });
    await expect.element(nudge("contact")).toBeVisible();
  });

  test("details shared and an own entry logged: none, and connections are never read", async () => {
    const { device, reads } = await open({
      mine: caretakerWith({ sharedFields: '["email"]' }),
      fixtures: fx.note(),
    });
    await device.settle();
    expect(anyNudge()).toBeNull();
    window.dispatchEvent(new Event("focus"));
    await device.settle();
    expect(anyNudge()).toBeNull();
    expect(reads()).toBe(0);
  });

  test("a deleted entry, one written automatically and one in another group don't count as theirs", async () => {
    const med = fx.medication();
    await open({
      mine: caretakerWith({ relationship: "Friend" }),
      fixtures: [
        otherGroup,
        med,
        fx.note({ deletedAt: hoursAgo(1) }),
        fx.medicationChange({ medicationId: med.id }),
      ],
    });
    await expect.element(nudge("entry")).toBeVisible();
  });

  test.each<[GroupRole, OfferedNudge]>([
    ["easy_helper", "entry"],
    ["viewer", "contact"],
  ])("%s gets only %s", async (role, only) => {
    fixClock();
    const { device, reads } = await open({ role });
    await expect.element(nudge(only)).toBeVisible();
    await dontAskAgain(only);
    await expect.element(nudge(only)).not.toBeInTheDocument();
    vi.advanceTimersByTime(SETUP_NUDGE_FOLLOW_UP_MS);
    await device.settle();
    expect(anyNudge()).toBeNull();
    expect(reads()).toBe(0);
  });

  test("an Easy helper's entry Open reaches a new note", async () => {
    const { device } = await open({ role: "easy_helper" });
    await userEvent.click(nudge("entry").getByRole("button", { name: "Open" }));
    await expect.poll(device.location).toBe(appUrls.newEntry(TEST_GROUP.id, "note"));
  });

  test("an Easy viewer gets none", async () => {
    const { device } = await open({ role: "easy_viewer" });
    await device.settle();
    expect(anyNudge()).toBeNull();
  });

  test.each([
    ["an hour ago", 1],
    ["before the welcome's window", (SETUP_WINDOW_DAYS + 1) * 24],
  ])("the welcome not dismissed, joined %s: none", async (_, hours) => {
    settingsKnown({ dismissed: false });
    const { device } = await open({ mine: caretakerWith({ createdAt: hoursAgo(hours) }) });
    await device.settle();
    expect(anyNudge()).toBeNull();
  });

  test("dismissed long ago, before there were nudges: they get them", async () => {
    await open({ mine: caretakerWith({ createdAt: hoursAgo((SETUP_WINDOW_DAYS + 1) * 24) }) });
    await expect.element(nudge("contact")).toBeVisible();
  });

  test.each([320, 420])("the contact nudge fits a %d px phone, its buttons in reach", async (width) => {
    await open();
    await page.viewport(width, 800);
    await expect.element(nudge("contact")).toBeVisible();
    const box = nudge("contact").element().getBoundingClientRect();
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(width);
    for (const b of nudge("contact").getByRole("button").elements()) {
      const r = b.getBoundingClientRect();
      expect(r.left).toBeGreaterThanOrEqual(box.left);
      expect(r.right).toBeLessThanOrEqual(box.right);
    }
  });
});
