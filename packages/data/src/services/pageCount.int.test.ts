import { beforeEach, describe, expect, it } from "vitest";
import { createUser, ok } from "../../test/fixtures";
import { getDb } from "../db";
import { pageViewCountSchema } from "../db/schema";
import { isError } from "../errors";
import { pageCountService } from ".";

// Daily totals of the public pages' views: one row per day, page, language
// and source, the day's cap on host names, and the report staff read. Every
// host is made up.

const DAY_MS = 24 * 60 * 60 * 1000;
// Late in the UTC day: a local-time day would put it on another date.
const NOW = Date.parse("2031-03-10T23:30:00.000Z");
const TODAY = "2031-03-10";

const { PAGE_COUNT_HOSTS_MAX, REPORT_SOURCES_MAX } = pageCountService;

const view = async (
  set: Partial<{ page: string; language: string; source: string }> = {},
  now: number = NOW,
) => ok(await pageCountService.record({ page: "about", language: "en", source: "none", ...set }, { now }));

const rows = () =>
  getDb()
    .select()
    .from(pageViewCountSchema)
    .orderBy(pageViewCountSchema.day, pageViewCountSchema.language, pageViewCountSchema.source);

/** Fills today with `n` different hosts, one view each. */
const fillHosts = (n: number) =>
  getDb()
    .insert(pageViewCountSchema)
    .values(
      Array.from({ length: n }, (_, i) => ({
        day: TODAY,
        page: "home",
        language: "en",
        source: `h${i}.example.com`,
        views: 1,
      })),
    );

beforeEach(async () => {
  await getDb().delete(pageViewCountSchema);
});

describe("pageCountService.record", () => {
  it("adds to one row per day, page, language and source", async () => {
    await view();
    await view();
    await view({ language: "es" });
    await view({ source: "example.org" });
    await view({}, NOW + DAY_MS);

    const row = { day: TODAY, page: "about", language: "en", source: "none", views: 1 };
    expect(await rows()).toEqual([
      { ...row, source: "example.org" },
      { ...row, views: 2 },
      { ...row, language: "es" },
      { ...row, day: "2031-03-11" },
    ]);
  });

  it("counts a host new to a full day as other, and one already seen under its name", async () => {
    // One short of full: the words aren't hosts, so the next host still fits.
    await fillHosts(PAGE_COUNT_HOSTS_MAX - 1);
    await view();
    await view({ source: "unknown" });
    await view({ source: "last.example.org" });
    await view({ source: "late.example.org" });
    await view({ source: "h0.example.com" });
    await view({ source: "unknown" });
    await view({ source: "late.example.org" }, NOW + DAY_MS);

    const about = (await rows()).filter((r) => r.page === "about");
    expect(Object.fromEntries(about.map((r) => [`${r.day} ${r.source}`, r.views]))).toEqual({
      [`${TODAY} none`]: 1,
      [`${TODAY} unknown`]: 2,
      [`${TODAY} last.example.org`]: 1,
      [`${TODAY} other`]: 1,
      [`${TODAY} h0.example.com`]: 1,
      "2031-03-11 late.example.org": 1,
    });
  });
});

describe("pageCountService.summary", () => {
  it("reports the period's views, arrivals, quiet days, pages and sources", async () => {
    const support = await createUser("page-count-reader", "support");
    await view({ source: "example.org" }, NOW - 7 * DAY_MS);
    await view({ source: "example.net" }, NOW - 6 * DAY_MS);
    await view();
    await view({ source: "unknown" });
    await view({ source: "unknown", page: "home", language: "es" });

    const report = ok(await pageCountService.summary(support.ctx, { days: 7, now: NOW }));
    const quiet = (day: string) => ({ day, views: 0, arrivals: 0 });
    expect(report).toEqual({
      views: 4,
      arrivals: 3,
      byDay: [
        { day: "2031-03-04", views: 1, arrivals: 1 },
        quiet("2031-03-05"),
        quiet("2031-03-06"),
        quiet("2031-03-07"),
        quiet("2031-03-08"),
        quiet("2031-03-09"),
        { day: TODAY, views: 3, arrivals: 2 },
      ],
      pages: [
        { page: "about", language: "en", views: 3 },
        { page: "home", language: "es", views: 1 },
      ],
      sources: [
        { source: "unknown", arrivals: 2 },
        { source: "example.net", arrivals: 1 },
      ],
    });
  });

  it("names only the sources that sent the most, and still counts the rest", async () => {
    const support = await createUser("page-count-top", "support");
    const hosts = REPORT_SOURCES_MAX + 10;
    const busiest = `h${hosts - 1}.example.com`;
    await fillHosts(hosts);
    await view({ page: "home", source: busiest });

    const report = ok(await pageCountService.summary(support.ctx, { days: 7, now: NOW }));
    expect(report.sources).toHaveLength(REPORT_SOURCES_MAX);
    expect(report.sources[0]).toEqual({ source: busiest, arrivals: 2 });
    expect(report.arrivals).toBe(hosts + 1);
  });

  it("refuses someone who isn't staff", async () => {
    const member = await createUser("page-count-member");
    const res = await pageCountService.summary(member.ctx, { days: 7, now: NOW });
    expect(isError(res) && res.code).toBe("staff:notAllowed");
  });
});
