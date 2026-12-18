import type { UsageSummary } from "./usageData";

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

const openUsage = async (summary: UsageSummary) => {
  const asked: number[] = [];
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
        }),
    },
  });
  return { device, asked };
};

const row = (table: string, key: string) =>
  page.getByRole("table", { name: table }).element().querySelector(`[data-row="${key}"]`)?.textContent;

describe("/admin/usage", () => {
  it("shows the summary's counts and asks again for the chosen period", async () => {
    const { device, asked } = await openUsage(SUMMARY);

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
    expect(asked).toEqual([30]);

    const week = page.getByRole("link", { name: "7 days" });
    await week.click();
    await expect.element(week).toHaveAttribute("aria-current", "true");
    expect(asked.at(-1)).toBe(7);
    expect(device.location()).toBe("/admin/usage?days=7");
  });

  it("says a period has no usage instead of showing tables", async () => {
    await openUsage(EMPTY);

    await expect.element(page.getByText("No usage in the last 30 days.")).toBeVisible();
    expect(document.querySelector("table")).toBeNull();
  });
});
