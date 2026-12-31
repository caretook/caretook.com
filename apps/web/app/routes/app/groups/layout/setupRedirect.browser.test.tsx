import type { GroupRole } from "../../../../../test/fixtures";
import type { DeviceOptions, DeviceRoute } from "../../../../../test/device";

import { PowerSyncDatabase } from "@powersync/web";
import { Link } from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { resetAppOffer } from "~/lib/app-shell/appOffer";
import { STANDALONE_QUERY } from "~/lib/app-shell/installWatch";
import { forgetSettings } from "~/lib/app-shell/me";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";
import * as setupAppReady from "../setup/app/ready/route";
import * as setupApp from "../setup/app/route";
import * as layout from "../setup/layout/route";
import * as medications from "../setup/medications/route";
import * as providers from "../setup/providers/route";
import * as step from "../setup/step/route";
import * as welcomePage from "../welcome/route";
import { forgetSetupRedirects } from "./setupRedirect";

// The first-open redirect (the group layout's middleware, `setupRedirect`),
// on the offline test device: the person who sets the group up opening any
// group page goes to setup once: on the web to the page that offers the app,
// which leads to the first step; in the installed app to the first unfinished
// step. Leaving then opens the Timeline, and so does every later open
// (`opened` is stored, pending offline), even when storage refuses writes. An
// account that opened or dismissed the group's setup, and a device that
// doesn't know the account's settings open the page as asked. An invited
// member, in any role, opens the page they asked for, and the old welcome
// address opens the Timeline. The rules are groupSetup.test.ts's; the setup
// pages are setup.browser.test.tsx's. All names are fictional.

const ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId/setup",
    module: layout,
    children: [
      { path: "/app/groups/:groupId/setup/contacts", module: providers },
      { path: "/app/groups/:groupId/setup/medications", module: medications },
      { path: "/app/groups/:groupId/setup/app", module: setupApp },
      { path: "/app/groups/:groupId/setup/app-ready", module: setupAppReady },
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
const SETUP_APP = appUrls.setupApp(TEST_GROUP.id);
const appPage = () => document.querySelector("[data-app-push]")?.getAttribute("data-app-push");
const notNow = () => userEvent.click(getByCss("[data-app-not-now]"));
/** The foot button, on the step named. */
const skip = async (step: string) => {
  await expect.poll(setupPage).toBe(step);
  await userEvent.click(getByCss("[data-setup-next]"));
};
/** From the first step, skip both; on the web the app is offered once more, and Not now leaves. */
const leave = async ({ web = true } = {}) => {
  await skip("providers");
  await skip("medications");
  if (!web) return;
  await expect.poll(appPage).toBe("after");
  await notNow();
};

beforeEach(() => {
  // What this page knows of the settings, too: a server's answer in one test isn't the next one's.
  forgetSettings();
  localStorage.clear();
  forgetSetupRedirects();
  resetAppOffer();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  resetAppOffer();
});

describe("a creator's first open, on the web", () => {
  beforeEach(() => resetAppOffer({ appleId: null, play: true }));

  test("while no store has the app, goes to the first step, and past the last to the Timeline", async () => {
    resetAppOffer({ appleId: null, play: false });
    knownSettings();
    const device = await open(TIMELINE);
    await expect.poll(device.location).toBe(appUrls.setup(TEST_GROUP.id, "providers"));
    await leave({ web: false });
    await expect.poll(device.location).toBe(TIMELINE);
    expect(appPage()).toBeUndefined();
  });

  test("goes to the page that offers the app, offline; Not now opens the first step; leaving opens the Timeline, and the next open stays there", async () => {
    knownSettings();
    const device = await open(TIMELINE);
    await expect.poll(device.location).toBe(SETUP_APP);
    await expect.poll(appPage).toBe("before");
    await notNow();
    await expect.poll(device.location).toBe(appUrls.setup(TEST_GROUP.id, "providers"));

    // This page's own guard forgotten: the stored `opened` is what keeps the Timeline.
    forgetSetupRedirects();
    await leave();
    await expect.poll(device.location).toBe(TIMELINE);
    await expect.element(page.getByText("Timeline page")).toBeVisible();
    await device.settle();
    expect(device.location()).toBe(TIMELINE);
  });

  test("from any group page, with a step already done", async () => {
    knownSettings();
    const device = await open(appUrls.planner(TEST_GROUP.id), {
      fixtures: [fx.provider({ name: "Dr. Imani Castellanos" })],
    });
    await expect.poll(device.location).toBe(SETUP_APP);
  });

  test("on a new device (no cached settings), once the server answers that it wasn't opened", async () => {
    const device = await open(TIMELINE, { api: { "me.get": () => ({ units: {}, groupSetup: {} }) } });
    await expect.poll(device.location).toBe(SETUP_APP);
    await expect.poll(appPage).toBe("before");
  });

  test("with storage refusing writes, leaving still opens the Timeline", async () => {
    knownSettings();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    });
    const device = await open(TIMELINE);
    await expect.poll(appPage).toBe("before");
    await notNow();
    await leave();
    await expect.poll(device.location).toBe(TIMELINE);
    await device.settle();
    expect(device.location()).toBe(TIMELINE);
  });

  test("the page that offers the app, opened in the browser, leaves the installed app its own first open (B-3985)", async () => {
    knownSettings();
    await open(TIMELINE);
    await expect.poll(appPage).toBe("before");
    const stored = () =>
      (
        JSON.parse(localStorage.getItem(`caretook:settings-pending:${TEST_USER.id}`) ?? "{}") as {
          groupSetup?: Record<string, { opened?: boolean; openedInApp?: boolean }>;
        }
      ).groupSetup?.[TEST_GROUP.id];
    await expect.poll(() => stored()?.opened).toBe(true);
    expect(stored()?.openedInApp).toBeUndefined();
  });
});

describe("a creator's first open, in the installed app", () => {
  test("goes to the first step not done, never to the page that offers the app", async () => {
    vi.stubEnv("BUILD_TARGET", "native");
    resetAppOffer();
    knownSettings();
    const device = await open(appUrls.planner(TEST_GROUP.id), {
      fixtures: [fx.provider({ name: "Dr. Imani Castellanos" })],
    });
    await expect.poll(device.location).toBe(appUrls.setup(TEST_GROUP.id, "medications"));
    await expect.poll(setupPage).toBe("medications");
  });

  test("the page that offers the app, opened by its address, goes on to the first step", async () => {
    vi.stubEnv("BUILD_TARGET", "native");
    resetAppOffer();
    knownSettings({ groupSetup: { [TEST_GROUP.id]: { opened: true, openedInApp: true } } });
    const device = await open(SETUP_APP);
    await expect.poll(device.location).toBe(appUrls.setup(TEST_GROUP.id, "providers"));
    expect(appPage()).toBeUndefined();
  });
});

test("the website opened from the home screen goes on with setup begun in the browser, once (B-3988)", async () => {
  resetAppOffer({ appleId: null, play: true });
  const asked = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    asked(query === STANDALONE_QUERY ? "all" : query),
  );
  knownSettings({ groupSetup: { [TEST_GROUP.id]: { opened: true } } });
  const device = await open(TIMELINE, {
    role: null,
    fixtures: [fx.member({ userId: TEST_USER.id, role: "owner", createdAt: hoursAgo(1) })],
  });
  await expect.poll(device.location).toBe(appUrls.setup(TEST_GROUP.id, "providers"));
  await expect.poll(setupPage).toBe("providers");

  // This page's own guard forgotten: the stored `openedInApp` is what keeps the Timeline.
  forgetSetupRedirects();
  await leave();
  await expect.poll(device.location).toBe(TIMELINE);
  await device.settle();
  expect(device.location()).toBe(TIMELINE);
});

describe("in the installed app, a group whose setup was opened on the web (B-3985)", () => {
  const onWeb = { groupSetup: { [TEST_GROUP.id]: { opened: true } } };

  test("goes to the first unfinished step once, then stays on the Timeline", async () => {
    vi.stubEnv("BUILD_TARGET", "native");
    resetAppOffer();
    knownSettings(onWeb);
    const device = await open(TIMELINE, {
      role: null,
      fixtures: [fx.member({ userId: TEST_USER.id, role: "owner", createdAt: hoursAgo(1) })],
    });
    await expect.poll(device.location).toBe(appUrls.setup(TEST_GROUP.id, "providers"));
    await expect.poll(setupPage).toBe("providers");

    // This page's own guard forgotten: the stored `openedInApp` is what keeps the Timeline.
    forgetSetupRedirects();
    await leave({ web: false });
    await expect.poll(device.location).toBe(TIMELINE);
    await expect.element(page.getByText("Timeline page")).toBeVisible();
    await device.settle();
    expect(device.location()).toBe(TIMELINE);
  });

  test.each([
    { why: "past the setup window", joinedHoursAgo: 15 * 24, done: [] },
    {
      why: "with setup finished",
      joinedHoursAgo: 1,
      done: [fx.provider({ name: "Dr. Imani Castellanos" }), fx.medication({ name: "Lisinopril" })],
    },
  ])("$why, its facts are read once, not on every page (B-3987)", async ({ joinedHoursAgo, done }) => {
    vi.stubEnv("BUILD_TARGET", "native");
    resetAppOffer();
    knownSettings(onWeb);
    const getAll = vi.spyOn(PowerSyncDatabase.prototype as unknown as { getAll: GetAll }, "getAll");
    const device = await open(TIMELINE, {
      role: null,
      fixtures: [
        fx.member({ userId: TEST_USER.id, role: "owner", createdAt: hoursAgo(joinedHoursAgo) }),
        ...done,
      ],
    });
    await userEvent.click(page.getByRole("link", { name: "To the planner" }));
    await expect.element(page.getByText("Planner page")).toBeVisible();
    expect(device.location()).toBe(appUrls.planner(TEST_GROUP.id));
    expect(getAll.mock.calls.filter(([sql]) => sql.includes("AS joined_at"))).toHaveLength(1);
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
    expect(setupPage()).toBeUndefined();
    expect(appPage()).toBeUndefined();
  };

  test.each<GroupRole>(["owner", "admin", "caretaker", "viewer", "easy_helper"])(
    "%s, an hour after joining, opens the Timeline",
    async (role) => {
      knownSettings();
      await staysOnTimeline(await openInvited(role));
    },
  );

  test("a caretaker opens the page they asked for", async () => {
    knownSettings();
    const device = await openInvited("caretaker", { url: appUrls.planner(TEST_GROUP.id) });
    await expect.element(page.getByText("Planner page")).toBeVisible();
    await device.settle();
    expect(device.location()).toBe(appUrls.planner(TEST_GROUP.id));
  });

  test("on a new device, once the server answers, still the Timeline", async () => {
    const device = await openInvited("caretaker", {
      api: { "me.get": () => ({ units: {}, groupSetup: {} }) },
    });
    await staysOnTimeline(device);
  });

  test("the old welcome address opens the Timeline", async () => {
    knownSettings();
    const device = await openInvited("caretaker", { url: `/app/groups/${TEST_GROUP.id}/welcome` });
    await staysOnTimeline(device);
  });

  test("anyone but an owner never has the group's facts read for it", async () => {
    const reads = vi.spyOn(PowerSyncDatabase.prototype as unknown as { getAll: GetAll }, "getAll");
    const factsReads = () => reads.mock.calls.filter(([sql]) => sql.includes("AS joined_at")).length;
    knownSettings();
    const device = await openInvited("caretaker");
    await staysOnTimeline(device);
    // Only the nudges' live query, which stays up across the group's pages.
    const before = factsReads();
    await userEvent.click(page.getByRole("link", { name: "To the planner" }));
    await expect.element(page.getByText("Planner page")).toBeVisible();
    await device.settle();
    expect(factsReads()).toBe(before);
  });
});
