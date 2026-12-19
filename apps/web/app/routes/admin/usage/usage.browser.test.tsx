import type { UsageSummary, WebsiteCounts } from "./usageData";

import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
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

const openUsage = async (summary: UsageSummary, website: WebsiteCounts) => {
  const asked: number[] = [];
  const askedWebsite: number[] = [];
  const device = await openAdmin({
    staff: "support",
    url: "/admin/usage",
    routes: {
      path: "/admin/usage",
      module: usage,
      loaderData: ({ url }: { url: URL }) =>
        loadUsage(url, {
          summary: ({ days }) => {
            asked.push(days);
            return Promise.resolve(summary);
          },
          website: ({ days }) => {
            askedWebsite.push(days);
            return Promise.resolve(website);
          },
        }),
    },
  });
  return { device, asked, askedWebsite };
};

const row = (table: string, key: string) =>
  page.getByRole("table", { name: table }).element().querySelector(`[data-row="${key}"]`)?.textContent;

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
    expect(document.querySelector("table")).toBeNull();
  });
});
