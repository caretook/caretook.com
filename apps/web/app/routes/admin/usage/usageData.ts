import type { UsageReportDays } from "@caretook/data/domain";
import type { ApiOutputs } from "~/lib/core/rpc";

import { USAGE_REPORT_DAYS } from "@caretook/data/domain";

// What /admin/usage's loader does, given the API (the route passes
// `api.admin.usage` as the signed-in staff member; the component tests pass a
// stub). No server imports, so the tests can run it.

export type UsageSummary = ApiOutputs["admin"]["usage"]["summary"];
export type WebsiteCounts = ApiOutputs["admin"]["usage"]["website"];
export type DatabaseCounts = ApiOutputs["admin"]["usage"]["database"];

/** The slice of `admin.usage` the page uses. */
export type UsageApi = {
  summary: (input: { days: UsageReportDays }) => Promise<UsageSummary>;
  website: (input: { days: UsageReportDays }) => Promise<WebsiteCounts>;
  database: (input: { days: UsageReportDays }) => Promise<DatabaseCounts>;
};

/** The period `?days=` asks for; 30 when it names none of the report's periods. */
export const parseUsageDays = (search: string): UsageReportDays => {
  const asked = Number(new URLSearchParams(search).get("days"));
  return USAGE_REPORT_DAYS.find((days) => days === asked) ?? 30;
};

/** `capabilities` are the viewer's: an account or group links to its page only for staff who may open it. */
export const loadUsage = async (url: URL, api: UsageApi, capabilities: readonly string[]) => {
  const days = parseUsageDays(url.search);
  const [summary, website, database] = await Promise.all([
    api.summary({ days }),
    api.website({ days }),
    api.database({ days }),
  ]);
  return {
    days,
    summary,
    website,
    database,
    links: { users: capabilities.includes("users.read"), groups: capabilities.includes("groups.read") },
  };
};

export type UsageData = Awaited<ReturnType<typeof loadUsage>>;
