import type { DeviceOptions } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";
import type { GroupSetupStep } from "~/lib/app-shell/groupSetup";

import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { condition, fx, TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../../../test/fixtures";
import { heldChips, holdTags } from "../../../../../test/heldTags";
import { found } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import * as timeline from "../timeline/route";
import { resetAppOffer } from "~/lib/app-shell/appOffer";
import { resetAppInstalled } from "~/lib/app-shell/installedApp";
import { clearFlagOverrides, setFlagOverride } from "~/lib/app-shell/flags";
import { GROUP_SETUP_STEPS, groupSetupFinished } from "~/lib/app-shell/groupSetup";
import { readSetupFacts } from "~/lib/app-shell/gettingStarted.sync";
import { GET_PATH, PLAY_URL, appStoreUrl } from "~/lib/app-shell/storeLinks";
import { qrSvg } from "~/lib/core/qrSvg";
import { KIND_CHOICES } from "~/lib/providers/providerFormData";
import { setup as setupText } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";
import * as setupAppReady from "./app/ready/route";
import * as setupApp from "./app/route";
import * as layout from "./layout/route";
import * as medications from "./medications/route";
import * as providers from "./providers/route";
import * as step from "./step/route";
import * as oldProviders from "../providers/old/route";

// The setup pages on the test device (offline): two steps, contacts then
// medications, each with what's added above its form and one foot button that
// says Skip while the step holds nothing, then the next step by name, or Done;
// two presses of it reach the end. On the web the end is the page that offers
// the app, then the Timeline; in the app, the Timeline. The pages that offer
// the app, by device. An unknown step, and one that left setup, goes to the
// first, and anyone who doesn't set the group up is sent to the Timeline. All
// names are fictional.

const ROUTES = [
  {
    path: "/app/groups/:groupId/setup",
    module: layout,
    children: [
      { path: "/app/groups/:groupId/setup/contacts", module: providers },
      { path: "/app/groups/:groupId/setup/providers", module: oldProviders },
      { path: "/app/groups/:groupId/setup/medications", module: medications },
      { path: "/app/groups/:groupId/setup/app", module: setupApp },
      { path: "/app/groups/:groupId/setup/app-ready", module: setupAppReady },
      { path: "/app/groups/:groupId/setup/:step?", module: step },
    ],
  },
  { path: "/app/groups/:groupId/timeline", module: timeline },
];
const BASE = `/app/groups/${TEST_GROUP.id}`;
const SETUP = `${BASE}/setup/contacts`;
const APP_PAGE = `${BASE}/setup/app`;
const APP_READY = `${BASE}/setup/app-ready`;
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
const appPage = () => document.querySelector<HTMLElement>("[data-app-push]");
// The real QR maker, as a spy a test can make fail.
vi.mock("~/lib/core/qrSvg", { spy: true });

const t = textOf(setupText);

/** A made-up App Store id: the real one isn't known to the code yet. */
const APPLE_ID = "1234567890";
/** The app in both stores, or in Google Play alone. */
const BOTH = { appleId: APPLE_ID, play: true };
const PLAY_ONLY = { appleId: null, play: true };
/** In neither. */
const NOWHERE = { appleId: null, play: false };
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36";
/** A phone: a coarse pointer and its browser's user agent. */
const phone = (userAgent: string) => {
  const media = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((q) =>
    q.includes("pointer: coarse") ? { ...media(q), matches: true } : media(q),
  );
  Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => userAgent });
};
/** Chrome's answer on a phone that has our app. */
const hasApp = () =>
  Object.defineProperty(navigator, "getInstalledRelatedApps", {
    configurable: true,
    value: () => Promise.resolve([{ platform: "play", id: "com.caretook.app" }]),
  });
/** The installed app. */
const inApp = () => {
  vi.stubEnv("BUILD_TARGET", "native");
  resetAppOffer(BOTH);
};

beforeEach(() => {
  localStorage.clear();
  resetAppOffer();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  Reflect.deleteProperty(navigator, "userAgent");
  Reflect.deleteProperty(navigator, "getInstalledRelatedApps");
  resetAppOffer();
  resetAppInstalled();
});

const stepDone = (id: string) =>
  document.querySelector(`[data-setup-step="${id}"]`)?.hasAttribute("data-done");
const form = (hook: string) => document.querySelector<HTMLFormElement>(`[data-setup-page] [${hook}]`);
/** The provider form's type choices, in order, and the chosen one. */
const providerTypes = () => {
  const kind = form("data-provider-form")?.querySelector<HTMLSelectElement>('select[name="type"]');
  return { choices: [...(kind?.options ?? [])].map((o) => o.value), chosen: kind?.value };
};
const stepTitle = (step: GroupSetupStep) => t(`steps.${step}.title`, { name: TEST_RECIPIENT.preferredName });
/** The foot button: which of its states it's in, and what it says. */
const foot = () => {
  const button = document.querySelector<HTMLAnchorElement>("[data-setup-page] [data-setup-next]");
  return button && { state: button.dataset.setupNext, text: button.textContent };
};
const SKIP = { state: "skip", text: t("frame.skip") };
const NEXT = { state: "next", text: t("frame.nextStep", { step: t("steps.medications.label") }) };
const DONE = { state: "next", text: t("frame.done") };
const pressFoot = () => userEvent.click(getByCss("[data-setup-page] [data-setup-next]"));
const onStep = (id: GroupSetupStep) =>
  expect.poll(() => setupPage()?.getAttribute("data-setup-page")).toBe(id);

describe("the whole flow", () => {
  test("a contact, then a medication by its name alone; each step done, its foot button turning, and Done finishes", async () => {
    inApp();
    const device = await open(SETUP, "owner");

    // 1. Contacts: the form has no Cancel; an added contact is listed above a fresh form.
    await expect.element(page.getByRole("heading", { name: stepTitle("providers"), level: 1 })).toBeVisible();
    expect(document.querySelector("[data-setup-page] > header")?.textContent).toContain(
      t("steps.providers.description"),
    );
    expect(addedList()).toBeNull();
    expect(document.querySelector("[data-form-cancel]")).toBeNull();
    // No Skip beside the heading: the foot button is the one way on.
    expect(document.querySelector("[data-setup-later]")).toBeNull();
    expect(document.querySelectorAll("[data-setup-next]")).toHaveLength(1);
    expect(foot()).toEqual(SKIP);
    // It starts on a person, as the contact form does everywhere, and so does the fresh form after a save.
    const startsOnPerson = { choices: [...KIND_CHOICES.person], chosen: "person" };
    await expect.poll(providerTypes).toEqual(startsOnPerson);
    await userEvent.fill(page.getByRole("textbox", { name: "Name" }), "Imani Castellanos");
    // Tags are among the details a person's form keeps folded.
    await userEvent.click(getByCss("[data-provider-form] [data-more-fields]"));
    await holdTags({ added: ["Cardiology team"] });
    await userEvent.click(page.getByRole("button", { name: "Add contact" }));
    await expect.poll(addedList).not.toBeNull();
    await expect.element(page.getByRole("link", { name: "Imani Castellanos" })).toBeVisible();
    await expect.element(page.getByRole("textbox", { name: "Name" })).toHaveValue("");
    // Its tags were saved with it; the fresh form holds none.
    await expect.poll(() => addedList()?.textContent).toContain("Cardiology team");
    expect(heldChips()).toEqual([]);
    expect(providerTypes()).toEqual(startsOnPerson);
    expect(await device.query("SELECT name, type FROM provider WHERE group_id = ?", [TEST_GROUP.id])).toEqual(
      [{ name: "Imani Castellanos", type: "person" }],
    );
    await expect.poll(() => stepDone("providers")).toBe(true);
    await expect.poll(foot).toEqual(NEXT);
    const providerForm = await found(() => form("data-provider-form"));
    expect(addedList()?.compareDocumentPosition(providerForm)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await pressFoot();

    // 2. Medications: a refused save focuses the name; a name is enough.
    await expect.poll(device.location).toBe(`${BASE}/setup/medications`);
    await expect
      .element(page.getByRole("heading", { name: stepTitle("medications"), level: 1 }))
      .toBeVisible();
    expect(foot()).toEqual(SKIP);
    const medForm = () => form("data-medication-form");
    await found(() => medForm());
    expect(medForm()?.querySelector('[role="tablist"], [name="startedOn"]')).toBeNull();
    // The short form: the name, the strength and the times of day; the type and the rest are folded away.
    expect(medForm()?.querySelector("[data-schedule-pills]")).not.toBeNull();
    expect(medForm()?.querySelector("[data-more-fields]")?.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector("[data-form-cancel]")).toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Add medication" }));
    await expect.poll(() => document.activeElement).toBe(medForm()?.querySelector('[name="name"]'));
    await userEvent.fill(
      await found(() => medForm()?.querySelector<HTMLInputElement>('[name="name"]')),
      "Sertraline",
    );
    // The name's suggestions close first: while open they hide the rest of the page.
    await userEvent.keyboard("{Escape}");
    await userEvent.click(page.getByRole("button", { name: "Add medication" }));
    await expect.poll(() => stepDone("medications")).toBe(true);
    await expect.element(page.getByRole("link", { name: "Sertraline" })).toBeVisible();
    expect(
      (addedList()?.compareDocumentPosition(medForm() ?? document.body) ?? 0) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(GROUP_SETUP_STEPS.map(stepDone)).toEqual([true, true]);
    await expect.poll(foot).toEqual(DONE);
    // By its name alone: no type, and a schedule nobody has said.
    expect(
      await device.query(
        "SELECT type, json_extract(ingredients, '$.lines[0].strength') AS strength, schedule FROM medication WHERE name = 'Sertraline'",
      ),
    ).toEqual([{ type: null, strength: null, schedule: JSON.stringify({ type: "unknown" }) }]);

    // Done goes to the Timeline (the app has nothing to offer of itself), with the flow finished.
    await pressFoot();
    await expect.poll(device.location).toBe(TIMELINE);
    const { setup } = await readSetupFacts(device.db, TEST_GROUP.id, TEST_USER.id);
    expect(groupSetupFinished(setup)).toBe(true);
  });

  test("two presses of Skip reach the Timeline, with nothing added and opened saved pending", async () => {
    inApp();
    const device = await open(SETUP, "owner");
    await onStep("providers");
    expect(foot()).toEqual(SKIP);
    await pressFoot();
    await onStep("medications");
    expect(foot()).toEqual(SKIP);
    await expect.poll(() => pending()?.groupSetup?.[TEST_GROUP.id]?.opened).toBe(true);
    await pressFoot();
    await expect.poll(device.location).toBe(TIMELINE);
    expect(await device.query("SELECT id FROM provider UNION ALL SELECT id FROM medication")).toEqual([]);
  });

  test("a step that already holds something opens on Next, and the last on Done", async () => {
    inApp();
    await open(SETUP, "owner", { fixtures: [fx.provider(), fx.medication()] });
    await onStep("providers");
    await expect.poll(foot).toEqual(NEXT);
    await pressFoot();
    await onStep("medications");
    await expect.poll(foot).toEqual(DONE);
  });

  test("on a phone, the heading says who it's for and the foot button fits the width", async () => {
    inApp();
    const LONG_NAME = "Great-Grandmother Wilhelmina Featherstonehaugh";
    await open(SETUP, "owner", {
      width: 320,
      height: 640,
      fixtures: [fx.recipient({ preferredName: LONG_NAME })],
    });
    for (const id of GROUP_SETUP_STEPS) {
      await onStep(id);
      expect(document.querySelector("[data-setup-page] > header")?.textContent).toContain(LONG_NAME);
      const box = getByCss("[data-setup-page] [data-setup-next]").element().getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(window.innerWidth);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
      if (id !== "medications") await pressFoot();
    }
  });
});

describe("the medications step's short form", () => {
  const medForm = () => form("data-medication-form");
  const nameBox = () => found(() => medForm()?.querySelector<HTMLInputElement>('[name="name"]'));
  const pill = (id: string) => getByCss(`[data-medication-form] [data-pill="${id}"]`);
  const add = async (name: string) => {
    await userEvent.fill(await nameBox(), name);
    // The name's suggestions close first: while open they hide the rest of the page.
    await userEvent.keyboard("{Escape}");
  };
  const save = () => userEvent.click(page.getByRole("button", { name: "Add medication" }));
  const noon = (device: { query: (sql: string) => Promise<unknown[]> }) =>
    device.query(
      "SELECT id, time FROM medication_pass WHERE name = 'Noon' AND deleted_at IS NULL",
    ) as Promise<{ id: string; time: string }[]>;
  const scheduleOf = async (device: { query: (sql: string) => Promise<unknown[]> }, name: string) => {
    const [row] = (await device.query(`SELECT schedule FROM medication WHERE name = '${name}'`)) as {
      schedule: string;
    }[];
    return JSON.parse(row?.schedule ?? "null") as { type: string; slots?: { passId?: string }[] } | null;
  };

  test("Noon makes one med time of that name, and the next medication takes the same one", async () => {
    inApp();
    const device = await open(`${BASE}/setup/medications`, "owner");
    await add("Metformin");
    await userEvent.click(pill("noon"));
    await expect.element(pill("noon")).toHaveAttribute("aria-pressed", "true");
    await save();
    await expect.element(page.getByRole("link", { name: "Metformin" })).toBeVisible();
    const made = await noon(device);
    expect(made).toHaveLength(1);
    expect(made[0]?.time).toBe("12:00");
    expect(await scheduleOf(device, "Metformin")).toEqual({
      type: "scheduled",
      slots: [{ passId: made[0]?.id }],
    });
    // The fresh form starts with none chosen.
    await expect.element(pill("noon")).toHaveAttribute("aria-pressed", "false");

    await add("Glipizide");
    await userEvent.click(pill("noon"));
    await save();
    await expect.element(page.getByRole("link", { name: "Glipizide" })).toBeVisible();
    expect(await noon(device)).toEqual(made);
    expect(await scheduleOf(device, "Glipizide")).toEqual({
      type: "scheduled",
      slots: [{ passId: made[0]?.id }],
    });
  });

  test("As needed turns the times of day off, and is saved as that", async () => {
    inApp();
    const device = await open(`${BASE}/setup/medications`, "owner");
    await add("Acetaminophen");
    await userEvent.click(pill("morning"));
    await userEvent.click(pill("asNeeded"));
    await expect.element(pill("morning")).toHaveAttribute("aria-pressed", "false");
    await save();
    await expect.element(page.getByRole("link", { name: "Acetaminophen" })).toBeVisible();
    expect(await scheduleOf(device, "Acetaminophen")).toEqual({ type: "asNeeded" });
  });

  test("More details holds the type, with none chosen, the dose, what it's for and who prescribed it; a chosen type can be cleared", async () => {
    inApp();
    const device = await open(`${BASE}/setup/medications`, "owner", {
      fixtures: [condition({ name: "High blood pressure" })],
    });
    await add("Lisinopril");
    await userEvent.click(getByCss("[data-medication-form] [data-more-fields]"));
    const types = () => [...(medForm()?.querySelectorAll<HTMLInputElement>('input[name="type"]') ?? [])];
    await expect.poll(() => types().length).toBeGreaterThan(0);
    expect(types().some((radio) => radio.checked)).toBe(false);
    for (const hook of ['[name="dose"]', "[data-conditions-picker]", '[data-provider-picker="prescriber"]'])
      await expect.poll(() => medForm()?.querySelector(hook), { message: hook }).not.toBeNull();
    // A pharmacy is asked for only where a scan read one.
    expect(medForm()?.querySelector('[data-provider-picker="pharmacy"]')).toBeNull();
    await userEvent.click(page.getByRole("radio", { name: "Prescription", exact: true }));
    await userEvent.click(getByCss("[data-medication-form] [data-clear-type]"));
    await expect.poll(() => types().some((radio) => radio.checked)).toBe(false);
    await userEvent.click(page.getByRole("radio", { name: "Over the counter", exact: true }));
    await save();
    await expect.element(page.getByRole("link", { name: "Lisinopril" })).toBeVisible();
    expect(await device.query("SELECT type FROM medication WHERE name = 'Lisinopril'")).toEqual([
      { type: "otc" },
    ]);
  });

  test("seven added show five and 'and 2 more', which opens the rest in place", async () => {
    inApp();
    const names = ["Amlodipine", "Biotin", "Carvedilol", "Digoxin", "Furosemide", "Glipizide", "Losartan"];
    await open(`${BASE}/setup/medications`, "owner", {
      fixtures: names.map((name) => fx.medication({ name })),
    });
    const rows = () => document.querySelectorAll("[data-setup-added] li a[href*='/medications/']").length;
    const more = () => document.querySelector<HTMLElement>("[data-setup-added] [data-added-more]");
    await expect.poll(rows).toBe(5);
    expect(more()?.textContent).toContain(t("added.more", { count: 2 }));
    await userEvent.click(await found(more));
    await expect.poll(rows).toBe(7);
    expect(more()).toBeNull();
  });
});

describe("the app, offered on the web", () => {
  const badges = () =>
    [...document.querySelectorAll<HTMLAnchorElement>("[data-app-push] [data-store-badge]")].map((a) => [
      a.dataset.storeBadge,
      a.href,
    ]);
  const notNow = () => getByCss("[data-app-not-now]");

  test("on a computer whose code can't be drawn, the card stops pointing at one and keeps each store's badge", async () => {
    resetAppOffer(BOTH);
    vi.mocked(qrSvg).mockRejectedValueOnce(new Error("didn't load"));
    await open(APP_PAGE, "owner");
    await expect
      .poll(() => document.querySelector<HTMLElement>("[data-app-code]")?.dataset.appCode)
      .toBe("none");
    expect(document.querySelector("[data-get-code]")).toBeNull();
    await expect.element(page.getByRole("heading", { name: t("app.code.noCode") })).toBeVisible();
    expect(document.querySelector("[data-app-code]")?.textContent).not.toContain(t("app.code.line"));
    expect(badges()).toEqual([
      ["ios", appStoreUrl(APPLE_ID)],
      ["android", PLAY_URL],
    ]);
  });

  test("on a computer, before the first step: a code for the phone and each store's badge; Not now opens the first step", async () => {
    resetAppOffer(BOTH);
    const device = await open(APP_PAGE, "owner");
    await expect.poll(() => appPage()?.dataset.appPush).toBe("before");
    await expect.element(page.getByRole("heading", { name: t("app.title"), level: 1 })).toBeVisible();
    // No step of the flow: no progress, no foot button.
    expect(document.querySelector("[data-setup-progress], [data-setup-next]")).toBeNull();
    expect(badges()).toEqual([
      ["ios", appStoreUrl(APPLE_ID)],
      ["android", PLAY_URL],
    ]);
    // The code is this site's own address, which sends a phone to its store.
    const code = await found(() =>
      document.querySelector<HTMLImageElement>("[data-app-code] [data-get-code]"),
    );
    expect(code.alt).toBe(t("app.code.label"));
    expect(vi.mocked(qrSvg).mock.calls.at(-1)).toEqual([new URL(GET_PATH, window.location.origin).href]);
    expect(notNow().element().textContent).toBe(t("app.notNow.computer"));
    await userEvent.click(notNow());
    await expect.poll(device.location).toBe(SETUP);
    await onStep("providers");
    await expect.poll(() => pending()?.groupSetup?.[TEST_GROUP.id]?.opened).toBe(true);
  });

  test("on a computer with no App Store page yet, no App Store badge", async () => {
    resetAppOffer(PLAY_ONLY);
    await open(APP_PAGE, "owner");
    await expect.poll(badges).toEqual([["android", PLAY_URL]]);
  });

  test.each([
    ["an iPhone", IPHONE, "ios", appStoreUrl(APPLE_ID)],
    ["an Android phone", ANDROID, "android", PLAY_URL],
  ])(
    "on %s: its own store's badge, no code; Not now sets up in the browser",
    async (_, agent, store, url) => {
      phone(agent);
      resetAppOffer(BOTH);
      const device = await open(APP_PAGE, "owner", { width: 390, height: 844 });
      await expect.poll(badges).toEqual([[store, url]]);
      expect(document.querySelector("[data-app-code]")).toBeNull();
      expect(notNow().element().textContent).toBe(t("app.notNow.browser"));
      await userEvent.click(notNow());
      await expect.poll(device.location).toBe(SETUP);
    },
  );

  test.each([
    ["an iPhone with no App Store page yet", IPHONE, PLAY_ONLY],
    ["an Android phone with no Google Play page yet", ANDROID, { appleId: APPLE_ID, play: false }],
    ["a computer while no store has the app", null, NOWHERE],
  ])("on %s, it goes straight to the first step", async (_, agent, listed) => {
    if (agent) phone(agent);
    resetAppOffer(listed);
    const device = await open(APP_PAGE, "owner");
    await expect.poll(device.location).toBe(SETUP);
    expect(appPage()).toBeNull();
  });

  test("on the demo, it goes straight to the first step", async () => {
    vi.stubEnv("APP_ENV", "demo");
    resetAppOffer(BOTH);
    const device = await open(APP_PAGE, "owner");
    await expect.poll(device.location).toBe(SETUP);
  });

  test("after the last step, Done offers it once more; Not now opens the Timeline", async () => {
    phone(ANDROID);
    resetAppOffer(PLAY_ONLY);
    const device = await open(`${BASE}/setup/medications`, "owner", {
      width: 390,
      height: 844,
      fixtures: [fx.medication()],
    });
    await expect.poll(foot).toEqual(DONE);
    await pressFoot();
    await expect.poll(device.location).toBe(APP_READY);
    await expect.poll(() => appPage()?.dataset.appPush).toBe("after");
    await expect
      .element(
        page.getByRole("heading", {
          name: t("app.readyTitle", { name: TEST_RECIPIENT.preferredName }),
          level: 1,
        }),
      )
      .toBeVisible();
    expect(badges()).toEqual([["android", PLAY_URL]]);
    expect(notNow().element().textContent).toBe(t("app.notNow.timeline"));
    await userEvent.click(notNow());
    await expect.poll(device.location).toBe(TIMELINE);
  });

  test.each([
    ["before the first step", APP_PAGE, SETUP, t("app.haveTitle")],
    ["after the last", APP_READY, TIMELINE, t("app.readyTitle", { name: TEST_RECIPIENT.preferredName })],
  ])(
    "on an Android phone that has the app, %s: the button that opens it there, and no badge",
    async (_, path, opens, title) => {
      phone(ANDROID);
      hasApp();
      resetAppOffer(PLAY_ONLY);
      await open(path, "owner", { width: 320, height: 700 });
      await expect.element(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
      const button = await found(() => document.querySelector<HTMLAnchorElement>("[data-app-open]"));
      expect(button.getAttribute("href")).toBe(
        `intent://${window.location.host}${opens}#Intent;scheme=https;package=com.caretook.app;` +
          `S.browser_fallback_url=${encodeURIComponent(PLAY_URL)};end`,
      );
      expect(badges()).toEqual([]);
      expect(notNow().element()).toBeVisible();
    },
  );

  test("a browser that doesn't answer in time leaves the store's badge, which then stays", async () => {
    phone(ANDROID);
    let answer = (_: unknown[]) => {};
    Object.defineProperty(navigator, "getInstalledRelatedApps", {
      configurable: true,
      value: () => new Promise<unknown[]>((resolve) => (answer = resolve)),
    });
    resetAppOffer(PLAY_ONLY);
    await open(APP_PAGE, "owner");
    await expect.poll(badges).toEqual([["android", PLAY_URL]]);
    answer([{ platform: "play", id: "com.caretook.app" }]);
    await new Promise((settled) => setTimeout(settled, 50));
    expect(badges()).toEqual([["android", PLAY_URL]]);
  });

  test("a skipped last step offers it too, and in the app the address opens the Timeline", async () => {
    resetAppOffer(PLAY_ONLY);
    const device = await open(`${BASE}/setup/medications`, "owner");
    await expect.poll(foot).toEqual(SKIP);
    await pressFoot();
    await expect.poll(device.location).toBe(APP_READY);
    await device.screen.unmount();
    inApp();
    const app = await open(APP_READY, "owner");
    await expect.poll(app.location).toBe(TIMELINE);
  });
});

describe("the step's paste button, on the web", () => {
  const pasteButton = () => document.querySelector("[data-setup-page] [data-scan-button]");
  const rule = () => document.querySelector("[data-setup-page] [data-or-type]");
  const getApp = () => document.querySelector<HTMLAnchorElement>("[data-setup-page] [data-get-app] a");

  test("says the app scans, with the way to the page that offers it, over a ruled 'or type one in'; all three go with the flag", async () => {
    onTestFinished(clearFlagOverrides);
    resetAppOffer(PLAY_ONLY);
    const device = await open(SETUP, "owner");
    await expect.poll(pasteButton).not.toBeNull();
    expect(pasteButton()?.getAttribute("data-scan-button")).toBe("paste");
    expect(rule()?.textContent).toBe(t("scanFirst.orType"));
    expect(getApp()?.textContent).toBe(t("app.get"));
    // The button, the line, the rule, then the form.
    const order = await Promise.all(
      [pasteButton, getApp, rule, () => form("data-provider-form")].map((read) => found(read)),
    );
    const follows = order.slice(1).map((el, i) => order[i]?.compareDocumentPosition(el));
    expect(follows.every((at) => (at ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

    setFlagOverride("listScan", false);
    await expect.poll(pasteButton).toBeNull();
    expect(rule()).toBeNull();
    expect(getApp()).toBeNull();
    setFlagOverride("listScan", true);
    await expect.poll(rule).not.toBeNull();

    await userEvent.click(await found(getApp));
    await expect.poll(device.location).toBe(APP_PAGE);
  });

  test("opens this page in the app on an Android phone that has it", async () => {
    phone(ANDROID);
    hasApp();
    resetAppOffer(PLAY_ONLY);
    await open(SETUP, "owner");
    await expect.poll(() => getApp()?.textContent).toBe(t("app.open"));
    expect(getApp()?.getAttribute("href")).toContain(`intent://${window.location.host}${SETUP}`);
  });

  // At 320 the link wraps onto a line of its own.
  test.each([320, 390])(
    "on a phone %i wide, Get the app opens its store, its 44px tap area clear of the button above",
    async (width) => {
      phone(ANDROID);
      resetAppOffer(PLAY_ONLY);
      await open(SETUP, "owner", { width, height: 844 });
      await expect.poll(() => getApp()?.href).toBe(PLAY_URL);
      const link = getApp()!.getBoundingClientRect();
      expect(link.height).toBeGreaterThanOrEqual(44);
      expect(link.top).toBeGreaterThanOrEqual(pasteButton()!.getBoundingClientRect().bottom);
    },
  );

  test.each([
    ["an iPhone, no App Store page yet", IPHONE, PLAY_ONLY],
    ["a computer, the app in no store", null, NOWHERE],
  ])("with no app to offer (%s), the button and the rule stand alone", async (_, agent, listed) => {
    if (agent) phone(agent);
    resetAppOffer(listed);
    await open(SETUP, "owner", { width: 390, height: 844 });
    await expect.poll(rule).not.toBeNull();
    expect(getApp()).toBeNull();
  });
});

describe("who gets the pages", () => {
  test.each(["bogus", "profile", "period", "install"])(
    "the address setup/%s goes to the first step",
    async (last) => {
      const device = await open(`${BASE}/setup/${last}`, "owner");
      await expect.poll(device.location).toBe(SETUP);
      await expect.poll(setupPage).not.toBeNull();
    },
  );

  test("the providers step's old address opens the contacts step, its search kept", async () => {
    const device = await open(`${BASE}/setup/providers?from=mail`, "owner");
    await expect.poll(device.location).toBe(`${SETUP}?from=mail`);
    await expect.poll(() => setupPage()?.getAttribute("data-setup-page")).toBe("providers");
  });

  // Who sets a group up, by role and who joined first: groupSetup.test.ts's `setsUpGroup`.
  test.each([SETUP, APP_PAGE])(
    "a second owner opening %s lands on the Timeline, recording nothing",
    async (url) => {
      const device = await open(url, "owner", { after: true });
      await expect.poll(device.location).toBe(TIMELINE);
      expect(setupPage()).toBeNull();
      expect(appPage()).toBeNull();
      expect(pending()).toBeNull();
    },
  );

  test("a first member who can't write lands on the Timeline", async () => {
    const device = await open(SETUP, "viewer");
    await expect.poll(device.location).toBe(TIMELINE);
    expect(setupPage()).toBeNull();
  });
});
