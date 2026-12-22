import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { setup } from "@caretook/data/i18n";
import { installSteps as stepsOf } from "~/components/install/installCopy";
import { textOf } from "~/lib/i18n/text";
import { appUrls } from "~/lib/app-shell/appUrls";
import { timelineWelcome } from "~/lib/app-shell/gettingStarted";
import { resetInstall, STANDALONE_QUERY, watchInstall } from "~/lib/app-shell/install";
import { renderWithDevice } from "../../../../../test/device";
import { fx, hoursAgo, TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../../../test/fixtures";
import { forgetShownNudges } from "../layout/useSetupNudges";
import { EARLIER_OWNER, invitedHere } from "../timeline/timelineWorld";
import * as welcome from "./route";

// An invited member's pages on the test device (offline): the welcome as a regular
// and an easy role show its text and stores `opened` pending; on a phone the install steps
// are on the page, and Next reaches the Timeline; whoever sets the group up is
// sent to the Timeline; and no nudge shows over it. The Timeline is a stand-in.

const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/welcome", module: welcome },
  {
    path: "/app/groups/:groupId/timeline",
    module: { default: () => <p data-timeline-probe="">Timeline</p> },
  },
];
const WELCOME = appUrls.welcome(TEST_GROUP.id);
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
const anyNudge = () => document.querySelector("[data-setup-nudge]");
const next = () => userEvent.click(page.getByRole("link", { name: "Next" }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  forgetShownNudges();
});

describe("the welcome", () => {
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

describe("the manager's buttons", () => {
  test.each(["admin", "caretaker"] as const)(
    "%s: Invite someone and Group settings only for an owner or admin",
    async (role) => {
      await open(WELCOME, role);
      await expect.poll(onWelcome).not.toBeNull();
      const manager = role === "admin";
      const links = () => [...document.querySelectorAll("[data-welcome-manage] a")].map((a) => a.textContent);
      if (manager) await expect.poll(links).toEqual(["Invite someone", "Group settings"]);
      else expect(links()).toEqual([]);
    },
  );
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
    vi.unstubAllEnvs();
    Reflect.deleteProperty(navigator, "userAgent");
  });

  // A regular role and an easy one: each role's own text is gettingStarted.test.ts's.
  test.each(["caretaker", "easy_helper"] as const)(
    "on an iPhone, %s: whose group it is, their text, `opened` pending; the install steps on the page; Next reaches the Timeline",
    async (role) => {
      phone(IPHONE);
      const device = await open(WELCOME, role);
      await expect.poll(heading).toContain(TEST_RECIPIENT.preferredName);
      expect(document.querySelector("[data-welcome-text]")?.textContent).toBe(
        timelineWelcome({ role, setsUp: false }),
      );
      expect(document.querySelector("[data-welcome-text]")?.classList.contains("text-lg")).toBe(
        role === "easy_helper",
      );
      await expect.poll(() => pending()?.groupSetup).toEqual({ [TEST_GROUP.id]: { opened: true } });
      await expect
        .element(page.getByRole("heading", { name: textOf(setup)("install.title"), level: 2 }))
        .toBeVisible();
      await expect.poll(installSteps).toEqual(stepsOf("ios", textOf(setup)));
      await next();
      await expect.poll(device.location).toBe(TIMELINE);
    },
  );

  test.each([
    ["in iOS Chrome", IOS_CHROME, ""],
    ["on the demo", IPHONE, "demo"],
  ])("%s, the text but no install steps, and Next reaches the Timeline", async (_, userAgent, appEnv) => {
    vi.stubEnv("APP_ENV", appEnv);
    phone(userAgent);
    const device = await open(WELCOME, "caretaker");
    await expect
      .poll(() => document.querySelector("[data-welcome-text]")?.textContent)
      .toBe(timelineWelcome({ role: "caretaker", setsUp: false }));
    expect(way()).toBeUndefined();
    await next();
    await expect.poll(device.location).toBe(TIMELINE);
  });

  test("on Android with no prompt offered, the browser's menu steps, for each group joined; once the prompt is accepted the install part stays, with nothing left to do", async () => {
    phone(ANDROID);
    const first = await open(WELCOME, "viewer");
    await expect.poll(way).toBe("menu");
    await first.screen.unmount();
    const SECOND = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b02";
    await renderWithDevice({
      route: ROUTES,
      url: appUrls.welcome(SECOND),
      role: null,
      noSetupRecord: true,
      fixtures: [
        fx.group({ id: SECOND, name: "Lindqvist Family" }),
        fx.recipient({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c02", groupId: SECOND, name: "Ola Lindqvist" }),
        fx.person({ role: "owner", groupId: SECOND }),
        fx.member({
          userId: TEST_USER.id,
          groupId: SECOND,
          role: "caretaker",
          createdAt: hoursAgo(1),
        }),
      ],
    });
    await expect.poll(way).toBe("menu");
    const prompt = vi.fn(() => Promise.resolve());
    const userChoice = Promise.resolve({ outcome: "accepted" as const });
    window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt, userChoice }));
    await expect.poll(way).toBe("prompt");
    await userEvent.click(page.getByRole("button", { name: "Install", exact: true }));
    await expect.poll(way).toBe("none");
    expect(prompt).toHaveBeenCalledOnce();
    await expect
      .element(page.getByRole("heading", { name: textOf(setup)("install.title"), level: 2 }))
      .toBeVisible();
    expect(document.querySelector("[data-setup-install]")?.textContent).toBe(
      textOf(setup)("install.nothing"),
    );
  });

  test("in the installed app, and on a computer, the steps aren't on the page", async () => {
    phone(IPHONE, { standalone: true });
    const device = await open(WELCOME, "viewer");
    await expect.poll(onWelcome).not.toBeNull();
    await device.settle();
    expect(way()).toBeUndefined();
    await next();
    await expect.poll(device.location).toBe(TIMELINE);
    await device.screen.unmount();

    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, "userAgent");
    resetInstall();
    const computer = await open(WELCOME, "viewer");
    await expect.poll(onWelcome).not.toBeNull();
    await computer.settle();
    expect(way()).toBeUndefined();
    await next();
    await expect.poll(computer.location).toBe(TIMELINE);
  });
});

describe("who gets none", () => {
  test("the person who sets the group up lands on the Timeline", async () => {
    // Setup was opened, so the first-open redirect leaves the Timeline alone.
    localStorage.setItem(
      `caretook:settings:${TEST_USER.id}`,
      JSON.stringify({ groupSetup: { [TEST_GROUP.id]: { opened: true } } }),
    );
    const device = await open(WELCOME, "owner", { earlier: false });
    await expect.poll(device.location).toBe(TIMELINE);
    expect(onWelcome()).toBeNull();
    expect(pending()).toBeNull();
  });

  test("a role this build doesn't know lands on the Timeline", async () => {
    const device = await open(WELCOME, "later_role" as GroupRole);
    await expect.poll(device.location).toBe(TIMELINE);
    expect(onWelcome()).toBeNull();
    expect(pending()).toBeNull();
  });
});

describe("the nudges", () => {
  test("none shows over the welcome; one is due on the Timeline", async () => {
    localStorage.setItem(`caretook:settings:${TEST_USER.id}`, "{}");
    localStorage.setItem(`caretook:settings:${TEST_USER.id}:known`, "true");
    const device = await open(WELCOME, "caretaker");
    await device.settle();
    expect(anyNudge()).toBeNull();
    await next();
    await expect.poll(device.location).toBe(TIMELINE);
    await expect.poll(anyNudge).not.toBeNull();
  });
});
