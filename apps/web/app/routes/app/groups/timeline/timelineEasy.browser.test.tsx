import type { DeviceRoute } from "../../../../../test/device";
import type { Fixtures, GroupRole } from "../../../../../test/fixtures";

import { afterEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as entry from "~/routes/app/groups/entry/route";
import * as settingsLayout from "~/routes/app/settings/layout/route";
import * as timelineSettings from "~/routes/app/settings/timeline/route";
import { jot as jotText } from "@caretook/data/i18n";
import { cacheSettings } from "~/lib/app-shell/me";
import { applyLanguage } from "~/lib/i18n/language";
import spanishJot from "../../../../../../../packages/data/src/i18n/es/jot";
import { apiCalls } from "../../../../../test/api";
import { rgba } from "@caretook/ui/test";
import { found, TEST_NOW, waitUntil } from "../../../../../test/found";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, recordTag, tag, TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../../../test/fixtures";
import * as editSheet from "./edit/route";
import * as newSheet from "./new/route";
import * as timeline from "./route";
import { daysAgo } from "../periods/periodWorld";
import { easyTodayText } from "./EasyTimeline";
import { pressEasyMode } from "./timelineWorld";

// Easy mode on the timeline, in the real /app frame on the test device: the
// easy view (large type, the box, the full timeline's search, filters, row
// menus and edit sheets) and the reduced header, who gets it (an easy role
// always; anyone else by their own setting, live, or this device's toggle;
// `resolveEasyMode` has every combination), an easy role arriving from
// another device, viewers, and the account setting. The easy roles' own
// timelines are timelineEasyLock.browser.test.tsx's.

const TIMELINE = "/app/groups/:groupId/timeline";
const ROUTES: DeviceRoute[] = [
  {
    path: TIMELINE,
    module: timeline,
    children: [
      { path: `${TIMELINE}/new/:kind`, module: newSheet },
      { path: `${TIMELINE}/:entryId/edit`, module: editSheet },
    ],
  },
  { path: "/app/groups/:groupId/entries/:entryId", module: entry },
  {
    path: "/app/settings",
    module: settingsLayout,
    children: [{ path: "/app/settings/timeline", module: timelineSettings }],
  },
];
const TIMELINE_URL = `/app/groups/${TEST_GROUP.id}/timeline`;

/** Your membership, with a known id so another device's change can replace it. */
const MEMBERSHIP = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f5a01";
const membership = (role: GroupRole) => fx.member({ id: MEMBERSHIP, userId: TEST_USER.id, role });

const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));
const ENTRIES = [
  fx.note({ occurredAt: minutesAgo(10), text: "Slept well after lunch" }),
  fx.symptom({ name: "Sore knee", severity: 3, occurredAt: minutesAgo(20) }),
];

const SETTINGS_KEY = `caretook:settings:${TEST_USER.id}`;
const TOGGLE_KEY = `caretook:easyMode:${TEST_USER.id}:${TEST_GROUP.id}`;
const setOwnSetting = (easyMode: string) => localStorage.setItem(SETTINGS_KEY, JSON.stringify({ easyMode }));

/** The timeline as `role`; `easyMode` is your own setting saying Easy mode. */
const open = ({
  role = "caretaker",
  easyMode = false,
  url = TIMELINE_URL,
  api,
  extra = [],
}: {
  role?: GroupRole;
  easyMode?: boolean;
  url?: string;
  api?: Record<string, (input: unknown) => unknown>;
  extra?: Fixtures[];
} = {}) => {
  if (easyMode) setOwnSetting("easy");
  return renderWithDevice({
    route: ROUTES,
    url,
    role: null,
    frame: true,
    fixtures: [membership(role), ...ENTRIES, ...extra],
    api,
  });
};

afterEach(async () => {
  await page.viewport(420, 900);
  localStorage.removeItem(SETTINGS_KEY);
  localStorage.removeItem(`caretook:settings-pending:${TEST_USER.id}`);
  localStorage.removeItem(TOGGLE_KEY);
});

const easyView = () => document.querySelector("[data-easy-timeline]");
const isEasy = () => !!easyView();
/** Whether it has an edge to see, so it reads as a button. */
const edged = (el: Element) => {
  const { borderTopColor, borderTopWidth } = getComputedStyle(el);
  return parseFloat(borderTopWidth) > 0 && rgba(borderTopColor)[3] > 0;
};
const heightOf = (el: Element) => el.getBoundingClientRect().height;
const header = () => document.querySelector("body header")!;
const userButton = () => page.getByRole("button", { name: `Account menu for ${TEST_USER.name}` });
const rows = () => [...document.querySelectorAll("[data-easy-list] ol > li")];
const menuItems = () =>
  [...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].map((el) => el.textContent?.trim());

describe("the mic tip", () => {
  test("shows only where canDictate says so", async () => {
    // A phone: a coarse pointer and an Android user agent.
    const media = window.matchMedia.bind(window);
    const matchSpy = vi
      .spyOn(window, "matchMedia")
      .mockImplementation((q) => (q.includes("pointer: coarse") ? { ...media(q), matches: true } : media(q)));
    const uaSpy = vi
      .spyOn(navigator, "userAgent", "get")
      .mockReturnValue("Mozilla/5.0 (Linux; Android 14; Pixel 8)");
    try {
      await open({ easyMode: true });
      await waitUntil(isEasy, "the easy view");
      await expect.element(page.getByText(jotText.text.box.dictationHint)).toBeVisible();
      expect(document.querySelectorAll("[data-dictation-hint]")).toHaveLength(1);
      // The ? at the end of the field's row, level with it; the tip alone on a line below.
      const help = await found(() =>
        document.querySelector<HTMLElement>('[data-quick-entry] button[aria-label="Quick tips"]'),
      );
      const field = page.getByRole("textbox", { name: "What happened?" }).element().getBoundingClientRect();
      const mark = help.getBoundingClientRect();
      expect(mark.left).toBeGreaterThanOrEqual(field.right);
      expect(Math.abs(mark.top + mark.height / 2 - (field.top + field.height / 2))).toBeLessThanOrEqual(1);
      const tip = (
        await found(() => document.querySelector<HTMLElement>("[data-dictation-hint]"))
      ).getBoundingClientRect();
      expect(tip.top).toBeGreaterThanOrEqual(field.bottom);
      expect(tip.left).toBeLessThanOrEqual(field.left + 1);
    } finally {
      matchSpy.mockRestore();
      uaSpy.mockRestore();
    }
  });

  test("in Spanish (the plain box, no tips) the tip still shows, without a ?, the first line under the box as clear of it as in English", async () => {
    const media = window.matchMedia.bind(window);
    const matchSpy = vi
      .spyOn(window, "matchMedia")
      .mockImplementation((q) => (q.includes("pointer: coarse") ? { ...media(q), matches: true } : media(q)));
    const uaSpy = vi
      .spyOn(navigator, "userAgent", "get")
      .mockReturnValue("Mozilla/5.0 (Linux; Android 14; Pixel 8)");
    try {
      await open({ easyMode: true });
      await waitUntil(isEasy, "the easy view");
      /** From the field's bottom edge to the top of a line under it. */
      const gapTo = (line: Element) => {
        const field = document.querySelector('[data-quick-entry] textarea[name="quickEntry"]');
        return line.getBoundingClientRect().top - (field?.getBoundingClientRect().bottom ?? NaN);
      };
      const english = page.getByText(jotText.text.box.dictationHint);
      await expect.element(english).toBeVisible();
      const gap = gapTo(english.element());
      expect(gap).toBeGreaterThan(0);

      await applyLanguage("es");
      await expect.element(page.getByText(spanishJot.text.box.dictationHint)).toBeVisible();
      const first = page.getByText(spanishJot.text.plainBox.help);
      await expect.element(first).toBeVisible();
      expect(Math.abs(gapTo(first.element()) - gap)).toBeLessThanOrEqual(0.5);
      expect(document.querySelectorAll('[data-quick-entry] button[aria-label="Quick tips"]')).toHaveLength(0);
    } finally {
      matchSpy.mockRestore();
      uaSpy.mockRestore();
      await applyLanguage("en");
    }
  });
});

describe("the easy view", () => {
  test("a caretaker who chose easy mode: today's date as the title, the box at the normal size, then the search and filters, then rows with every menu, a reduced header and Full app; at 390px the Filter, Date and Search buttons fit the page, and each opens what it opened; still saves through the box, on the device", async () => {
    const device = await open({ easyMode: true });
    await waitUntil(isEasy, "the easy view");

    // Today is the title; the recipient's name is the header's alone.
    await expect
      .element(
        page.getByRole("heading", { level: 1, name: easyTodayText(new Date(TEST_NOW), "en"), exact: true }),
      )
      .toBeVisible();
    expect(
      page.getByRole("main").getByRole("heading", { name: TEST_RECIPIENT.preferredName }).elements(),
    ).toHaveLength(0);
    expect(easyView()?.querySelector("header")?.textContent).not.toContain(TEST_RECIPIENT.preferredName);
    expect(header().textContent).toContain(TEST_RECIPIENT.preferredName);
    // The box at the normal size, then the search and Filter row, then the rows; no dictation tip on a desktop.
    const box = page.getByRole("textbox", { name: "What happened?" });
    await expect.element(box).toBeVisible();
    expect(getComputedStyle(box.element()).fontSize).toBe("16px");
    const section = document.querySelector("[data-quick-entry]")!;
    const list = document.querySelector("[data-easy-list]")!;
    expect(section.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const chips = section.parentElement!.nextElementSibling!;
    // Easy mode's three toolbar buttons carry their word and are 44px tall.
    const toolbar = [...chips.querySelectorAll<HTMLButtonElement>("button")].slice(0, 3);
    expect(toolbar.map((b) => b.textContent?.trim())).toEqual(["Filter", "Date", "Search"]);
    for (const b of toolbar) {
      expect(heightOf(b)).toBeGreaterThanOrEqual(44);
      expect(edged(b)).toBe(true);
    }
    expect(chips.querySelector("button[data-filter-button]")?.textContent?.trim()).toBe("Filter");
    // No View options in the easy view's toolbar (the full view's sits at its end).
    expect(chips.querySelector('button[aria-label="View options"]')).toBeNull();
    expect(chips.nextElementSibling).toBe(list);
    expect(document.querySelector("[data-dictation-hint]")).toBeNull();
    // No heading above the page title's size anywhere in easy mode.
    const headings = (await found(easyView)).querySelectorAll("h1, h2, h3");
    expect([...headings].every((h) => parseFloat(getComputedStyle(h).fontSize) <= 20)).toBe(true);

    // The rows, with the full timeline's ⋯ menus; the kind icon and initials aren't filters.
    await waitUntil(() => rows().length === 2, "the rows");
    // At the full timeline's scale: no zoom on the list or its day summaries.
    const easyList = await found(() => document.querySelector("[data-easy-list]"));
    expect(getComputedStyle(easyList).zoom).toBe("1");
    expect(
      document.querySelector("[data-easy-list] [style*='zoom'], [data-easy-list] [class*='zoom']"),
    ).toBeNull();
    expect(document.querySelectorAll("[data-easy-list] [data-easy]").length).toBe(2);
    expect(document.querySelectorAll('[data-easy-list] button[aria-label^="Actions"]')).toHaveLength(2);
    expect(page.getByRole("link", { name: /^Show only/ }).elements()).toHaveLength(0);
    // The note opens its page; the symptom its edit sheet.
    expect(document.querySelectorAll("[data-easy-list] a[href*='/entries/']")).toHaveLength(1);
    expect(document.querySelectorAll("[data-easy-list] a[href*='/edit']")).toHaveLength(1);

    // Hidden: the + menu, View options (layout, summaries) and strips.
    expect(page.getByRole("button", { name: /^Add to / }).elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: "View options" }).elements()).toHaveLength(0);
    expect(page.getByRole("navigation", { name: "Show entries" }).elements()).toHaveLength(0);

    // The header: the mark, search, the sync status and the user menu; no tab bar.
    expect(
      header().querySelector(`[data-region="search"] a[href="/app/groups/${TEST_GROUP.id}/search"]`),
    ).not.toBeNull();
    expect(header().querySelector('[data-region="sections"] nav')).toBeNull();
    expect(page.getByRole("button", { name: /switch care group$/ }).elements()).toHaveLength(0);
    expect(document.querySelector('nav[data-tab-bar][aria-label="Group sections"]')).toBeNull();
    await userEvent.click(userButton());
    await expect.poll(menuItems).toEqual(["Settings", "Help", "Report a problem", "Full app", "Sign out"]);
    await userEvent.keyboard("{Escape}");
    await page.viewport(390, 900);
    await waitUntil(isEasy, "the easy view");
    const narrowChips = document.querySelector("[data-timeline-filters]")!;
    const narrowToolbar = [...narrowChips.querySelectorAll<HTMLButtonElement>("button")].slice(0, 3);
    expect(narrowToolbar.map((b) => b.textContent?.trim())).toEqual(["Filter", "Date", "Search"]);
    for (const b of narrowToolbar) {
      expect(b.scrollWidth).toBeLessThanOrEqual(b.clientWidth);
      expect(b.getBoundingClientRect().right).toBeLessThanOrEqual(document.documentElement.clientWidth);
    }

    // Search: the field, closed till then, opens and takes focus; its button says it is expanded.
    expect(document.querySelector("[data-search-field]")?.closest("[inert]")).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Search" }));
    await waitUntil(
      () => document.activeElement?.matches("[data-search-field]") ?? false,
      "the search field",
    );
    await expect
      .element(page.getByRole("button", { name: "Search" }))
      .toHaveAttribute("aria-expanded", "true");

    // Date: the day dialog.
    await userEvent.click(page.getByRole("button", { name: "Date" }));
    await expect.element(page.getByRole("dialog", { name: "Go to a day" })).toBeVisible();
    await userEvent.keyboard("{Escape}");

    // Filter: the filter sheet.
    await userEvent.click(page.getByRole("button", { name: "Filter" }));
    await expect.element(page.getByRole("dialog", { name: "Filter entries" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("dialog", { name: "Filter entries" })).not.toBeInTheDocument();
    await page.viewport(420, 900);
    await waitUntil(isEasy, "the easy view");
    await userEvent.fill(page.getByRole("textbox", { name: "What happened?" }), "bp 130/85");
    await waitUntil(() => !!document.querySelector("[data-quick-card]"), "the card");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect
      .poll(async () => (await device.queued()).filter((op) => op.type === "timeline_entry").length)
      .toBe(1);
    await waitUntil(() => rows().length === 3, "the new row");
  });

  test("Remove my last entry and Full app look like buttons, 44px tall; the full timeline's Easy mode has no edge", async () => {
    await open({
      extra: [fx.note({ occurredAt: minutesAgo(1), createdBy: TEST_USER.id, text: "Ate lunch" })],
    });
    const toggle = () => document.querySelector<HTMLElement>("main [data-easy-toggle]");
    expect(edged(await found(toggle))).toBe(false);
    await pressEasyMode();
    await waitUntil(isEasy, "the easy view");
    const last = await found(() => document.querySelector<HTMLElement>("[data-remove-last] button"));
    for (const button of [last, await found(toggle)]) {
      expect(edged(button)).toBe(true);
      expect(heightOf(button)).toBeGreaterThanOrEqual(44);
    }
  });

  test("in Spanish the date starts with a capital", async () => {
    await open({ easyMode: true });
    await waitUntil(isEasy, "the easy view");
    onTestFinished(async () => void (await applyLanguage("en")));
    await applyLanguage("es");
    await expect.poll(() => easyView()?.querySelector("h1")?.textContent).toMatch(/^\p{Lu}.* de /u);
  });

  test("the demo's header has no name, so it goes under the date", async () => {
    vi.stubEnv("DEMO_BUILD", "true");
    onTestFinished(() => void vi.unstubAllEnvs());
    await open({ easyMode: true });
    await waitUntil(isEasy, "the easy view");
    const title = await found(() => easyView()?.querySelector("h1"));
    expect(title.textContent).toBe(easyTodayText(new Date(TEST_NOW), "en"));
    expect(title.nextElementSibling?.textContent).toBe(TEST_RECIPIENT.preferredName);
  });

  test("a day header names the care period: today's, a past day's, and none outside any period", async () => {
    const stay = fx.period({
      type: "hospital",
      startedAt: at(daysAgo(10, 9)),
    });
    const home = fx.period({ type: "home", startedAt: at(daysAgo(4, 9)) });
    await open({
      easyMode: true,
      extra: [
        stay,
        home,
        fx.note({ occurredAt: at(daysAgo(7, 12)), text: "In the ward" }),
        fx.note({ occurredAt: at(daysAgo(15, 12)), text: "Before any period" }),
      ],
    });
    await waitUntil(() => isEasy() && rows().length === 4, "the rows");
    const lines = () =>
      [...document.querySelectorAll("[data-easy-list] [data-day-header]")].map(
        (h) => h.querySelector<HTMLElement>("[data-period-line]")?.textContent?.trim() ?? null,
      );
    await waitUntil(() => lines().length === 3, "the day headers");
    expect(lines()).toEqual([expect.stringMatching(/^At home · day 5$/), "In hospital · day 4", null]);
    // Today's line links to its period; no Change, no + menu in easy mode.
    const link = document.querySelector<HTMLAnchorElement>("[data-easy-list] [data-period-current]")!;
    expect(link.getAttribute("href")).toBe(`/app/groups/${TEST_GROUP.id}/periods/${home.id}`);
    expect(document.querySelector("[data-period-change]")).toBeNull();
  });

  test("a row shows no author and no tags, where the full timeline's same row shows its tag (its author: authorAvatars.browser.test.tsx)", async () => {
    const NAP = fx.note({ occurredAt: minutesAgo(5), text: "Napped in the chair" });
    const MOOD = tag("Good days");
    await open({ extra: [NAP, MOOD, recordTag(MOOD.id, NAP.id)] });
    await waitUntil(() => !!document.querySelector("main [data-tag-chip]"), "the full row's tag");

    await pressEasyMode();
    await waitUntil(isEasy, "the easy view");
    await waitUntil(() => rows().some((row) => row.textContent?.includes("Napped in the chair")), "the row");
    expect(document.querySelector("[data-easy-list] [data-author]")).toBeNull();
    expect(document.querySelector("[data-easy-list] [data-tag-chip]")).toBeNull();
  });

  test("keeps a filter from the URL, with its chip, and clearing the chip shows everything; ⋯ → Edit opens the full edit sheet over the easy view", async () => {
    const device = await open({ easyMode: true, url: `${TIMELINE_URL}?kind=note` });
    await waitUntil(() => isEasy() && rows().length === 1, "the filtered rows");
    expect(device.location()).toBe(`${TIMELINE_URL}?kind=note`);
    await userEvent.click(await found(() => document.querySelector("[data-active-filters] button")));
    await expect.poll(device.location).toBe(TIMELINE_URL);
    await waitUntil(() => rows().length === 2, "every row");

    const knee = rows().find((li) => li.textContent?.includes("Sore knee"))!;
    await userEvent.click(await found(() => knee.querySelector('button[aria-label^="Actions"]')));
    await userEvent.click(page.getByRole("menuitem", { name: "Edit" }));
    const name = () => document.querySelector<HTMLInputElement>('[role=dialog] input[name="symptomName"]');
    await waitUntil(() => !!name(), "the edit sheet");
    await expect.poll(() => name()?.value).toBe("Sore knee");
    expect(device.location()).toMatch(/\/edit$/);
    expect(isEasy()).toBe(true);
  });
});

describe("who gets it", () => {
  test("the toggle switches this device between easy and full, from the timeline and the user menu; an old Follow the group setting reads as full", async () => {
    // Which of toggle and own setting wins is easyMode.test.ts's.
    setOwnSetting("group");
    await open();
    await expect.element(page.getByRole("button", { name: "Add to Today" })).toBeVisible();
    expect(isEasy()).toBe(false);

    await pressEasyMode();
    await waitUntil(isEasy, "the easy view");
    expect(localStorage.getItem(TOGGLE_KEY)).toBe("easy");

    await userEvent.click(userButton());
    await userEvent.click(page.getByRole("menuitem", { name: "Full app" }));
    await waitUntil(() => !isEasy(), "the full timeline");
    expect(localStorage.getItem(TOGGLE_KEY)).toBe("full");
    // The full header is back.
    await expect.element(page.getByRole("button", { name: /switch care group$/ })).toBeVisible();

    await pressEasyMode();
    await waitUntil(isEasy, "the easy view again");
    await userEvent.click(page.getByRole("button", { name: "Full app" }));
    await waitUntil(() => !isEasy(), "the full timeline again");
  });

  test("an easy role arriving from another device switches the timeline without a reload, and back", async () => {
    const device = await open();
    await expect.element(page.getByRole("button", { name: "View options" })).toBeVisible();
    await device.sync(membership("easy_helper"));
    await waitUntil(isEasy, "the easy view");
    await waitUntil(() => !header().querySelector('[data-region="sections"] nav'), "the reduced header");

    await device.sync(membership("caretaker"));
    await waitUntil(() => !isEasy(), "the full timeline");
  });

  test("your own setting changed on another device switches the timeline and the header without a navigation, and back", async () => {
    setOwnSetting("full");
    await open();
    await expect.element(page.getByRole("button", { name: /switch care group$/ })).toBeVisible();
    expect(isEasy()).toBe(false);
    const sections = () => header().querySelector('[data-region="sections"] nav');
    expect(sections()).not.toBeNull();

    // A background refresh bringing the other device's change into the cache.
    cacheSettings(TEST_USER.id, { easyMode: "easy" });
    await waitUntil(isEasy, "the easy view");
    await waitUntil(() => !sections(), "the reduced header");
    expect(page.getByRole("button", { name: /switch care group$/ }).elements()).toHaveLength(0);

    cacheSettings(TEST_USER.id, { easyMode: "full" });
    await waitUntil(() => !isEasy(), "the full timeline");
    await waitUntil(() => !!sections(), "the full header");
  });

  test("the header alone follows that change too: no navigation and nothing else re-rendering it", async () => {
    setOwnSetting("full");
    // A still page at the timeline's URL, so only the header's own subscription can switch it.
    await renderWithDevice({
      element: <p>Still page</p>,
      url: TIMELINE_URL,
      role: null,
      frame: true,
      fixtures: [membership("caretaker")],
    });
    const sections = () => header().querySelector('[data-region="sections"] nav');
    await expect.element(page.getByRole("button", { name: /switch care group$/ })).toBeVisible();
    expect(sections()).not.toBeNull();

    cacheSettings(TEST_USER.id, { easyMode: "easy" });
    await waitUntil(() => !sections(), "the reduced header");
    expect(page.getByRole("button", { name: /switch care group$/ }).elements()).toHaveLength(0);

    cacheSettings(TEST_USER.id, { easyMode: "full" });
    await waitUntil(() => !!sections(), "the full header");
  });

  for (const role of ["easy_helper", "easy_viewer"] as const)
    test(`an ${role === "easy_helper" ? "Easy helper" : "Easy viewer"} gets it whatever they chose: no toggle, and no Full app`, async () => {
      setOwnSetting("full");
      localStorage.setItem(TOGGLE_KEY, "full");
      await open({ role });
      await waitUntil(isEasy, "the easy view");
      expect(page.getByRole("button", { name: "Full app" }).elements()).toHaveLength(0);
      await userEvent.click(userButton());
      await expect.poll(menuItems).toEqual(["Settings", "Help", "Report a problem", "Sign out"]);
      await userEvent.keyboard("{Escape}");
    });
});

describe("the account setting", () => {
  test("Always or Never, with no Follow the group: saved through the settings, and it clears this device's toggles", async () => {
    const calls = apiCalls();
    localStorage.setItem(TOGGLE_KEY, "full");
    await open({
      url: "/app/settings/timeline",
      api: calls.record({
        "me.get": () => ({ units: {}, timelineView: "rows", easyMode: "full" }),
        "me.updatePreferences": () => null,
      }),
    });
    const group = page.getByRole("radiogroup", { name: "Easy mode" });
    await expect.element(group).toBeVisible();
    await expect.element(page.getByRole("radio", { name: "Never" })).toBeChecked();
    expect(group.getByRole("radio").elements()).toHaveLength(2);
    await userEvent.click(page.getByRole("radio", { name: "Always" }));
    await expect.poll(() => calls.of("me.updatePreferences")).toEqual([{ easyMode: "easy" }]);
    expect(localStorage.getItem(TOGGLE_KEY)).toBeNull();
  });
});
