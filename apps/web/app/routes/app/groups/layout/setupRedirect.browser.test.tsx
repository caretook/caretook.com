import type { GroupRole } from "../../../../../test/fixtures";
import type { DeviceOptions, DeviceRoute } from "../../../../../test/device";

import { PowerSyncDatabase } from "@powersync/web";
import { Link } from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { forgetSettings } from "~/lib/app-shell/me";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";
import { SETUP_WINDOW_DAYS } from "~/lib/app-shell/setupWindow";
import * as layout from "../setup/layout/route";
import * as providers from "../setup/providers/route";
import * as setupProfile from "../setup/profile/route";
import * as step from "../setup/step/route";
import * as welcomePage from "../welcome/route";
import { forgetSetupRedirects } from "./setupRedirect";

// The first-open redirect (the group layout's middleware, `setupRedirect`),
// on the offline test device: the person who sets the group up opening any
// group page goes to the first unfinished setup step once; Later then opens
// the Timeline, and so does every later open (`opened` is stored, pending
// offline), even when storage refuses writes. An account that opened or
// dismissed the group's setup, and a device that doesn't know the account's
// settings open the page as asked. An invited member, in any role, goes to the
// welcome the same way, if they joined within its window. The rules are
// groupSetup.test.ts's and gettingStarted.test.ts's; the setup pages are setup.browser.test.tsx's. All
// names are fictional.

const ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId/setup",
    module: layout,
    children: [
      { path: "/app/groups/:groupId/setup/contacts", module: providers },
      { path: "/app/groups/:groupId/setup/profile", module: setupProfile },
      { path: "/app/groups/:groupId/setup/:step?", module: step },
    ],
  },
  { path: "/app/groups/:groupId/welcome", module: welcomePage },
  {
    path: "/app/groups/:groupId/timeline",
    module: {
      default: () => (
        <>
          <p>Timeline page</p>
          <Link to={appUrls.planner(TEST_GROUP.id)}>To the planner</Link>
        </>
      ),
    },
  },
  { path: "/app/groups/:groupId/planner", module: { default: () => <p>Planner page</p> } },
];
const TIMELINE = appUrls.timeline(TEST_GROUP.id);
const OTHER_ID = "5d3e2f1a-7b6c-4d8e-9f0a-000000000051";
type GetAll = (sql: string, params?: unknown[]) => Promise<unknown[]>;
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

/** This device knows the account's settings (the server answered before), as given. */
const knownSettings = (settings: object = {}) => {
  localStorage.setItem(`caretook:settings:${TEST_USER.id}`, JSON.stringify(settings));
  localStorage.setItem(`caretook:settings:${TEST_USER.id}:known`, "true");
};

const open = (url: string, options: Partial<DeviceOptions> = {}) =>
  renderWithDevice({ route: ROUTES, url, noSetupRecord: true, ...options });

const setupPage = () => document.querySelector("[data-setup-page]")?.getAttribute("data-setup-page");
const later = () => userEvent.click(getByCss("[data-setup-later]"));

beforeEach(() => {
  // What this page knows of the settings, too: a server's answer in one test isn't the next one's.
  forgetSettings();
  localStorage.clear();
  forgetSetupRedirects();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("a creator's first open", () => {
  test("goes to the providers step, offline; Later opens the Timeline, and the next open stays there", async () => {
    knownSettings();
    const device = await open(TIMELINE);
    await expect.poll(device.location).toBe(appUrls.setup(TEST_GROUP.id, "providers"));
    await expect.poll(setupPage).toBe("providers");

    // This page's own guard forgotten: the stored `opened` is what keeps the Timeline.
    forgetSetupRedirects();
    await later();
    await expect.poll(device.location).toBe(TIMELINE);
    await expect.element(page.getByText("Timeline page")).toBeVisible();
    await device.settle();
    expect(device.location()).toBe(TIMELINE);
  });

  test("from any group page, to the first step not done", async () => {
    knownSettings();
    const device = await open(appUrls.planner(TEST_GROUP.id), {
      fixtures: [fx.provider({ name: "Dr. Imani Castellanos" })],
    });
    await expect.poll(device.location).toBe(appUrls.setup(TEST_GROUP.id, "profile"));
    await expect.poll(setupPage).toBe("profile");
  });

  test("on a new device (no cached settings), once the server answers that it wasn't opened", async () => {
    const device = await open(TIMELINE, { api: { "me.get": () => ({ units: {}, groupSetup: {} }) } });
    await expect.poll(device.location).toBe(appUrls.setup(TEST_GROUP.id, "providers"));
    await expect.poll(setupPage).toBe("providers");
  });

  test("with storage refusing writes, Later still opens the Timeline", async () => {
    knownSettings();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    });
    const device = await open(TIMELINE);
    await expect.poll(setupPage).toBe("providers");
    await later();
    await expect.poll(device.location).toBe(TIMELINE);
    await device.settle();
    expect(device.location()).toBe(TIMELINE);
  });
});

describe("in the installed app, a group whose setup was opened on the web (B-3985)", () => {
  const onWeb = { groupSetup: { [TEST_GROUP.id]: { opened: true } } };

  test("goes to the first unfinished step once, then stays on the Timeline", async () => {
    vi.stubEnv("BUILD_TARGET", "native");
    knownSettings(onWeb);
    const device = await open(TIMELINE, {
      role: null,
      fixtures: [fx.member({ userId: TEST_USER.id, role: "owner", createdAt: hoursAgo(1) })],
    });
    await expect.poll(device.location).toBe(appUrls.setup(TEST_GROUP.id, "providers"));
    await expect.poll(setupPage).toBe("providers");

    // This page's own guard forgotten: the stored `openedInApp` is what keeps the Timeline.
    forgetSetupRedirects();
    await later();
    await expect.poll(device.location).toBe(TIMELINE);
    await expect.element(page.getByText("Timeline page")).toBeVisible();
    await device.settle();
    expect(device.location()).toBe(TIMELINE);
  });
});

describe("opens on the Timeline", () => {
  test("on the demo, for the person who'd set the group up (B-3038)", async () => {
    vi.stubEnv("APP_ENV", "demo");
    knownSettings();
    const device = await open(TIMELINE);
    await expect.element(page.getByText("Timeline page")).toBeVisible();
    await device.settle();
    expect(device.location()).toBe(TIMELINE);
  });

  test("once the account has opened the group's setup (on any device)", async () => {
    knownSettings({ groupSetup: { [TEST_GROUP.id]: { opened: true } } });
    const device = await open(TIMELINE);
    await expect.element(page.getByText("Timeline page")).toBeVisible();
    expect(device.location()).toBe(TIMELINE);
  });

  test("for a group in setupDismissed (the old setup card)", async () => {
    knownSettings({ setupDismissed: [TEST_GROUP.id] });
    const device = await open(TIMELINE);
    await expect.element(page.getByText("Timeline page")).toBeVisible();
    expect(device.location()).toBe(TIMELINE);
  });

  test("on a new device, when the server answers that it was opened elsewhere", async () => {
    const device = await open(TIMELINE, {
      api: { "me.get": () => ({ units: {}, groupSetup: { [TEST_GROUP.id]: { opened: true } } }) },
    });
    await expect.element(page.getByText("Timeline page")).toBeVisible();
    expect(device.location()).toBe(TIMELINE);
  });

  test("on a new device, when settings saying it was dismissed arrive while the facts are read (B-1010)", async () => {
    // The /app middleware's early settings fetch (`startSettings`) landing
    // while the redirect reads the group's facts: the decision is made from
    // what arrived, not the defaults read before.
    const proto = PowerSyncDatabase.prototype as unknown as { getAll: GetAll };
    const realGetAll = proto.getAll;
    vi.spyOn(proto, "getAll").mockImplementation(async function (this: unknown, sql, params) {
      const rows = await realGetAll.call(this, sql, params);
      if (sql.includes("AS joined_at") && localStorage.getItem(`caretook:settings:${TEST_USER.id}`) === null)
        knownSettings({ setupDismissed: [TEST_GROUP.id] });
      return rows;
    });
    const device = await open(TIMELINE);
    await expect.element(page.getByText("Timeline page")).toBeVisible();
    await device.settle();
    expect(device.location()).toBe(TIMELINE);
    expect(setupPage()).toBeUndefined();
  });

  test("when this device has no cached settings (offline, so they can't be known)", async () => {
    const device = await open(TIMELINE);
    await expect.element(page.getByText("Timeline page")).toBeVisible();
    expect(device.location()).toBe(TIMELINE);
    expect(setupPage()).toBeUndefined();
  });
});

describe("an invited member's first open", () => {
  const WELCOME = appUrls.welcome(TEST_GROUP.id);
  const onWelcome = () => document.querySelector("[data-welcome-page]");
  const next = () => userEvent.click(page.getByRole("link", { name: "Next" }));

  /** As a member who joined `hours` ago; the group's setter, an owner, joined before. */
  const openInvited = (
    role: GroupRole,
    { url = TIMELINE, hours = 1, ...options }: { url?: string; hours?: number } & Partial<DeviceOptions> = {},
  ) =>
    open(url, {
      role: null,
      fixtures: [
        fx.user({ id: OTHER_ID, name: "Rosa Lindqvist" }),
        fx.member({ userId: OTHER_ID, role: "owner", createdAt: hoursAgo(24 * 60) }),
        fx.member({ userId: TEST_USER.id, role, createdAt: hoursAgo(hours) }),
      ],
      ...options,
    });
  /** The Timeline is open, and stays so. */
  const staysOnTimeline = async (device: Awaited<ReturnType<typeof open>>) => {
    await expect.element(page.getByText("Timeline page")).toBeVisible();
    await device.settle();
    expect(device.location()).toBe(TIMELINE);
    expect(onWelcome()).toBeNull();
  };
  /** Next, to the Timeline. */
  const passThrough = async (device: Awaited<ReturnType<typeof open>>) => {
    await next();
    await expect.poll(device.location).toBe(TIMELINE);
  };

  // Every role is due the welcome (gettingStarted.test.ts); the owner is the one whose pass-through differs.
  test.each<GroupRole>(["owner", "viewer"])("%s lands on the welcome, once", async (role) => {
    knownSettings();
    const device = await openInvited(role);
    await expect.poll(device.location).toBe(WELCOME);
    await expect.poll(onWelcome).not.toBeNull();
    // This page's own guard forgotten: the stored `opened` is what keeps the Timeline.
    forgetSetupRedirects();
    await passThrough(device);
    await staysOnTimeline(device);
  });

  test("a caretaker lands there from another group page", async () => {
    knownSettings();
    const device = await openInvited("caretaker", { url: appUrls.planner(TEST_GROUP.id) });
    await expect.poll(device.location).toBe(WELCOME);
  });

  test("on a new device, once the server answers that it wasn't opened", async () => {
    const device = await openInvited("caretaker", {
      api: { "me.get": () => ({ units: {}, groupSetup: {} }) },
    });
    await expect.poll(device.location).toBe(WELCOME);
  });

  test("with storage refusing writes, Next still reaches the Timeline", async () => {
    knownSettings();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    });
    const device = await openInvited("caretaker");
    await expect.poll(onWelcome).not.toBeNull();
    await passThrough(device);
    await staysOnTimeline(device);
  });

  test("on the demo, no welcome first (B-3038)", async () => {
    vi.stubEnv("APP_ENV", "demo");
    knownSettings();
    await staysOnTimeline(await openInvited("owner"));
  });

  test("a second open, in a fresh page, isn't redirected", async () => {
    knownSettings({ groupSetup: { [TEST_GROUP.id]: { opened: true } } });
    await staysOnTimeline(await openInvited("caretaker"));
  });

  test("nor is one opened elsewhere, when the server says so to a new device", async () => {
    const device = await openInvited("viewer", {
      api: { "me.get": () => ({ units: {}, groupSetup: { [TEST_GROUP.id]: { opened: true } } }) },
    });
    await staysOnTimeline(device);
  });

  test("a member who dismissed the old welcome card isn't", async () => {
    knownSettings({ setupDismissed: [TEST_GROUP.id] });
    await staysOnTimeline(await openInvited("caretaker"));
  });

  test.each<GroupRole>(["owner", "caretaker"])("%s who joined past the window isn't", async (role) => {
    knownSettings();
    await staysOnTimeline(await openInvited(role, { hours: (SETUP_WINDOW_DAYS + 1) * 24 }));
  });

  test("nor is anyone while the settings are unknown (offline)", async () => {
    await staysOnTimeline(await openInvited("caretaker"));
  });

  test("past the window, going to another page doesn't read the facts again", async () => {
    const reads = vi.spyOn(PowerSyncDatabase.prototype as unknown as { getAll: GetAll }, "getAll");
    const factsReads = () => reads.mock.calls.filter(([sql]) => sql.includes("AS joined_at")).length;
    const device = await openInvited("caretaker", { hours: (SETUP_WINDOW_DAYS + 1) * 24 });
    await staysOnTimeline(device);
    // The redirect's read, and the nudges' live query, which stays up across the group's pages.
    const before = factsReads();
    expect(before).toBeGreaterThan(0);
    await userEvent.click(page.getByRole("link", { name: "To the planner" }));
    await expect.element(page.getByText("Planner page")).toBeVisible();
    await device.settle();
    expect(factsReads()).toBe(before);
  });
});
