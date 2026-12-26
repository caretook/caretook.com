import type { DatabaseCounts, UsageSummary, WebsiteCounts } from "./usageData";

import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { capabilitiesOf } from "../../../../test/adminFixtures";
import { openAdmin } from "../adminWorld";
import * as usage from "./route";
import { loadUsage } from "./usageData";

// /admin/usage: the route's component over its loader's own logic
// (usageData) and a stubbed `admin.usage` API, since the server loader needs a
// staff session. Made-up counts only.

const SUMMARY: UsageSummary = {
  activePeople: 12,
  activeGroups: 4,
  byDay: [{ day: "2027-06-08", people: 7, groups: 3 }],
  events: [{ name: "page.opened", count: 41, people: 9 }],
  pages: [{ screen: "groups/timeline", count: 33, people: 8 }],
  jot: {
    saved: 21,
    plain: 6,
    kindChanged: 5,
    noteFallback: 2,
    editOpened: 11,
    commands: 13,
    abandoned: 14,
    seconds: { under5: 15, under15: 16, under60: 17, over60: 18 },
  },
};

const EMPTY: UsageSummary = {
  activePeople: 0,
  activeGroups: 0,
  byDay: [{ day: "2027-06-08", people: 0, groups: 0 }],
  events: [],
  pages: [],
  jot: {
    saved: 0,
    plain: 0,
    kindChanged: 0,
    noteFallback: 0,
    editOpened: 0,
    commands: 0,
    abandoned: 0,
    seconds: { under5: 0, under15: 0, under60: 0, over60: 0 },
  },
};

const WEBSITE: WebsiteCounts = {
  views: 51,
  arrivals: 37,
  byDay: [{ day: "2027-06-07", views: 51, arrivals: 37 }],
  pages: [
    { page: "about", language: "es", views: 29 },
    { page: "retired-page", language: "en", views: 22 },
  ],
  sources: [
    { source: "unknown", arrivals: 19 },
    { source: "other", arrivals: 12 },
    { source: "news.example.org", arrivals: 6 },
  ],
};

const NO_VIEWS: WebsiteCounts = {
  views: 0,
  arrivals: 0,
  byDay: [{ day: "2027-06-08", views: 0, arrivals: 0 }],
  pages: [],
  sources: [],
};

const NO_ITEMS = {
  note: 0,
  event: 0,
  dose: 0,
  vital: 0,
  symptom: 0,
  nutrition: 0,
  labResults: 0,
  paperwork: 0,
  todo: 0,
  medication: 0,
  provider: 0,
  document: 0,
};

const GROUP_ID = "6b1d3a52-1f0e-4c1a-9d0e-0a5f0c1e2b01";
const DANA_ID = "6b1d3a52-1f0e-4c1a-9d0e-0a5f0c1e2b02";
const SAM_ID = "6b1d3a52-1f0e-4c1a-9d0e-0a5f0c1e2b03";

const DATABASE: DatabaseCounts = {
  accountsMade: 5,
  accountsSignedIn: 3,
  groupsMade: 2,
  groups: [
    {
      id: GROUP_ID,
      name: "Rivera Family",
      total: 9,
      items: { ...NO_ITEMS, note: 4, dose: 3, todo: 2 },
    },
  ],
  accounts: [
    {
      id: DANA_ID,
      name: "Dana Rivera",
      email: "dana@example.com",
      createdAt: "2027-06-01T10:00:00.000Z",
      lastSignInAt: "2027-06-07T15:30:00.000Z",
    },
    {
      id: SAM_ID,
      name: null,
      email: "sam@example.com",
      createdAt: "2027-06-02T10:00:00.000Z",
      lastSignInAt: null,
    },
  ],
};

const NO_COUNTS: DatabaseCounts = {
  accountsMade: 0,
  accountsSignedIn: 0,
  groupsMade: 0,
  groups: [],
  accounts: [],
};

const openUsage = async (
  summary: UsageSummary,
  website: WebsiteCounts,
  database: DatabaseCounts = NO_COUNTS,
  staff: "support" | "admin" = "support",
) => {
  const asked: number[] = [];
  const askedWebsite: number[] = [];
  const askedDatabase: number[] = [];
  const device = await openAdmin({
    staff,
    url: "/admin/usage",
    routes: {
      path: "/admin/usage",
      module: usage,
      loaderData: ({ url }: { url: URL }) =>
        loadUsage(
          url,
          {
            summary: ({ days }) => {
              asked.push(days);
              return Promise.resolve(summary);
            },
            website: ({ days }) => {
              askedWebsite.push(days);
              return Promise.resolve(website);
            },
            database: ({ days }) => {
              askedDatabase.push(days);
              return Promise.resolve(database);
            },
          },
          capabilitiesOf(staff),
        ),
    },
  });
  return { device, asked, askedWebsite, askedDatabase };
};

const row = (table: string, key: string) =>
  page.getByRole("table", { name: table }).element().querySelector(`[data-row="${key}"]`)?.textContent;

const stacked = (list: string, key: string) =>
  page.getByRole("list", { name: list }).element().querySelector(`[data-row="${key}"]`)?.textContent;

describe("/admin/usage", () => {
  it("shows the summary's counts and asks again for the chosen period", async () => {
    const { device, asked, askedWebsite } = await openUsage(SUMMARY, WEBSITE);

    expect(document.querySelector('[data-active="people"] dd')?.textContent).toBe("12");
    expect(document.querySelector('[data-active="groups"] dd')?.textContent).toBe("4");
    expect(row("By day", "2027-06-08")).toBe("Jun 8, 202773");
    expect(row("Events", "page.opened")).toBe("page.opened419");
    expect(row("Pages", "groups/timeline")).toBe("groups/timeline338");
    const jot = Object.fromEntries(
      [...document.querySelectorAll("[data-jot]")].map((li) => [
        li.getAttribute("data-jot") ?? "",
        li.lastElementChild?.textContent,
      ]),
    );
    expect(jot).toEqual({
      saved: "21",
      plain: "6",
      kindChanged: "5",
      noteFallback: "2",
      editOpened: "11",
      commands: "13",
      abandoned: "14",
      under5: "15",
      under15: "16",
      under60: "17",
      over60: "18",
    });
    await expect
      .element(page.getByRole("navigation").getByRole("link", { name: "Usage" }))
      .toBeInTheDocument();
    expect(document.querySelector('[data-website="views"] dd')?.textContent).toBe("51");
    expect(document.querySelector('[data-website="arrivals"] dd')?.textContent).toBe("37");
    expect(row("Website by day", "2027-06-07")).toBe("Jun 7, 20275137");
    expect(row("Website pages", "about:es")).toBe("About, Spanish29");
    expect(row("Website pages", "retired-page:en")).toBe("retired-page, English22");
    expect(row("Where visits came from", "unknown")).toBe("Unknown19");
    expect(row("Where visits came from", "other")).toBe("Other sites12");
    expect(row("Where visits came from", "news.example.org")).toBe("news.example.org6");
    expect(
      page.getByRole("table", { name: "Where visits came from" }).element().querySelector("a"),
    ).toBeNull();
    expect(asked).toEqual([30]);
    expect(askedWebsite).toEqual([30]);

    const week = page.getByRole("link", { name: "7 days" });
    await week.click();
    await expect.element(week).toHaveAttribute("aria-current", "true");
    expect(asked.at(-1)).toBe(7);
    expect(askedWebsite.at(-1)).toBe(7);
    expect(device.location()).toBe("/admin/usage?days=7");
  });

  it("shows the database's counts, each group's items and each account's sign-in", async () => {
    const { askedDatabase } = await openUsage(EMPTY, NO_VIEWS, DATABASE);

    expect(document.querySelector('[data-database="accountsMade"] dd')?.textContent).toBe("5");
    expect(document.querySelector('[data-database="accountsSignedIn"] dd')?.textContent).toBe("3");
    expect(document.querySelector('[data-database="groupsMade"] dd')?.textContent).toBe("2");
    // On a phone the two wide tables are lists: each row's name whole, then
    // each column named. Group, total, then notes, symptoms, events, vitals,
    // doses, food, labs, paperwork, todos, medications, contacts, files.
    expect(stacked("Items added by group", GROUP_ID)).toBe(
      "Rivera FamilyTotal9Notes4Symptoms0Events0Vitals0Doses3Food and drink0Lab results0Paperwork0Todos2Medications0Contacts0Files0",
    );
    expect(stacked("Accounts", DANA_ID)).toBe(
      "Dana Riveradana@example.comMadeJun 1, 2027Last sign-inJun 7, 2027, 3:30 PM UTC",
    );
    expect(stacked("Accounts", SAM_ID)).toBe("sam@example.comMadeJun 2, 2027Last sign-inNever");
    expect(page.getByRole("table", { name: "Items added by group" }).query()).toBeNull();
    // B-3126: nothing in either card scrolls sideways (the 12-column table did).
    for (const id of ["usage-database-groups", "usage-accounts"]) {
      const card = document.getElementById(id)?.closest("section");
      const wide = [...(card?.querySelectorAll<HTMLElement>("*") ?? [])].filter(
        (el) => el.checkVisibility() && el.scrollWidth > el.clientWidth + 1,
      );
      expect(wide).toEqual([]);
    }
    await expect
      .element(page.getByRole("link", { name: "Rivera Family" }))
      .toHaveAttribute("href", `/admin/groups/${GROUP_ID}`);
    await expect
      .element(page.getByRole("link", { name: "sam@example.com" }))
      .toHaveAttribute("href", `/admin/users/${SAM_ID}`);

    // A wide screen keeps the tables.
    await page.viewport(1280, 900);
    await expect.element(page.getByRole("table", { name: "Items added by group" })).toBeVisible();
    expect(row("Items added by group", GROUP_ID)).toBe("Rivera Family9400030002000");
    expect(row("Accounts", DANA_ID)).toBe("Dana Riveradana@example.comJun 1, 2027Jun 7, 2027, 3:30 PM UTC");
    expect(row("Accounts", SAM_ID)).toBe("sam@example.comJun 2, 2027Never");
    expect(page.getByRole("list", { name: "Accounts" }).query()).toBeNull();
    await page.viewport(420, 900);
    expect(askedDatabase).toEqual([30]);
  });

  it("shows the website's counts when the app has no usage", async () => {
    await openUsage(EMPTY, WEBSITE);

    await expect.element(page.getByText("No app usage in the last 30 days.")).toBeVisible();
    expect(row("Website pages", "about:es")).toBe("About, Spanish29");
    expect(page.getByRole("table", { name: "Events" }).query()).toBeNull();
  });

  it("says a period has no usage and no visits instead of showing tables", async () => {
    await openUsage(EMPTY, NO_VIEWS);

    await expect.element(page.getByText("No app usage in the last 30 days.")).toBeVisible();
    await expect.element(page.getByText("No website visits in the last 30 days.")).toBeVisible();
    await expect.element(page.getByText("No items added in the last 30 days.")).toBeVisible();
    expect(page.getByRole("table", { name: "Events" }).query()).toBeNull();
    expect(page.getByRole("table", { name: "Website pages" }).query()).toBeNull();
  });
});
