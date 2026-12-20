import type { DeviceOptions } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";
import type { GroupSetupStep } from "~/lib/app-shell/groupSetup";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import {
  allergy,
  condition,
  fx,
  recordTag,
  tag,
  TEST_GROUP,
  TEST_RECIPIENT,
  TEST_USER,
} from "../../../../../test/fixtures";
import { heldChips, holdTags, storedTags } from "../../../../../test/heldTags";
import { found } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import * as profileEditCondition from "../profile/conditions/edit/route";
import * as profileNewCondition from "../profile/conditions/new/route";
import * as profileViewCondition from "../profile/conditions/view/route";
import * as profile from "../profile/route";
import * as timeline from "../timeline/route";
import { GROUP_SETUP_STEPS, groupSetupFinished } from "~/lib/app-shell/groupSetup";
import { readSetupFacts } from "~/lib/app-shell/gettingStarted.sync";
import { resetInstall, watchInstall } from "~/lib/app-shell/install";
import * as install from "./install/route";
import { setup as setupText } from "@caretook/data/i18n";
import { installSteps as stepsOf } from "~/components/install/installCopy";
import { textOf } from "~/lib/i18n/text";
import * as layout from "./layout/route";
import * as medications from "./medications/route";
import * as period from "./period/route";
import * as setupProfile from "./profile/route";
import * as providers from "./providers/route";
import * as step from "./step/route";

// The setup pages on the test device (offline): the providers step adds and
// lists (with tags), the whole flow (a condition, a
// medication from the form's first screen, a period at a new place,
// then Next to the Timeline, finished), on a phone
// the install page between those two, Later near the top of every page, landing
// on the Timeline with `opened` pending, an unknown step goes to the first, and anyone who doesn't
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
      { path: "/app/groups/:groupId/setup/install", module: install },
      { path: "/app/groups/:groupId/setup/:step?", module: step },
    ],
  },
  {
    path: "/app/groups/:groupId/profile",
    module: profile,
    children: [
      { path: "/app/groups/:groupId/profile/conditions/new", module: profileNewCondition },
      { path: "/app/groups/:groupId/profile/conditions/:conditionId", module: profileViewCondition },
      { path: "/app/groups/:groupId/profile/conditions/:conditionId/edit", module: profileEditCondition },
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
/** The provider form's type choices, in order, and the chosen one. */
const providerTypes = () => {
  const radios = [...(form("data-provider-form")?.querySelectorAll<HTMLInputElement>('[name="type"]') ?? [])];
  return { choices: radios.map((r) => r.value), chosen: radios.find((r) => r.checked)?.value };
};
const option = (text: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (o) => o.firstElementChild?.textContent === text,
  );
const stepTitle = (step: GroupSetupStep) =>
  textOf(setupText)(`steps.${step}.title`, { name: TEST_RECIPIENT.preferredName });
/** Press Next, which names the step it opens (`to`); with none, it's the last step's or the install page's. */
const next = (to?: GroupSetupStep) => {
  const t = textOf(setupText);
  const name = to ? t("frame.nextStep", { step: t(`steps.${to}.label`) }) : t("frame.next");
  return userEvent.click(page.getByRole("link", { name }));
};

describe("a condition's sheets", () => {
  test("opened from the profile step, then its Edit: the edit address still carries setupFlow", async () => {
    const sore = condition({ name: "Long COVID" });
    const device = await open(`${BASE}/setup/profile`, "owner", { fixtures: [sore] });
    await userEvent.click(await found(() => document.querySelector(`[data-condition="${sore.id}"] a`)));
    await expect.poll(device.location).toBe(`${BASE}/profile/conditions/${sore.id}`);
    expect(device.locationState()).toMatchObject({ setupFlow: true });
    await userEvent.click(await found(() => document.querySelector("[data-edit-condition]")));
    await expect.poll(device.location).toBe(`${BASE}/profile/conditions/${sore.id}/edit`);
    expect(device.locationState()).toMatchObject({ setupFlow: true });
  });
});

describe("the profile step", () => {
  test("an allergy alone doesn't have it done; No known conditions does", async () => {
    await open(`${BASE}/setup/profile`, "owner", { fixtures: [allergy()] });
    const none = await found(() => document.querySelector("[data-record-no-known-conditions]"));
    expect(stepDone("profile")).toBe(false);
    await userEvent.click(none);
    await expect.poll(() => stepDone("profile")).toBe(true);
  });
});

describe("the whole flow", () => {
  test("a condition, a medication with its prescriber and condition, a period at a new place; each step done, and Next finishes on the Timeline", async () => {
    const device = await open(SETUP, "owner");

    // 1. Providers: the form has no Cancel; an added provider is listed above a fresh form.
    await expect.element(page.getByRole("heading", { name: stepTitle("providers"), level: 1 })).toBeVisible();
    expect(addedList()).toBeNull();
    expect(document.querySelector("[data-form-cancel]")).toBeNull();
    // It starts on Practice, the first choice (B-2630), and so does the fresh form after a save.
    const startsOnPractice = {
      choices: ["practice", "pharmacy", "clinician", "lab", "other"],
      chosen: "practice",
    };
    await expect.poll(providerTypes).toEqual(startsOnPractice);
    await userEvent.click(
      await found(() => form("data-provider-form")?.querySelector<HTMLInputElement>('[value="clinician"]')),
    );
    await userEvent.fill(page.getByRole("textbox", { name: "Name" }), "Dr. Imani Castellanos");
    await holdTags({ added: ["Cardiology team"] });
    await userEvent.click(page.getByRole("button", { name: "Add provider" }));
    await expect.poll(addedList).not.toBeNull();
    await expect.element(page.getByRole("link", { name: "Dr. Imani Castellanos" })).toBeVisible();
    await expect.element(page.getByRole("textbox", { name: "Name" })).toHaveValue("");
    // Its tags were saved with it; the fresh form holds none.
    await expect.poll(() => addedList()?.textContent).toContain("Cardiology team");
    expect(heldChips()).toEqual([]);
    expect(providerTypes()).toEqual(startsOnPractice);
    const providerRows = await device.query<{ name: string; type: string }>(
      "SELECT name, type FROM provider WHERE group_id = ?",
      [TEST_GROUP.id],
    );
    expect(providerRows).toEqual([{ name: "Dr. Imani Castellanos", type: "clinician" }]);
    await expect.poll(() => stepDone("providers")).toBe(true);
    const providerForm = await found(() => form("data-provider-form"));
    expect(addedList()?.compareDocumentPosition(providerForm)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await next("profile");

    // 2. Conditions, as on the Profile, and no allergies.
    await expect.poll(device.location).toBe(`${BASE}/setup/profile`);
    await expect.element(page.getByRole("heading", { name: stepTitle("profile"), level: 1 })).toBeVisible();
    expect(stepDone("profile")).toBe(false);
    const addCondition = await found(() => document.querySelector("a[data-add-condition]"));
    expect(document.querySelector("[data-record-no-known]")).toBeNull();
    await userEvent.click(addCondition);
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
    await next("medications");

    // 3. Medications: the first screen (no tabs, so no Started on), a refused save focuses the name,
    // and what's added sits above the form.
    await expect.poll(device.location).toBe(`${BASE}/setup/medications`);
    const medForm = () => form("data-medication-form");
    await found(() => medForm());
    expect(medForm()?.querySelector('[role="tablist"], [name="startedOn"]')).toBeNull();
    const pickerInput = (selector: string) => () =>
      medForm()?.querySelector<HTMLInputElement>(`${selector} input[role="combobox"]`);
    await found(pickerInput('[data-provider-picker="pharmacy"]'));
    await userEvent.click(page.getByRole("button", { name: "Add medication" }));
    await expect.poll(() => document.activeElement).toBe(medForm()?.querySelector('[name="name"]'));
    await userEvent.fill(
      await found(() => medForm()?.querySelector<HTMLInputElement>('[name="name"]')),
      "Sertraline",
    );
    expect(document.querySelector("[data-form-cancel]")).toBeNull();
    // The name's suggestions close first: while open they hide the rest of the page.
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await found(pickerInput('[data-provider-picker="prescriber"]')));
    await userEvent.keyboard("Dr. Ada Moss");
    await userEvent.click(await found(() => option('Add "Dr. Ada Moss" as a new prescriber')));
    await userEvent.click(await found(pickerInput("[data-conditions-picker]")));
    await userEvent.click(await found(() => option("Long COVID")));
    await userEvent.keyboard("{Escape}");
    await holdTags({ picked: ["Cardiology team"] });
    await userEvent.click(page.getByRole("button", { name: "Add medication" }));
    await expect.poll(() => stepDone("medications")).toBe(true);
    await expect.element(page.getByRole("link", { name: "Sertraline" })).toBeVisible();
    const addedFirst =
      (document.querySelector("[data-setup-added]")?.compareDocumentPosition(medForm() ?? document.body) ??
        0) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(addedFirst).toBeTruthy();
    const [med] = await device.query<{
      prescriber_id: string | null;
      pharmacy_id: string | null;
      form: string | null;
      refills_left: number | null;
    }>("SELECT prescriber_id, pharmacy_id, form, refills_left FROM medication WHERE name = 'Sertraline'");
    await expect
      .poll(async () => (await storedTags(device, "medication_id")).filter((l) => !l.startsWith("null")))
      .toEqual([expect.stringMatching(/: Cardiology team$/)]);
    expect(med).toMatchObject({ pharmacy_id: null, form: null, refills_left: null });
    expect(
      await device.query(
        `SELECT p.name AS prescriber, c.name AS condition FROM medication m
         JOIN provider p ON p.id = m.prescriber_id
         JOIN medication_condition mc ON mc.medication_id = m.id
         JOIN recipient_condition c ON c.id = mc.condition_id WHERE m.name = 'Sertraline'`,
      ),
    ).toEqual([{ prescriber: "Dr. Ada Moss", condition: "Long COVID" }]);
    await next("period");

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
    // The added list renders on its own query, above Next, and moves it: a press before that can miss.
    await expect.poll(() => addedList()?.textContent).toContain("Lakeview Medical");
    await expect
      .poll(() => periodForm()?.querySelector<HTMLInputElement>('input[name="type"]:checked')?.value)
      .toBe("home");
    const [made] = await device.query<{ type: string; place: string }>(
      "SELECT c.type, p.name AS place FROM care_period c JOIN provider p ON p.id = c.place_provider_id",
    );
    expect(made).toEqual({ type: "hospital", place: "Lakeview Medical" });
    expect(GROUP_SETUP_STEPS.map(stepDone)).toEqual([true, true, true, true]);

    // The last step's Next goes to the Timeline (no install way on a computer), with the flow finished.
    await next();
    await expect.poll(device.location).toBe(TIMELINE);
    const { setup } = await readSetupFacts(device.db, TEST_GROUP.id, TEST_USER.id);
    expect(groupSetupFinished(setup)).toBe(true);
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
    vi.unstubAllEnvs();
    Reflect.deleteProperty(navigator, "userAgent");
  });

  test("on an iPhone, the period step's Next reaches it with the Share steps, no step of its own; Next finishes on the Timeline", async () => {
    phone(IPHONE);
    const device = await open(`${BASE}/setup/period`, "owner");
    await next();
    await expect.poll(device.location).toBe(INSTALL_PAGE);
    await expect
      .element(page.getByRole("heading", { name: textOf(setupText)("install.title"), level: 1 }))
      .toBeVisible();
    await expect.poll(installSteps).toEqual(stepsOf("ios", textOf(setupText)));
    expect(shown()).toBe(GROUP_SETUP_STEPS.length);
    expect(GROUP_SETUP_STEPS.map(stepDone)).toEqual([false, false, false, false]);
    expect(document.querySelector("[data-setup-progress] p")).toBeNull();
    await next();
    await expect.poll(device.location).toBe(TIMELINE);
  });

  test.each([
    ["in iOS Chrome", IOS_CHROME, ""],
    ["on the demo", IPHONE, "demo"],
  ])("%s, the period step's Next goes straight to the Timeline", async (_, userAgent, appEnv) => {
    vi.stubEnv("APP_ENV", appEnv);
    phone(userAgent);
    const device = await open(`${BASE}/setup/period`, "owner");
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
  const LONG_NAME = "Great-Grandmother Wilhelmina Featherstonehaugh";
  const later = () => getByCss("[data-setup-later]");
  /** On the page's upper half (leaving room for the app's bar) and inside its width, without scrolling. */
  const laterOnFirstScreen = () => {
    const box = later().element().getBoundingClientRect();
    expect(box.bottom + window.scrollY).toBeLessThan(window.innerHeight / 2);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(window.innerWidth);
  };

  test.each<[string, string, readonly GroupSetupStep[]]>([
    ["each step, then the last", SETUP, GROUP_SETUP_STEPS],
    ["the install page", INSTALL_PAGE, []],
  ])(
    "on a phone, near the top of %s; it lands on the Timeline, with opened saved pending",
    async (_, url, steps) => {
      const device = await open(url, "owner", {
        width: 390,
        height: 844,
        fixtures: [fx.recipient({ preferredName: LONG_NAME })],
      });
      for (const [i, id] of steps.entries()) {
        await expect.poll(() => setupPage()?.getAttribute("data-setup-page")).toBe(id);
        // Every step's title or description says the person's name.
        expect(document.querySelector("[data-setup-page] > header")?.textContent).toContain(LONG_NAME);
        laterOnFirstScreen();
        const onward = steps[i + 1];
        if (onward) await next(onward);
      }
      laterOnFirstScreen();
      await expect.poll(() => pending()?.groupSetup?.[TEST_GROUP.id]?.opened).toBe(true);
      await userEvent.click(later());
      await expect.poll(device.location).toBe(TIMELINE);
      expect(pending()?.groupSetup?.[TEST_GROUP.id]?.opened).toBe(true);
    },
  );
});

describe("who gets the pages", () => {
  test("an unknown step goes to the first", async () => {
    const device = await open(`${BASE}/setup/bogus`, "owner");
    await expect.poll(device.location).toBe(SETUP);
    await expect.poll(setupPage).not.toBeNull();
  });

  test("the removed Try Jot URL goes to the first step, as any unknown step", async () => {
    const device = await open(JOT_PAGE, "owner");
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

  test("a first member who can't write lands on the Timeline", async () => {
    const device = await open(SETUP, "viewer");
    await expect.poll(device.location).toBe(TIMELINE);
    expect(setupPage()).toBeNull();
  });
});
