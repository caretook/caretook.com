import type { OfferedNudge } from "~/lib/app-shell/setupNudges";
import type { DeviceRoute } from "../../../../../test/device";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Link } from "react-router";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { SETUP_NUDGE_INTERVAL_MS } from "~/lib/app-shell/setupNudges";
import { apiCalls, refusal } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { fixClock } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { CONNECTED_TIMEOUT_MS } from "./useConnected";
import { forgetShownNudges } from "./useSetupNudges";

// The connect-assistant nudge, next in the setup nudges' rotation, against a
// stand-in for `connector.listMine` (`useConnected`): shown only to someone
// known to have no assistant connected to this group, asked for only when
// it's next, and asked again on focus. While it's asked the slot waits; unknown
// passes it to contact (retired but in those tests). The order and timing are
// `setupNudges.test.ts`'s and `setupNudges.browser.test.tsx`'s.

/** Another group the user set up. */
const LOU = { id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b02", recipient: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c02" };
const louGroup = [
  fx.group({ id: LOU.id, name: "Moreno Family 2" }),
  fx.recipient({ id: LOU.recipient, groupId: LOU.id, name: "Lou Moreno", preferredName: "Grandpa Lou" }),
  fx.member({ userId: TEST_USER.id, groupId: LOU.id, role: "owner" }),
];

const TIMELINE = appUrls.timeline(TEST_GROUP.id);
const ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId/timeline",
    module: { default: () => <Link to={appUrls.timeline(LOU.id)}>Grandpa Lou</Link> },
  },
  { path: "/app/groups/:groupId/settings/assistants", module: { default: () => <p>Assistants page</p> } },
];

const LIST = "connector.listMine";
/** The nudge last shown for the group. */
const LAST = `caretook:settings:${TEST_USER.id}:nudge-last:${TEST_GROUP.id}`;
/** A live grant, as far as the nudge reads one. */
const grant = (groupId: string) => ({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1d01", groupId });

/** The setup pages opened in both groups, and these nudges retired. */
const knownSettings = (...retired: OfferedNudge[]) => {
  const setup = { opened: true, retired };
  localStorage.setItem(
    `caretook:settings:${TEST_USER.id}`,
    JSON.stringify({ groupSetup: { [TEST_GROUP.id]: setup, [LOU.id]: setup } }),
  );
  localStorage.setItem(`caretook:settings:${TEST_USER.id}:known`, "true");
};

/** The device on the Timeline, with `listMine` answered by `answer`; counts its calls. */
const open = async (answer: () => unknown) => {
  const calls = apiCalls();
  const device = await renderWithDevice({
    route: ROUTES,
    url: TIMELINE,
    noSetupRecord: true,
    fixtures: louGroup,
    api: calls.record({ [LIST]: answer }),
  });
  return { device, reads: () => calls.of(LIST).length };
};

/** Answers held until released, in the order they were asked for. */
const heldAnswers = () => {
  const held: ((grants: unknown[]) => void)[] = [];
  return {
    answer: () => new Promise<unknown[]>((resolve) => held.push(resolve)),
    release: (call: number, grants: unknown[]) => held[call]?.(grants),
  };
};

const connect = getByCss('[role=alertdialog][data-setup-nudge="connect"]');
const contact = getByCss('[role=alertdialog][data-setup-nudge="contact"]');
const anyNudge = () => document.querySelector("[data-setup-nudge]");
const focus = () => window.dispatchEvent(new Event("focus"));
const setVisible = (state: DocumentVisibilityState) => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  forgetShownNudges();
  knownSettings("help", "entry", "invite", "contact");
});
afterEach(() => vi.restoreAllMocks());

describe("the connect nudge", () => {
  test("with no grant for this group (one for another doesn't count), it shows; Open reaches Assistants", async () => {
    const { device } = await open(() => [grant(LOU.id)]);
    await expect.element(connect).toBeVisible();
    await userEvent.click(connect.getByRole("button", { name: "Open" }));
    await expect.poll(device.location).toBe(appUrls.groupSettings(TEST_GROUP.id, "assistants"));
    await expect.element(page.getByText("Assistants page")).toBeVisible();
    await expect.element(connect).not.toBeInTheDocument();
  });

  test.each<[string, () => unknown]>([
    ["a grant for this group", () => [grant(TEST_GROUP.id)]],
    [
      "no connection",
      () => {
        throw new TypeError("Failed to fetch (offline)");
      },
    ],
    ["a refused read", () => refusal("connectorGrantService:notAllowed")],
  ])("with %s, none shows", async (_, answer) => {
    const { device, reads } = await open(answer);
    await expect.poll(reads).toBe(1);
    await device.settle();
    expect(anyNudge()).toBeNull();
  });

  test("with another nudge next (invite, after help), connections aren't read, on focus either", async () => {
    knownSettings("entry", "contact");
    const { device, reads } = await open(() => []);
    await expect.element(getByCss('[data-setup-nudge="help"]')).toBeVisible();
    focus();
    await device.settle();
    expect(reads()).toBe(0);
  });

  test.each([
    ["shows connect, and not contact, once there's none", [], connect],
    ["passes to contact once there's one", [grant(TEST_GROUP.id)], contact],
  ])("at login, a slow answer holds the slot and %s", async (_, grants, shown) => {
    knownSettings("help", "entry", "invite");
    const server = heldAnswers();
    const { device, reads } = await open(server.answer);
    await expect.poll(reads).toBe(1);
    await device.settle();
    expect(anyNudge()).toBeNull();
    expect(localStorage.getItem(LAST)).toBeNull();
    server.release(0, grants);
    await expect.element(shown).toBeVisible();
  });

  test("offline, the slot passes to contact", async () => {
    knownSettings("help", "entry", "invite");
    await open(() => {
      throw new TypeError("Failed to fetch (offline)");
    });
    await expect.element(contact).toBeVisible();
  });

  test("with no answer in time, contact shows; the late answer is kept for the next slot", async () => {
    fixClock();
    knownSettings("help", "entry", "invite");
    const server = heldAnswers();
    const { device, reads } = await open(server.answer);
    await expect.poll(reads).toBe(1);
    vi.advanceTimersByTime(CONNECTED_TIMEOUT_MS);
    await expect.element(contact).toBeVisible();
    server.release(0, []);
    await device.settle();
    await expect.element(contact).toBeVisible();
    await userEvent.click(contact.getByRole("button", { name: "Dismiss" }));
    await expect.element(contact).not.toBeInTheDocument();
    vi.advanceTimersByTime(SETUP_NUDGE_INTERVAL_MS);
    await expect.element(connect).toBeVisible();
    expect(reads()).toBe(1);
  });

  test.each([
    ["a focus", false],
    ["coming back to the tab", true],
  ])("%s at a due slot doesn't skip connect while it's read again", async (_, away) => {
    fixClock();
    knownSettings("help", "entry", "invite");
    localStorage.setItem(LAST, "contact");
    sessionStorage.setItem(`caretook:setup-nudge-session:${TEST_USER.id}`, "1");
    localStorage.setItem(`caretook:settings:${TEST_USER.id}:nudge-shown`, String(Date.now()));
    const server = heldAnswers();
    const { device, reads } = await open(server.answer);
    await expect.poll(reads).toBe(1);
    server.release(0, []);
    await device.settle();
    expect(anyNudge()).toBeNull();
    if (away) setVisible("hidden");
    // The date moves on and no timer runs, as asleep.
    vi.setSystemTime(Date.now() + SETUP_NUDGE_INTERVAL_MS);
    if (away) setVisible("visible");
    focus();
    await expect.poll(reads).toBe(2);
    await device.settle();
    expect(anyNudge()).toBeNull();
    server.release(1, []);
    await expect.element(connect).toBeVisible();
  });

  test("visible again and never focused, the slot isn't held for good", async () => {
    fixClock();
    knownSettings("help", "entry", "invite");
    const server = heldAnswers();
    const { device, reads } = await open(server.answer);
    await expect.poll(reads).toBe(1);
    setVisible("hidden");
    await device.settle();
    setVisible("visible");
    await device.settle();
    expect(anyNudge()).toBeNull();
    vi.advanceTimersByTime(CONNECTED_TIMEOUT_MS);
    await expect.element(contact).toBeVisible();
  });

  test("connected in another tab while it shows, with contact next, it goes", async () => {
    knownSettings("help", "entry", "invite");
    let grants: unknown[] = [];
    const { reads } = await open(() => grants);
    await expect.element(connect).toBeVisible();
    grants = [grant(TEST_GROUP.id)];
    focus();
    await expect.poll(reads).toBe(2);
    await expect.element(connect).not.toBeInTheDocument();
  });

  test("dismissed, with contact next, it isn't read on focus", async () => {
    knownSettings("help", "entry", "invite");
    const { device, reads } = await open(() => []);
    await userEvent.click(connect.getByRole("button", { name: "Dismiss" }));
    await expect.element(connect).not.toBeInTheDocument();
    await device.settle();
    focus();
    await device.settle();
    expect(reads()).toBe(1);
  });

  test("focus reads again: once disconnected, it shows", async () => {
    let grants = [grant(TEST_GROUP.id)];
    const { device, reads } = await open(() => grants);
    await expect.poll(reads).toBe(1);
    await device.settle();
    expect(anyNudge()).toBeNull();
    grants = [];
    focus();
    await expect.element(connect).toBeVisible();
    expect(reads()).toBe(2);
  });

  test("connected in another tab while it shows, it goes once that's known, not while it's unknown", async () => {
    const server = heldAnswers();
    const { device, reads } = await open(server.answer);
    await expect.poll(reads).toBe(1);
    server.release(0, []);
    await expect.element(connect).toBeVisible();
    focus();
    await expect.poll(reads).toBe(2);
    await device.settle();
    await expect.element(connect).toBeVisible();
    server.release(1, [grant(TEST_GROUP.id)]);
    await expect.element(connect).not.toBeInTheDocument();
  });

  test("a link or field taking focus doesn't read again", async () => {
    const { device, reads } = await open(() => [grant(TEST_GROUP.id)]);
    await expect.poll(reads).toBe(1);
    const link = page.getByRole("link", { name: "Grandpa Lou" });
    (link.element() as HTMLElement).focus();
    await expect.element(link).toHaveFocus();
    await device.settle();
    expect(reads()).toBe(1);
  });

  test("back from connecting in another tab, an hour on, the old answer doesn't show it", async () => {
    fixClock();
    let grants: unknown[] = [];
    const { device, reads } = await open(() => grants);
    await expect.element(connect).toBeVisible();
    await userEvent.click(connect.getByRole("button", { name: "Dismiss" }));
    await expect.element(connect).not.toBeInTheDocument();

    setVisible("hidden");
    grants = [grant(TEST_GROUP.id)];
    await device.settle();
    vi.advanceTimersByTime(SETUP_NUDGE_INTERVAL_MS);
    setVisible("visible");
    await device.settle();
    expect(anyNudge()).toBeNull();
    focus();
    await expect.poll(reads).toBe(2);
    await device.settle();
    expect(anyNudge()).toBeNull();
  });

  test("a slow earlier read doesn't overwrite a later one", async () => {
    const server = heldAnswers();
    const { device, reads } = await open(server.answer);
    await expect.poll(reads).toBe(1);
    focus();
    await expect.poll(reads).toBe(2);
    server.release(1, [grant(TEST_GROUP.id)]);
    await device.settle();
    server.release(0, []);
    await device.settle();
    expect(anyNudge()).toBeNull();
  });

  test("a group never shows the answer read for another", async () => {
    const server = heldAnswers();
    const { device, reads } = await open(server.answer);
    await expect.poll(reads).toBe(1);
    await userEvent.click(page.getByRole("link", { name: "Grandpa Lou" }));
    await expect.poll(device.location).toBe(appUrls.timeline(LOU.id));
    await expect.poll(reads).toBe(2);
    server.release(0, []);
    await device.settle();
    expect(anyNudge()).toBeNull();
    server.release(1, []);
    await expect.element(connect).toBeVisible();
    await userEvent.click(connect.getByRole("button", { name: "Open" }));
    await expect.poll(device.location).toBe(appUrls.groupSettings(LOU.id, "assistants"));
  });
});
