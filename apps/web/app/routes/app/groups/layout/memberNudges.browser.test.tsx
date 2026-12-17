import type { OfferedNudge } from "~/lib/app-shell/setupNudges";
import type { DeviceRoute } from "../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../test/fixtures";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { JOT } from "~/components/quick-entry/quickEntryCopy";
import { appUrls } from "~/lib/app-shell/appUrls";
import { inviteNudgeState } from "~/lib/app-shell/retireNudge";
import { SETUP_WINDOW_DAYS } from "~/lib/app-shell/setupWindow";
import { SETUP_NUDGE_FOLLOW_UP_MS, SETUP_NUDGE_INTERVAL_MS } from "~/lib/app-shell/setupNudges";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { apiCalls } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { fx, hoursAgo, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { fixClock, TEST_NOW } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { dismissWelcomeInSettings, EARLIER_OWNER } from "../timeline/timelineWorld";
import { forgetShownNudges } from "./useSetupNudges";

// The nudges of a member who was invited (the group has an earlier owner):
// by role, whether or not they dismissed the welcome, done by their own contact details
// in this group and their own entry. The group's pages are stand-ins; the
// order and timing rules are `setupNudges.test.ts`'s.

/** A stand-in with a control, so focus has somewhere to come from (and to be put back to). */
function TimelinePage() {
  return <button type="button">Timeline page</button>;
}

const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/timeline", module: { default: TimelinePage } },
  { path: "/app/settings/contact", module: { default: () => <p>Contact page</p> } },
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

/**
 * What this device knows: the account's settings (`dismissed`: the
 * welcome's; else its page was opened), as the server has answered.
 */
const settingsKnown = ({ dismissed = true } = {}) => {
  if (dismissed) dismissWelcomeInSettings();
  else
    localStorage.setItem(
      `caretook:settings:${TEST_USER.id}`,
      JSON.stringify({ groupSetup: { [TEST_GROUP.id]: { opened: true } } }),
    );
  localStorage.setItem(`caretook:settings:${TEST_USER.id}:known`, "true");
};

/** Your membership, invited two days ago: entry is due (from the day after joining). */
const invitedHere = (role: GroupRole) => fx.member({ userId: TEST_USER.id, role, createdAt: hoursAgo(48) });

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
  fx.member({ userId: TEST_USER.id, role: "caretaker", createdAt: hoursAgo(48), ...over });

const nudge = (which: OfferedNudge) => getByCss(`[role=alertdialog][data-setup-nudge="${which}"]`);
const anyNudge = () => document.querySelector("[data-setup-nudge]");
const dontAskAgain = (which: OfferedNudge) =>
  userEvent.click(nudge(which).getByRole("button", { name: "Don't ask again" }));

const jotSheet = () => page.getByRole("dialog", { name: JOT, exact: true });
const jotField = () => jotSheet().getByRole("textbox");
const motion = async (value: "reduce" | "no-preference") => {
  const session = cdp() as { send: (method: string, params: unknown) => Promise<unknown> };
  await session.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value }],
  });
};
/** Past every focus move left over from the toast: it has gone, and frames have passed since. */
const toastGone = async (which: OfferedNudge) => {
  await expect.element(nudge(which)).not.toBeInTheDocument();
  for (let i = 0; i < 15; i++) await new Promise(requestAnimationFrame);
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  forgetShownNudges();
  settingsKnown();
});
afterEach(async () => {
  closeQuickEntry();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await motion("no-preference");
});

describe("an invited member's nudges", () => {
  test("a caretaker gets contact, whatever they share elsewhere; Open reaches your contact details", async () => {
    const { device } = await open({ fixtures: [otherGroup, fx.note()] });
    await userEvent.click(nudge("contact").getByRole("button", { name: "Open" }));
    await expect.poll(device.location).toBe(appUrls.settings("contact"));
    await expect.element(page.getByText("Contact page")).toBeVisible();
    await expect.element(nudge("contact")).not.toBeInTheDocument();
  });

  test("entry comes first, with someone else's entry there: its Open opens Jot, and connections aren't read", async () => {
    const { device, reads } = await open({ fixtures: fx.note({ createdBy: EARLIER_OWNER.id }) });
    await userEvent.click(nudge("entry").getByRole("button", { name: "Open" }));
    await expect.element(jotSheet()).toBeVisible();
    expect(device.location()).toBe(appUrls.timeline(TEST_GROUP.id));
    expect(reads()).toBe(0);
  });

  test("an hour on, the other one shows rather than the last; after entry's Don't ask again, contact follows", async () => {
    fixClock();
    const { device } = await open();
    for (const which of ["entry", "contact"] as const) {
      await expect.element(nudge(which)).toBeVisible();
      await userEvent.click(nudge(which).getByRole("button", { name: "Dismiss" }));
      await expect.element(nudge(which)).not.toBeInTheDocument();
      vi.advanceTimersByTime(SETUP_NUDGE_INTERVAL_MS);
    }
    await expect.element(nudge("entry")).toBeVisible();
    await dontAskAgain("entry");
    await expect.element(nudge("entry")).not.toBeInTheDocument();
    await device.settle();
    expect(anyNudge()).toBeNull();
    vi.advanceTimersByTime(SETUP_NUDGE_FOLLOW_UP_MS);
    await expect.element(nudge("contact")).toBeVisible();
  });

  test("with a relationship given and an own entry logged, none", async () => {
    const { device } = await open({
      mine: caretakerWith({ sharedFields: "[]", relationship: "Friend" }),
      fixtures: fx.note(),
    });
    await device.settle();
    expect(anyNudge()).toBeNull();
  });

  test.each([
    ["nothing shared", { sharedFields: "[]", relationship: null }],
    ["a blank relationship", { sharedFields: "[]", relationship: " " }],
    ["sharing that can't be read", { sharedFields: "[" }],
  ])("with %s, contact still shows", async (_, over) => {
    await open({ mine: caretakerWith(over), fixtures: fx.note() });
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

  describe.each<GroupRole>(["caretaker", "easy_helper"])("%s's entry Open", (role) => {
    const mine = role === "caretaker" ? caretakerWith({ relationship: "Friend" }) : invitedHere(role);

    test.each([
      ["a click", "no-preference"],
      ["a key", "reduce"],
    ] as const)(
      "by %s (motion: %s) opens Jot over the page, its field focused and kept once the toast has gone",
      async (press, reduced) => {
        await motion(reduced);
        const { device } = await open({ role, mine });
        const openButton = nudge("entry").getByRole("button", { name: "Open" });
        await expect.element(openButton).toBeVisible();
        await userEvent.click(page.getByRole("button", { name: "Timeline page" }));
        if (press === "a click") await userEvent.click(openButton);
        else {
          (openButton.element() as HTMLElement).focus();
          await userEvent.keyboard("{Enter}");
        }
        await expect.element(jotField()).toHaveFocus();
        await toastGone("entry");
        expect(document.activeElement).toBe(jotField().element());
        expect(device.location()).toBe(appUrls.timeline(TEST_GROUP.id));
      },
    );

    if (role === "caretaker")
      test("focuses the field inside the press itself, as a phone's keyboard needs", async () => {
        await open({ role, mine });
        const openButton = nudge("entry").getByRole("button", { name: "Open" });
        await expect.element(openButton).toBeVisible();
        (openButton.element() as HTMLElement).click();
        expect(document.activeElement?.closest("[role=dialog]")).not.toBeNull();
        expect(document.activeElement).toBe(jotField().element());
      });
  });

  test("an Easy helper who joined today gets entry as the next day starts, with the page left open; its Open opens Jot", async () => {
    fixClock();
    const mine = fx.member({ userId: TEST_USER.id, role: "easy_helper", createdAt: hoursAgo(0) });
    const { device } = await open({ mine });
    await device.settle();
    expect(anyNudge()).toBeNull();
    const today = new Date(TEST_NOW);
    const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime();
    vi.advanceTimersByTime(midnight - TEST_NOW);
    // Seen before the click: the click focuses the window, which looks again too.
    await expect.element(nudge("entry")).toBeVisible();
    await userEvent.click(nudge("entry").getByRole("button", { name: "Open" }));
    await expect.element(jotField()).toHaveFocus();
  });

  test("an invited admin's invite message asks for the invite form, and its Open alone retires nothing", async () => {
    const mine = caretakerWith({ role: "admin", relationship: "Friend" });
    const { device } = await open({ role: "admin", mine, fixtures: fx.note() });
    await userEvent.click(nudge("invite").getByRole("button", { name: "Open" }));
    await expect.poll(device.location).toBe(appUrls.inviteMember(TEST_GROUP.id));
    await expect.element(page.getByText("Members page")).toBeVisible();
    const retired = () =>
      (
        JSON.parse(localStorage.getItem(`caretook:settings-pending:${TEST_USER.id}`) ?? "null") as {
          groupSetup?: Record<string, { retired?: string[] }>;
        } | null
      )?.groupSetup?.[TEST_GROUP.id]?.retired;
    expect(retired()).toBeUndefined();
    // The form retires it once open, told by the link which arrival it is.
    expect(device.locationState()).toEqual(inviteNudgeState(TEST_USER.id));
  });

  test("on the demo, a visitor who joined today gets entry at once, and no contact after it", async () => {
    vi.stubEnv("APP_ENV", "demo");
    fixClock();
    const { device } = await open({ mine: caretakerWith({ createdAt: hoursAgo(0) }) });
    await expect.element(nudge("entry")).toBeVisible();
    await dontAskAgain("entry");
    await expect.element(nudge("entry")).not.toBeInTheDocument();
    vi.advanceTimersByTime(SETUP_NUDGE_FOLLOW_UP_MS);
    await device.settle();
    expect(anyNudge()).toBeNull();
  });

  test("an Easy viewer gets none", async () => {
    const { device } = await open({ role: "easy_viewer" });
    await device.settle();
    expect(anyNudge()).toBeNull();
  });

  test("the welcome not dismissed, joined before the welcome's window: they get them", async () => {
    settingsKnown({ dismissed: false });
    await open({ mine: caretakerWith({ createdAt: hoursAgo((SETUP_WINDOW_DAYS + 1) * 24) }) });
    await expect.element(nudge("entry")).toBeVisible();
  });

  test("dismissed long ago, before there were nudges: they get them", async () => {
    await open({ mine: caretakerWith({ createdAt: hoursAgo((SETUP_WINDOW_DAYS + 1) * 24) }) });
    await expect.element(nudge("entry")).toBeVisible();
  });

  test("the contact nudge fits a 320 px phone, its buttons in reach", async () => {
    const width = 320;
    await open({ fixtures: fx.note() });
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
