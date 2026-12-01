import type { DeviceOptions } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { condition, fx, recordTag, tag, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import * as profileAllergies from "../profile/allergies/route";
import * as profileNewCondition from "../profile/conditions/new/route";
import * as profile from "../profile/route";
import * as timeline from "../timeline/route";
import { GROUP_SETUP_STEPS, groupSetupFinished } from "~/lib/app-shell/groupSetup";
import { readSetupFacts } from "~/lib/app-shell/gettingStarted.sync";
import { appUrls } from "~/lib/app-shell/appUrls";
import { resetInstall, watchInstall } from "~/lib/app-shell/install";
import { TRY_JOT_TITLE, tryJotLines } from "~/components/quick-entry/quickEntryCopy";
import * as install from "./install/route";
import { setup as setupText } from "@caretook/data/i18n";
import { installSteps as stepsOf } from "~/components/install/installCopy";
import { textOf } from "~/lib/i18n/text";
import * as jot from "./jot/route";
import * as layout from "./layout/route";
import { SETUP_STEP_META } from "./layout/setupPages";
import * as medications from "./medications/route";
import * as period from "./period/route";
import * as setupProfile from "./profile/route";
import * as providers from "./providers/route";
import * as step from "./step/route";

// The setup pages on the test device (offline): the providers step adds and
// lists (with tags), the whole flow (no known allergies and a condition, a
// medication prescribed by the provider just added, a period at a new place,
// then Next to Try Jot and the Timeline, finished), on a phone
// the install page between those two, Later lands on the Timeline with
// `opened` pending, an unknown step goes to the first, and anyone who doesn't
// set the group up is sent to the Timeline. All names are fictional.

const ROUTES = [
  {
    path: "/app/groups/:groupId/setup",
    module: layout,
    children: [
      { path: "/app/groups/:groupId/setup/providers", module: providers },
      { path: "/app/groups/:groupId/setup/profile", module: setupProfile },
      { path: "/app/groups/:groupId/setup/medications", module: medications },
      { path: "/app/groups/:groupId/setup/period", module: period },
      { path: "/app/groups/:groupId/setup/jot", module: jot },
      { path: "/app/groups/:groupId/setup/install", module: install },
      { path: "/app/groups/:groupId/setup/:step?", module: step },
    ],
  },
  {
    path: "/app/groups/:groupId/profile",
    module: profile,
    children: [
      { path: "/app/groups/:groupId/profile/allergies", module: profileAllergies },
      { path: "/app/groups/:groupId/profile/conditions/new", module: profileNewCondition },
    ],
  },
  { path: "/app/groups/:groupId/timeline", module: timeline },
];
const BASE = `/app/groups/${TEST_GROUP.id}`;
const SETUP = `${BASE}/setup/providers`;
const JOT_PAGE = `${BASE}/setup/jot`;
const INSTALL_PAGE = `${BASE}/setup/install`;
const TIMELINE = `${BASE}/timeline`;
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const OTHER_ID = "5d3e2f1a-7b6c-4d8e-9f0a-000000000042";

/** This user joined an hour ago with `role`; with `after`, another owner joined the day before. */
const membership = (role: GroupRole, { after = false } = {}) => [
  fx.member({ userId: TEST_USER.id, role, createdAt: hoursAgo(1) }),
  after && [
    fx.user({ id: OTHER_ID, name: "Rosa Lindqvist" }),
    fx.member({ userId: OTHER_ID, role: "owner", createdAt: hoursAgo(24) }),
  ],
];

const open = (url: string, role: GroupRole, options: Partial<DeviceOptions> & { after?: boolean } = {}) =>
  renderWithDevice({
    route: ROUTES,
    url,
    role: null,
    noSetupRecord: true,
    ...options,
    fixtures: [membership(role, { after: options.after }), options.fixtures],
  });

const pending = () =>
  JSON.parse(localStorage.getItem(`caretook:settings-pending:${TEST_USER.id}`) ?? "null") as {
    groupSetup?: Record<string, { opened?: boolean }>;
  } | null;
const setupPage = () => document.querySelector("[data-setup-page]");
const addedList = () => document.querySelector("[data-setup-added]");

beforeEach(() => localStorage.clear());

describe("the providers step", () => {
  test("the creator adds a provider on the page and sees it listed, with a fresh form", async () => {
    const device = await open(SETUP, "owner");
    await expect
      .element(page.getByRole("heading", { name: SETUP_STEP_META.providers.title, level: 1 }))
      .toBeVisible();
    expect(addedList()).toBeNull();
    const name = page.getByRole("textbox", { name: "Name" });
    await userEvent.fill(name, "Dr. Imani Castellanos");
    await userEvent.click(page.getByRole("button", { name: "Add provider" }));
    await expect.poll(addedList).not.toBeNull();
    await expect.element(page.getByRole("link", { name: "Dr. Imani Castellanos" })).toBeVisible();
    await expect.element(page.getByRole("textbox", { name: "Name" })).toHaveValue("");
    const rows = await device.query<{ name: string }>("SELECT name FROM provider WHERE group_id = ?", [
      TEST_GROUP.id,
    ]);
    expect(rows.map((r) => r.name)).toEqual(["Dr. Imani Castellanos"]);
    await expect
      .poll(() => document.querySelector('[data-setup-step="providers"]')?.hasAttribute("data-done"))
      .toBe(true);
  });

  test("has no Cancel: the form stays on its page", async () => {
    await open(SETUP, "owner");
    await expect.element(page.getByRole("button", { name: "Add provider" })).toBeVisible();
    expect(document.querySelector("[data-form-cancel]")).toBeNull();
  });

  test("Next goes to the profile step", async () => {
    const device = await open(SETUP, "owner");
    await userEvent.click(page.getByRole("link", { name: "Next" }));
    await expect.poll(device.location).toBe(`${BASE}/setup/profile`);
  });

  test("lists each added provider with its tags (B-1007)", async () => {
    const provider = fx.provider({ name: "Dr. Imani Castellanos" });
    const team = tag("Cardiology team");
    await open(SETUP, "owner", { fixtures: [provider, team, recordTag(team.id, provider.id, "providerId")] });
    await expect.poll(() => addedList()?.textContent).toContain("Cardiology team");
  });
});

const stepDone = (id: string) =>
  document.querySelector(`[data-setup-step="${id}"]`)?.hasAttribute("data-done");
const form = (hook: string) => document.querySelector<HTMLFormElement>(`[data-setup-page] [${hook}]`);
const option = (text: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (o) => o.firstElementChild?.textContent === text,
  );
const next = () => userEvent.click(page.getByRole("link", { name: "Next" }));

const lines = () => [...document.querySelectorAll("[data-try-line]")].map((line) => line.textContent);

describe("the whole flow", () => {
  test("no known allergies and a condition, a medication by the provider just added, a period at a new place; each step done, Next to Try Jot with lines naming them, and Next finishes on the Timeline", async () => {
    const device = await open(SETUP, "owner");

    // 1. Providers.
    await userEvent.fill(page.getByRole("textbox", { name: "Name" }), "Dr. Imani Castellanos");
    await userEvent.click(page.getByRole("button", { name: "Add provider" }));
    await expect.poll(() => stepDone("providers")).toBe(true);
    await next();

    // 2. Allergies and conditions, as on the Profile.
    await expect.poll(device.location).toBe(`${BASE}/setup/profile`);
    await expect
      .element(page.getByRole("heading", { name: SETUP_STEP_META.profile.title, level: 1 }))
      .toBeVisible();
    expect(stepDone("profile")).toBe(false);
    await userEvent.click(await found(() => document.querySelector("[data-record-no-known]")));
    await expect.poll(() => document.querySelector("[data-no-known-allergies]")).not.toBeNull();
    await userEvent.click(await found(() => document.querySelector("a[data-add-condition]")));
    const conditionName = () =>
      document.querySelector<HTMLInputElement>(
        '[role=dialog] [data-condition-name-field] input[role="combobox"]',
      );
    await userEvent.fill(await found(conditionName), "Long COVID");
    // Off the name's suggestions (a popover), as on the Profile.
    await userEvent.click(
      await found(() =>
        document.querySelector(
          '[role=dialog] form[data-condition-form] input[name="status"][value="active"]',
        ),
      ),
    );
    await userEvent.click(page.getByRole("button", { name: "Add condition" }));
    // The sheet closes back to the setup page.
    await expect.poll(device.location).toBe(`${BASE}/setup/profile`);
    await expect
      .poll(() => document.querySelector("[data-setup-page] [data-condition-name]")?.textContent)
      .toBe("Long COVID");
    await expect.poll(() => stepDone("profile")).toBe(true);
    await next();

    // 3. Medications: the prescriber picker has the provider from step 1.
    await expect.poll(device.location).toBe(`${BASE}/setup/medications`);
    const medForm = () => form("data-medication-form");
    await userEvent.fill(
      await found(() => medForm()?.querySelector<HTMLInputElement>('[name="name"]')),
      "Sertraline",
    );
    await userEvent.click(
      await found(() =>
        medForm()?.querySelector<HTMLInputElement>(
          '[data-provider-picker="prescriber"] input[role="combobox"]',
        ),
      ),
    );
    await userEvent.keyboard("Imani");
    await userEvent.click(await found(() => option("Dr. Imani Castellanos")));
    expect(document.querySelector("[data-form-cancel]")).toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Add medication" }));
    await expect.poll(() => stepDone("medications")).toBe(true);
    await expect.element(page.getByRole("link", { name: "Sertraline" })).toBeVisible();
    const [med] = await device.query<{ prescriber: string }>(
      "SELECT p.name AS prescriber FROM medication m JOIN provider p ON p.id = m.prescriber_id WHERE m.name = 'Sertraline'",
    );
    expect(med?.prescriber).toBe("Dr. Imani Castellanos");
    await next();

    // 4. A care period at a new place (the step starts on Home, date only).
    await expect.poll(device.location).toBe(`${BASE}/setup/period`);
    const periodForm = () => form("data-period-form");
    await expect
      .poll(() => periodForm()?.querySelector<HTMLInputElement>('input[name="type"]:checked')?.value)
      .toBe("home");
    await userEvent.click(
      await found(() =>
        periodForm()?.querySelector<HTMLInputElement>('input[name="type"][aria-label="Hospital"]'),
      ),
    );
    await userEvent.click(
      await found(() =>
        periodForm()?.querySelector<HTMLInputElement>('[data-place-picker] input[role="combobox"]'),
      ),
    );
    await userEvent.keyboard("Lakeview Medical");
    await userEvent.click(await found(() => option('Add "Lakeview Medical" as a new place')));
    expect(document.querySelector("[data-form-cancel]")).toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Save period" }));
    await expect.poll(() => stepDone("period")).toBe(true);
    const [made] = await device.query<{ type: string; place: string }>(
      "SELECT c.type, p.name AS place FROM care_period c JOIN provider p ON p.id = c.place_provider_id",
    );
    expect(made).toEqual({ type: "hospital", place: "Lakeview Medical" });
    expect(GROUP_SETUP_STEPS.map(stepDone)).toEqual([true, true, true, true]);

    // The last step's Next goes to Try Jot: lines from the records just added, no step of its own.
    await next();
    await expect.poll(device.location).toBe(JOT_PAGE);
    await expect.element(page.getByRole("heading", { name: TRY_JOT_TITLE, level: 1 })).toBeVisible();
    await expect.poll(lines).toEqual(
      tryJotLines({
        providers: [{ name: "Dr. Imani Castellanos", type: "clinician" }],
        medications: [{ name: "Sertraline" }],
        conditions: [{ id: "", name: "Long COVID", status: "active", sinceYear: null, sinceMonth: null }],
      }),
    );
    expect(lines()).toHaveLength(4);
    expect(GROUP_SETUP_STEPS.map(stepDone)).toEqual([true, true, true, true]);

    // Its Next finishes on the Timeline, with the flow finished.
    await next();
    await expect.poll(device.location).toBe(TIMELINE);
    const { setup } = await readSetupFacts(device.db, TEST_GROUP.id, TEST_USER.id);
    expect(groupSetupFinished(setup)).toBe(true);
  });
});

describe("Try Jot", () => {
  const steps = () =>
    [...document.querySelectorAll<HTMLElement>("[data-setup-step]")].map((s) => s.dataset.setupStep);

  test("is no step: the steps stay as they are, none current, ticked or counted", async () => {
    await open(JOT_PAGE, "owner");
    await found(() => document.querySelector("[data-try-jot]"));
    expect(steps()).toEqual([...GROUP_SETUP_STEPS]);
    expect(GROUP_SETUP_STEPS.map(stepDone)).toEqual([false, false, false, false]);
    expect(document.querySelector('[data-setup-step] [aria-current="step"]')).toBeNull();
    expect(document.querySelector("[data-setup-progress] p")).toBeNull();
    await expect.poll(() => pending()?.groupSetup?.[TEST_GROUP.id]?.opened).toBe(true);
  });

  test("a tapped line fills the box and waits; Save writes it and stays", async () => {
    const device = await open(JOT_PAGE, "owner", { fixtures: condition({ name: "Asthma" }) });
    const count = () => device.query("SELECT id FROM timeline_entry WHERE kind = 'note'");
    const line = await found(() => document.querySelector<HTMLElement>("[data-try-line]"));
    await userEvent.click(line);
    const box = await found(() => document.querySelector<HTMLTextAreaElement>("[data-try-jot] textarea"));
    await expect.poll(() => box.value).toBe(line.textContent);
    expect(await count()).toEqual([]);
    await userEvent.click(page.getByRole("button", { name: /^Save/ }));
    await expect.poll(count).toHaveLength(1);
    await device.settle();
    expect(device.location()).toBe(JOT_PAGE);
  });

  test("the link to what you can tell Jot is there and on no step", async () => {
    await open(JOT_PAGE, "owner");
    const link = await found(() => document.querySelector("a[data-setup-jot]"));
    expect(link.getAttribute("href")).toBe(appUrls.jotHelp(TEST_GROUP.id));
  });

  test.each(GROUP_SETUP_STEPS)("the link isn't on the %s step", async (id) => {
    await open(appUrls.setup(TEST_GROUP.id, id), "owner");
    await found(() => document.querySelector(`[data-setup-page="${id}"]`));
    expect(document.querySelector("[data-setup-jot]")).toBeNull();
  });
});

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IOS_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8)";

/** The browser's install prompt, offered: what it was asked, and how to answer it. */
function offerPrompt() {
  const prompt = vi.fn(() => Promise.resolve());
  let answer: (outcome: "accepted" | "dismissed") => void = () => undefined;
  const userChoice = new Promise<{ outcome: "accepted" | "dismissed" }>((resolve) => {
    answer = (outcome) => resolve({ outcome });
  });
  window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt, userChoice }));
  return { prompt, answer };
}

describe("the install page", () => {
  let stopWatching = () => {};

  /** A phone: a coarse pointer and its browser's user agent. */
  const phone = (userAgent: string) => {
    const media = window.matchMedia.bind(window);
    vi.spyOn(window, "matchMedia").mockImplementation((q) =>
      q.includes("pointer: coarse") ? { ...media(q), matches: true } : media(q),
    );
    Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => userAgent });
  };
  const card = () => document.querySelector<HTMLElement>("[data-setup-install]");
  const way = () => card()?.dataset.setupInstall;
  const installSteps = () =>
    [...document.querySelectorAll("[data-install-steps] li")].map((li) => li.textContent);
  const shown = () => document.querySelectorAll("[data-setup-step]").length;

  beforeEach(() => {
    stopWatching = watchInstall(window);
  });
  afterEach(() => {
    stopWatching();
    resetInstall();
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, "userAgent");
  });

  test("on an iPhone, Try Jot's Next reaches it with the Share steps, no step of its own; Next finishes on the Timeline", async () => {
    phone(IPHONE);
    const device = await open(JOT_PAGE, "owner");
    await found(() => document.querySelector("[data-try-jot]"));
    await next();
    await expect.poll(device.location).toBe(INSTALL_PAGE);
    await expect
      .element(page.getByRole("heading", { name: textOf(setupText)("install.title"), level: 1 }))
      .toBeVisible();
    await expect.poll(installSteps).toEqual(stepsOf("ios", textOf(setupText)));
    expect(shown()).toBe(GROUP_SETUP_STEPS.length);
    expect(GROUP_SETUP_STEPS.map(stepDone)).toEqual([false, false, false, false]);
    expect(document.querySelector("[data-setup-progress] p")).toBeNull();
    expect(document.querySelector("[data-setup-jot]")).toBeNull();
    await next();
    await expect.poll(device.location).toBe(TIMELINE);
  });

  test("in iOS Chrome, Try Jot's Next goes straight to the Timeline", async () => {
    phone(IOS_CHROME);
    const device = await open(JOT_PAGE, "owner");
    await found(() => document.querySelector("[data-try-jot]"));
    await next();
    await expect.poll(device.location).toBe(TIMELINE);
  });

  test("with a prompt, the button calls it; once installed there's nothing to do", async () => {
    phone(ANDROID);
    const { prompt } = offerPrompt();
    await open(INSTALL_PAGE, "owner");
    await userEvent.click(page.getByRole("button", { name: "Install", exact: true }));
    expect(prompt).toHaveBeenCalledOnce();
    // Every way shown from here on, so the menu steps can't flash past.
    const seen: unknown[] = [];
    const observer = new MutationObserver(() => seen.push(way(), installSteps().length));
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    window.dispatchEvent(new Event("appinstalled"));
    await expect.poll(way).toBe("none");
    observer.disconnect();
    expect(seen).not.toContain("menu");
    expect(card()?.textContent).toBe(textOf(setupText)("install.nothing"));
  });

  test("a refused prompt leaves the browser's menu steps", async () => {
    phone(ANDROID);
    const { answer } = offerPrompt();
    await open(INSTALL_PAGE, "owner");
    await userEvent.click(page.getByRole("button", { name: "Install", exact: true }));
    answer("dismissed");
    await expect.poll(installSteps).toEqual(stepsOf("menu", textOf(setupText)));
    expect(document.querySelector("[data-install-button]")).toBeNull();
  });

  test("on a computer, opened by its URL, there's nothing to do", async () => {
    await open(INSTALL_PAGE, "owner");
    await expect.poll(() => card()?.textContent).toBe(textOf(setupText)("install.nothing"));
  });
});

describe("Later", () => {
  test.each([
    ["the first step", SETUP],
    ["the last step, skipping Try Jot", appUrls.setup(TEST_GROUP.id, "period")],
    ["Try Jot", appUrls.setupJot(TEST_GROUP.id)],
  ])("from %s lands on the Timeline, with opened saved pending", async (_, url) => {
    const device = await open(url, "owner");
    await expect.poll(setupPage).not.toBeNull();
    await expect.poll(() => pending()?.groupSetup?.[TEST_GROUP.id]?.opened).toBe(true);
    await userEvent.click(page.getByRole("link", { name: "Later, take me to Caretook!" }));
    await expect.poll(device.location).toBe(TIMELINE);
    expect(pending()?.groupSetup?.[TEST_GROUP.id]?.opened).toBe(true);
  });
});

describe("who gets the pages", () => {
  test("an unknown step goes to the first", async () => {
    const device = await open(`${BASE}/setup/bogus`, "owner");
    await expect.poll(device.location).toBe(SETUP);
    await expect.poll(setupPage).not.toBeNull();
  });

  test.each([
    ["an invited caretaker", "caretaker"],
    ["a second owner", "owner"],
    ["a viewer", "viewer"],
  ] as const)("%s opening the URL lands on the Timeline, recording nothing", async (_, role) => {
    const device = await open(SETUP, role, { after: true });
    await expect.poll(device.location).toBe(TIMELINE);
    expect(setupPage()).toBeNull();
    expect(pending()).toBeNull();
  });

  test("an invited caretaker opening Try Jot lands on the Timeline, recording nothing", async () => {
    const device = await open(JOT_PAGE, "caretaker", { after: true });
    await expect.poll(device.location).toBe(TIMELINE);
    expect(setupPage()).toBeNull();
    expect(pending()).toBeNull();
  });

  test("a first member who can't write lands on the Timeline", async () => {
    const device = await open(SETUP, "viewer");
    await expect.poll(device.location).toBe(TIMELINE);
    expect(setupPage()).toBeNull();
  });
});
