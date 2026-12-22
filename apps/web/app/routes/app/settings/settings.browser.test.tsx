import type { DeviceRoute } from "../../../../test/device";

import { settings as settingsText } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { legalLinks } from "~/lib/auth/legalLinks";
import * as home from "~/routes/app/home/route";
import * as account from "./account/route";
import * as accountTabs from "./accountTabs/route";
import * as contact from "./contact/route";
import * as data from "./data/route";
import * as display from "./display/route";
import * as settingsIndex from "./index/route";
import * as language from "./language/route";
import * as settingsLayout from "./layout/route";
import * as signIn from "./sign-in/route";
import * as timelineLayout from "./timeline/route";
import * as units from "./units/route";
import { refusal } from "../../../../test/api";
import { renderWithDevice } from "../../../../test/device";
import { found } from "../../../../test/found";
import { TEST_USER } from "../../../../test/fixtures";
import { getByCss } from "../../../../test/locators";
import { deviceText } from "~/lib/i18n/text";
import { LANGUAGE_KEY } from "~/lib/i18n/language";
import { setView, TIMELINE_ROUTES, TIMELINE_URL, view, world } from "../groups/timeline/timelineWorld";

// Account settings (ui.mjs's settings steps): Display's cards, their choices
// named radiogroups that the arrow keys move and that save on tap, the old
// addresses that lead there, and Account's tabs (the frame by width is
// settingsFrame.browser.test.tsx's).
// Then the layout choice in Settings and the timeline's toggle as one
// preference (settings-layout.mjs's steps), against a stand-in for the
// account's server copy. Offline, a change kept pending on the device and
// applying at once is at the end; it reaching the server, and a real load
// reading the server's copy, are layout-offline.mjs's.

const ROUTES: DeviceRoute[] = [
  {
    path: "/app/settings",
    module: settingsLayout,
    children: [
      { path: "/app/settings", id: "settings-index", module: settingsIndex },
      { path: "/app/settings/units", module: units },
      { path: "/app/settings/language", module: language },
      { path: "/app/settings/timeline", module: timelineLayout },
      { path: "/app/settings/display", module: display },
      {
        path: "/app/settings",
        id: "account-tabs",
        module: accountTabs,
        children: [
          { path: "/app/settings/account", module: account },
          { path: "/app/settings/contact", module: contact },
          { path: "/app/settings/sign-in", module: signIn },
          { path: "/app/settings/data", module: data },
        ],
      },
    ],
  },
];

const open = (url: string, width?: number, api?: Record<string, (input: unknown) => unknown>) =>
  renderWithDevice({ route: ROUTES, url, width, api });

// The session gone: the server answers 401, and the change is kept as offline.
const signedOut = () => refusal("permissions:unauthenticated");
const goneApi = { "me.updatePreferences": signedOut };
const gonePending = () =>
  JSON.parse(localStorage.getItem(`caretook:settings-pending:${TEST_USER.id}`) ?? "null") as unknown;
const pendingLine = () => page.getByRole("status").filter({ hasText: settingsText.text.saved.pending });

// One width: what these pages hold doesn't change with it (the frame by width is settingsFrame.browser.test.tsx's).
describe("the settings pages", () => {
  test("Display's units: five named choices, one unit chosen in each, that the arrow keys move; with the session gone, a tapped unit is pending on the device at once, with no error", async () => {
    await open("/app/settings/display", undefined, goneApi);
    await expect.element(page.getByRole("heading", { name: "Display", level: 1 })).toBeVisible();
    const units = page.getByRole("region", { name: "Units" });
    const names = ["Temperature", "Weight", "Blood sugar", "Fluid volume", "Food energy"];
    expect(units.getByRole("radiogroup").elements()).toHaveLength(names.length);
    for (const name of names)
      expect(
        units.getByRole("radiogroup", { name }).getByRole("radio", { checked: true }).elements(),
      ).toHaveLength(1);

    await userEvent.click(getByCss('input[name="temperature"][value="c"]'));
    await expect.element(pendingLine()).toBeVisible();
    expect(page.getByRole("alert").elements()).toHaveLength(0);
    expect(gonePending()).toMatchObject({ units: { temperature: "c" } });

    const checked = () =>
      document.querySelector<HTMLInputElement>('input[name="temperature"]:checked')?.value;
    getByCss('input[name="temperature"][value="c"]').element().focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect.poll(checked).toBe("f");
    expect(gonePending()).toMatchObject({ units: { temperature: "f" } });
  });

  test("Display's timeline layout (Condensed or Full), then easy mode; with the session gone, a chosen layout is pending on the device, with no error", async () => {
    await open("/app/settings/display", undefined, goneApi);
    const options = (name: string) =>
      page
        .getByRole("radiogroup", { name })
        .getByRole("radio")
        .elements()
        .map((r) => r.getAttribute("aria-label"));
    await expect.poll(() => options("Timeline layout")).toEqual(["Condensed", "Full"]);
    expect(options("Easy mode")).toEqual(["Always", "Never"]);

    await userEvent.click(getByCss('input[name="timelineView"][value="cards"]'));
    await expect.element(pendingLine()).toBeVisible();
    expect(page.getByRole("alert").elements()).toHaveLength(0);
    expect(gonePending()).toEqual({ timelineView: "cards" });
  });

  test("two quick taps on two units, the first save still out: the server ends with both", async () => {
    const saves: unknown[] = [];
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await open("/app/settings/display", undefined, {
      "me.updatePreferences": async (input: unknown) => {
        saves.push(input);
        if (saves.length === 1) await held;
        return { preferences: input };
      },
    });
    await userEvent.click(getByCss('input[name="temperature"][value="c"]'));
    await expect.poll(() => saves).toHaveLength(1);
    await userEvent.click(getByCss('input[name="weight"][value="kg"]'));
    release();
    await expect.element(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
    // Each save is the whole of the units, so the last is what the server keeps.
    expect(saves.at(-1)).toMatchObject({ units: { temperature: "c", weight: "kg" } });
  });

  test.each(["units", "language", "timeline"])(
    "the old address %s opens Display, with its search and hash",
    async (old) => {
      const device = await open(`/app/settings/${old}?from=mail#layout-heading`);
      await expect.element(page.getByRole("heading", { name: "Display", level: 1 })).toBeVisible();
      expect(device.location() + device.hash()).toBe("/app/settings/display?from=mail#layout-heading");
    },
  );

  test("Account: each tab shows its own cards and no other's, under one heading; Sign out is Profile's last", async () => {
    await open("/app/settings/account");
    const cards = () =>
      [...document.querySelectorAll<HTMLElement>("main section [data-section]")].map(
        (el) => el.dataset.section,
      );
    const tab = (name: string) => userEvent.click(page.getByRole("link", { name, exact: true }));
    const heading = page.getByRole("heading", { level: 1 });
    await expect.poll(cards).toEqual(["avatar", "name", "email"]);
    // Its card has no title. What it does is layout/signOut.browser.test.tsx's.
    const controls = [...document.querySelectorAll("main section button:not(dialog *)")];
    expect(controls.at(-1)).toBe(page.getByRole("button", { name: "Sign out" }).element());
    await expect.element(heading).toHaveTextContent("Account");
    await expect.element(page.getByRole("textbox", { name: /Your name/ })).toHaveValue(TEST_USER.name);
    expect(document.querySelector('main [data-field="email"]')?.textContent?.trim()).toBe(TEST_USER.email);

    await tab("Contact");
    await expect.element(page.getByRole("region", { name: "Contact", exact: true })).toBeVisible();
    await tab("Sign-in");
    await expect.poll(cards).toEqual(["password", "two-factor", "passkeys"]);
    await tab("Data");
    await expect.element(page.getByRole("region", { name: "Delete my account" })).toBeVisible();
    // Storage needs a connection.
    expect(cards()).toEqual(["export", "legal", "delete-account"]);
    await expect.element(heading).toHaveTextContent("Account");
    // The three legal pages, each opening in a new tab.
    for (const { label, href } of legalLinks(import.meta.env.VITE_API_ORIGIN)) {
      const link = page.getByRole("link", { name: label, exact: true });
      await expect.element(link).toHaveAttribute("href", href);
      await expect.element(link).toHaveAttribute("target", "_blank");
      await expect.element(link).toHaveAttribute("rel", "noreferrer");
    }
  });
});

describe("the timeline layout: Settings and the timeline's toggle change one preference", () => {
  /**
   * The account's preferences on the server, as `me.get` and
   * `me.updatePreferences` read and write them. `hold()` keeps the next saves
   * in flight until `release()`.
   */
  const account = (timelineView: "rows" | "cards" = "rows") => {
    const prefs = { units: {}, timelineView, easyMode: "group" };
    let held: Promise<void> | null = null;
    let release = () => {};
    const api = {
      "me.get": () => ({ ...prefs }),
      "me.updatePreferences": async (input: unknown) => {
        await held;
        Object.assign(prefs, input);
        return { preferences: { ...prefs }, ...prefs };
      },
    };
    const hold = () => {
      held = new Promise((r) => (release = r));
    };
    return { prefs, api, hold, release: () => release() };
  };

  const ROUTES_WITH_TIMELINE: DeviceRoute[] = [
    { path: "/app", id: "home", module: home },
    ...TIMELINE_ROUTES,
    ...ROUTES,
  ];
  /** A device signed in to the account, on the timeline, with the /app frame. */
  const openOn = (api: ReturnType<typeof account>["api"]) =>
    renderWithDevice({ route: ROUTES_WITH_TIMELINE, url: TIMELINE_URL, frame: true, fixtures: world(), api });

  const layout = () => page.getByRole("radiogroup", { name: "Timeline layout" });
  const chosen = () =>
    (layout().getByRole("radio").elements() as HTMLInputElement[])
      .filter((r) => r.checked)
      .map((r) => r.getAttribute("aria-label"))
      .join(",");
  /** Settings through the account menu, then its Display subpage (the list at 420). */
  const openSettings = async (device: Awaited<ReturnType<typeof openOn>>) => {
    await userEvent.click(page.getByRole("button", { name: `Account menu for ${TEST_USER.name}` }));
    await userEvent.click(page.getByRole("menuitem", { name: "Settings" }));
    await expect.poll(device.location).toBe("/app/settings");
    await userEvent.click(page.getByRole("link", { name: /^Display/ }));
    await expect.element(layout()).toBeVisible();
    expect(device.location()).toBe("/app/settings/display");
  };
  /** The timeline through the frame's own link to it. */
  const openTimelineFromHeader = async (device: Awaited<ReturnType<typeof openOn>>) => {
    await userEvent.click(page.getByRole("link", { name: "Timeline", exact: true }));
    await expect.poll(device.location).toBe(TIMELINE_URL);
    await expect.poll(view).toBeDefined();
  };
  /** This browser's storage (the settings cache), to put back for "the same browser" later. */
  const storage = () =>
    Object.keys(localStorage).map((k): [string, string] => [k, localStorage.getItem(k) ?? ""]);
  const restore = (entries: [string, string][]) => {
    localStorage.clear();
    for (const [k, v] of entries) localStorage.setItem(k, v);
  };

  test("the timeline's toggle back to Condensed, then Settings at once (the save still in flight), shows Condensed", async () => {
    const server = account("cards");
    const device = await openOn(server.api);
    await expect.poll(view).toBe("cards");

    server.hold();
    await setView("Condensed");
    // Settings opens while the toggle's save is still on its way.
    const opening = openSettings(device);
    await expect.poll(device.location).toBe("/app/settings/display");
    expect(server.prefs.timelineView).toBe("cards");
    server.release();
    await opening;
    expect(chosen()).toBe("Condensed");
    expect(server.prefs.timelineView).toBe("rows");
  });

  test("Full in Settings saves at once, and the timeline then shows it; the choice follows the account to a second browser, both ways", async () => {
    const server = account("rows");
    // The first browser chooses Full in Settings.
    const first = await openOn(server.api);
    await expect.poll(view).toBe("rows");
    await openSettings(first);
    expect(chosen()).toBe("Condensed");
    await userEvent.click(layout().getByRole("radio", { name: "Full" }));
    await expect.element(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
    expect(chosen()).toBe("Full");
    expect(server.prefs.timelineView).toBe("cards");
    // Saved at once: the timeline then shows the full layout.
    await openTimelineFromHeader(first);
    await expect.poll(view).toBe("cards");
    await first.screen.unmount();
    const firstBrowser = storage();

    // A second browser (nothing stored yet) shows the account's Full, then chooses Condensed.
    localStorage.clear();
    const second = await openOn(server.api);
    await expect.poll(view).toBe("cards");
    await openSettings(second);
    expect(chosen()).toBe("Full");
    await userEvent.click(layout().getByRole("radio", { name: "Condensed" }));
    await expect.element(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
    expect(server.prefs.timelineView).toBe("rows");
    await second.screen.unmount();

    // The first browser's next visit follows the second's choice over its own cached Full.
    restore(firstBrowser);
    const again = await openOn(server.api);
    await expect.poll(view).toBe("rows");
    await openSettings(again);
    expect(chosen()).toBe("Condensed");
  });
});

test("Language, named by its card's heading: a choice saves and the page switches with no reload", async () => {
  const saves: unknown[] = [];
  const device = await renderWithDevice({
    route: ROUTES,
    url: "/app/settings/display",
    frame: true,
    api: {
      "me.updatePreferences": (input: unknown) => {
        saves.push(input);
        return { preferences: input };
      },
    },
  });
  const group = page.getByRole("radiogroup", { name: "Language" });
  await expect.element(group.getByRole("radio", { name: "English" })).toBeChecked();
  const shownHeading = page.getByRole("heading", { name: "Language" }).element();

  await userEvent.click(group.getByRole("radio", { name: "Español" }));
  await expect.element(page.getByRole("heading", { name: "Idioma" })).toBeVisible();
  await expect
    .element(page.getByRole("radiogroup", { name: "Idioma" }).getByRole("radio", { name: "Español" }))
    .toBeChecked();
  await expect.element(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  expect(saves).toEqual([{ language: "es" }]);
  // The same element, its words changed: the page never loaded again.
  expect(page.getByRole("heading", { name: "Idioma" }).element()).toBe(shownHeading);
  expect(device.location()).toBe("/app/settings/display");
  expect(deviceText.language).toBe("es");
  expect(localStorage.getItem(LANGUAGE_KEY)).toBe("es");
  expect(document.cookie).toContain(`${LANGUAGE_KEY}=es`);
});

// Offline (the test device has no server: every call fails as a lost
// connection does), a settings change is kept pending on the device and
// applies at once (layout-offline.mjs's one-device steps). The pending
// change reaching the server on the next online load is that check's.
describe("offline: a change is pending on the device and applies at once", () => {
  const PENDING_KEY = `caretook:settings-pending:${TEST_USER.id}`;
  const pending = () =>
    JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null") as Record<string, unknown> | null;

  test("Units: °C is saved on this device, pending, with no error; the vitals sheet then shows °C", async () => {
    const settings = await open("/app/settings/display");
    const celsius = await found(() =>
      document.querySelector<HTMLInputElement>('input[name="temperature"][value="c"]'),
    );
    expect(document.querySelector<HTMLInputElement>('input[name="temperature"][value="f"]')?.checked).toBe(
      true,
    );
    await userEvent.click(celsius);
    await expect.element(page.getByRole("status").filter({ hasText: "on this device" })).toBeVisible();
    expect(page.getByRole("alert").elements()).toHaveLength(0);
    expect(pending()).toMatchObject({ units: { temperature: "c" } });
    await settings.screen.unmount();

    await renderWithDevice({
      route: TIMELINE_ROUTES,
      url: `${TIMELINE_URL}/new/vital?type=temperature`,
      fixtures: world(),
    });
    const dialog = await found(() => document.querySelector('[role="dialog"]'));
    await expect
      .poll(
        () => document.querySelector<HTMLInputElement>('[role="dialog"] input[name="vital.0.type"]')?.value,
      )
      .toBe("temperature");
    const labels = [...dialog.querySelectorAll(".label")].map((l) => l.textContent?.trim()).join(",");
    expect(labels).toContain("°C");
    expect(labels).not.toContain("°F");
  });

  test("the timeline's Full is pending, and still shown when the timeline opens again", async () => {
    const first = await renderWithDevice({ route: TIMELINE_ROUTES, url: TIMELINE_URL, fixtures: world() });
    await expect.poll(view).toBe("rows");
    await setView("Full");
    await expect.poll(() => pending()?.timelineView).toBe("cards");
    await first.screen.unmount();

    await renderWithDevice({ route: TIMELINE_ROUTES, url: TIMELINE_URL, fixtures: world() });
    await expect.poll(view).toBe("cards");
    expect(pending()?.timelineView).toBe("cards");
  });
});
