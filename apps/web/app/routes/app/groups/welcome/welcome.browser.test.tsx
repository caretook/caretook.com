import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { GROUP_ROLE_NAMES, isLoggerRole } from "@caretook/data/permissions";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { setup } from "@caretook/data/i18n";
import { installSteps as stepsOf } from "~/components/install/installCopy";
import { textOf } from "~/lib/i18n/text";
import { DICTATION_HINT } from "~/components/quick-entry/QuickEntryBox";
import { TRY_JOT_TITLE } from "~/components/quick-entry/quickEntryCopy";
import { appUrls } from "~/lib/app-shell/appUrls";
import { timelineWelcome } from "~/lib/app-shell/gettingStarted";
import { resetInstall, STANDALONE_QUERY, watchInstall } from "~/lib/app-shell/install";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";
import { forgetShownNudges } from "../layout/useSetupNudges";
import { EARLIER_OWNER, invitedHere } from "../timeline/timelineWorld";
import * as install from "./install/route";
import * as jot from "./jot/route";
import * as welcome from "./route";

// An invited member's pages on the test device (offline): the welcome as each
// role shows its text and stores `opened` pending; Next reaches Try Jot for a
// role that logs, then on a phone the install page, then the Timeline; whoever sets the group up is sent to the
// Timeline; and no nudge shows over these pages. The Timeline is a stand-in.

const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/welcome", module: welcome },
  { path: "/app/groups/:groupId/welcome/jot", module: jot },
  { path: "/app/groups/:groupId/welcome/install", module: install },
  {
    path: "/app/groups/:groupId/timeline",
    module: { default: () => <p data-timeline-probe="">Timeline</p> },
  },
];
const WELCOME = appUrls.welcome(TEST_GROUP.id);
const JOT_PAGE = appUrls.welcomeJot(TEST_GROUP.id);
const INSTALL_PAGE = appUrls.welcomeInstall(TEST_GROUP.id);
const TIMELINE = appUrls.timeline(TEST_GROUP.id);

/** As a member with `role`, invited by the earlier owner (`earlier` false: nobody was there before). */
const open = (url: string, role: GroupRole, { earlier = true } = {}) =>
  renderWithDevice({
    route: ROUTES,
    url,
    role: null,
    noSetupRecord: true,
    fixtures: [earlier && EARLIER_OWNER, invitedHere(role)],
  });

const pending = () =>
  JSON.parse(localStorage.getItem(`caretook:settings-pending:${TEST_USER.id}`) ?? "null") as {
    groupSetup?: Record<string, unknown>;
  } | null;
const onWelcome = () => document.querySelector("[data-welcome-page]");
const heading = () => document.querySelector("h1")?.textContent;
const tryJot = () => document.querySelector("[data-try-jot]");
const anyNudge = () => document.querySelector("[data-setup-nudge]");
const next = () => userEvent.click(page.getByRole("link", { name: "Next" }));

const LOGGERS = GROUP_ROLE_NAMES.filter(isLoggerRole);
const READERS = GROUP_ROLE_NAMES.filter((role) => !isLoggerRole(role));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  forgetShownNudges();
});

describe("the welcome", () => {
  test.each(GROUP_ROLE_NAMES)("%s: whose group it is, their text and `opened` pending", async (role) => {
    await open(WELCOME, role);
    await expect.poll(heading).toContain(TEST_RECIPIENT.preferredName);
    expect(document.querySelector("[data-welcome-text]")?.textContent).toBe(
      timelineWelcome({ role, setsUp: false }),
    );
    await expect.poll(() => pending()?.groupSetup).toEqual({ [TEST_GROUP.id]: { opened: true } });
  });

  test.each(LOGGERS)("%s goes on to Try Jot, then the Timeline", async (role) => {
    const device = await open(WELCOME, role);
    await next();
    await expect.poll(device.location).toBe(JOT_PAGE);
    await expect.element(page.getByRole("heading", { name: TRY_JOT_TITLE, level: 1 })).toBeVisible();
    await expect.poll(tryJot).not.toBeNull();
    await next();
    await expect.poll(device.location).toBe(TIMELINE);
  });

  test.each(READERS)("%s goes on to the Timeline", async (role) => {
    const device = await open(WELCOME, role);
    await next();
    await expect.poll(device.location).toBe(TIMELINE);
  });

  test("in a group with no recipient, it is the group's own name", async () => {
    await renderWithDevice({
      route: ROUTES,
      url: WELCOME,
      bareDevice: true,
      noSetupRecord: true,
      fixtures: [fx.group({ name: "Harbor Lane" }), EARLIER_OWNER, invitedHere()],
    });
    await expect.poll(heading).toContain("Harbor Lane");
  });
});

describe("Try Jot", () => {
  test.each(LOGGERS)("%s: the box, large for an easy role", async (role) => {
    await open(JOT_PAGE, role);
    await expect.poll(tryJot).not.toBeNull();
    const hint = getByCss("[data-try-jot]").getByText(DICTATION_HINT);
    if (role === "easy_helper") await expect.element(hint).toBeVisible();
    else expect(hint.query()).toBeNull();
  });

  test("Save writes it and stays", async () => {
    const device = await open(JOT_PAGE, "caretaker");
    const count = () => device.query("SELECT id FROM timeline_entry WHERE group_id = ?", [TEST_GROUP.id]);
    await userEvent.click(getByCss("[data-try-line]"));
    expect(await count()).toEqual([]);
    await userEvent.click(page.getByRole("button", { name: /^Save/ }));
    await expect.poll(async () => (await count()).length).toBeGreaterThan(0);
    await device.settle();
    expect(device.location()).toBe(JOT_PAGE);
  });

  test.each(READERS)("%s is sent to the Timeline", async (role) => {
    const device = await open(JOT_PAGE, role);
    await expect.poll(device.location).toBe(TIMELINE);
    expect(tryJot()).toBeNull();
  });

  test("a role that can't log, synced in meanwhile, goes to the Timeline", async () => {
    const device = await open(JOT_PAGE, "caretaker");
    await expect.poll(tryJot).not.toBeNull();
    const [mine] = await device.query<{ id: string }>("SELECT id FROM care_group_member WHERE user_id = ?", [
      TEST_USER.id,
    ]);
    await device.sync(fx.member({ id: mine?.id, userId: TEST_USER.id, role: "viewer" }));
    await expect.poll(device.location).toBe(TIMELINE);
  });
});

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IOS_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8)";

describe("the install page", () => {
  let stopWatching = () => {};

  /** A phone: a coarse pointer and its browser's user agent; `standalone`, opened from the home screen. */
  const phone = (userAgent: string, { standalone = false } = {}) => {
    const media = window.matchMedia.bind(window);
    vi.spyOn(window, "matchMedia").mockImplementation((q) =>
      q.includes("pointer: coarse") || (standalone && q === STANDALONE_QUERY)
        ? { ...media(q), matches: true, addEventListener: () => {}, removeEventListener: () => {} }
        : media(q),
    );
    Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => userAgent });
  };
  const way = () => document.querySelector<HTMLElement>("[data-setup-install]")?.dataset.setupInstall;
  const installSteps = () =>
    [...document.querySelectorAll("[data-install-steps] li")].map((li) => li.textContent);

  beforeEach(() => {
    stopWatching = watchInstall(window);
  });
  afterEach(() => {
    stopWatching();
    resetInstall();
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, "userAgent");
  });

  /** Next, past Try Jot for a role that logs. */
  const toLast = async (device: Awaited<ReturnType<typeof open>>, role: GroupRole) => {
    await expect.poll(onWelcome).not.toBeNull();
    await next();
    if (!isLoggerRole(role)) return;
    await expect.poll(device.location).toBe(JOT_PAGE);
    await expect.poll(tryJot).not.toBeNull();
    await next();
  };

  test.each(GROUP_ROLE_NAMES)("on an iPhone, %s reaches it last, then the Timeline", async (role) => {
    phone(IPHONE);
    const device = await open(WELCOME, role);
    await toLast(device, role);
    await expect.poll(device.location).toBe(INSTALL_PAGE);
    await expect
      .element(page.getByRole("heading", { name: textOf(setup)("install.title"), level: 1 }))
      .toBeVisible();
    await expect.poll(installSteps).toEqual(stepsOf("ios", textOf(setup)));
    await next();
    await expect.poll(device.location).toBe(TIMELINE);
  });

  test.each(["caretaker", "viewer"] as const)("in iOS Chrome, %s never reaches it", async (role) => {
    phone(IOS_CHROME);
    const device = await open(WELCOME, role);
    await toLast(device, role);
    await expect.poll(device.location).toBe(TIMELINE);
  });

  test("on Android with no prompt offered, the browser's menu steps", async () => {
    phone(ANDROID);
    await open(INSTALL_PAGE, "viewer");
    await expect.poll(way).toBe("menu");
  });

  test.each(["caretaker", "viewer"] as const)("in the installed app, %s never reaches it", async (role) => {
    phone(IPHONE, { standalone: true });
    const device = await open(WELCOME, role);
    await toLast(device, role);
    await expect.poll(device.location).toBe(TIMELINE);
  });

  test("on a computer, opened by its URL, there's nothing to do, and Next still goes on", async () => {
    const device = await open(INSTALL_PAGE, "viewer");
    await expect.poll(way).toBe("none");
    await next();
    await expect.poll(device.location).toBe(TIMELINE);
  });
});

describe("who gets none", () => {
  test.each([WELCOME, JOT_PAGE, INSTALL_PAGE])(
    "the person who sets the group up lands on the Timeline (%s)",
    async (url) => {
      // Setup was opened, so the first-open redirect leaves the Timeline alone.
      localStorage.setItem(
        `caretook:settings:${TEST_USER.id}`,
        JSON.stringify({ groupSetup: { [TEST_GROUP.id]: { opened: true } } }),
      );
      const device = await open(url, "owner", { earlier: false });
      await expect.poll(device.location).toBe(TIMELINE);
      expect(onWelcome()).toBeNull();
      expect(pending()).toBeNull();
    },
  );

  test.each([WELCOME, JOT_PAGE, INSTALL_PAGE])(
    "a role this build doesn't know lands on the Timeline (%s)",
    async (url) => {
      const device = await open(url, "later_role" as GroupRole);
      await expect.poll(device.location).toBe(TIMELINE);
      expect(onWelcome()).toBeNull();
      expect(pending()).toBeNull();
    },
  );
});

describe("the nudges", () => {
  test("none shows over either page; one is due on the Timeline", async () => {
    localStorage.setItem(`caretook:settings:${TEST_USER.id}`, "{}");
    localStorage.setItem(`caretook:settings:${TEST_USER.id}:known`, "true");
    const device = await open(WELCOME, "caretaker");
    await device.settle();
    expect(anyNudge()).toBeNull();
    await next();
    await expect.poll(tryJot).not.toBeNull();
    await device.settle();
    expect(anyNudge()).toBeNull();
    await next();
    await expect.poll(device.location).toBe(TIMELINE);
    await expect.poll(anyNudge).not.toBeNull();
  });
});
