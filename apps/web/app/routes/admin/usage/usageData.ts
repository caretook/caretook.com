import type { UsageReportDays } from "@caretook/data/domain";
import type { ApiOutputs } from "~/lib/core/rpc";

import { USAGE_REPORT_DAYS } from "@caretook/data/domain";

// What /admin/usage's loader does, given the API (the route passes
// `api.admin.usage` as the signed-in staff member; the component tests pass a
// stub). No server imports, so the tests can run it.

export type UsageSummary = ApiOutputs["admin"]["usage"]["summary"];
export type WebsiteCounts = ApiOutputs["admin"]["usage"]["website"];

/** The slice of `admin.usage` the page uses. */
export type UsageApi = {
  summary: (input: { days: UsageReportDays }) => Promise<UsageSummary>;
  website: (input: { days: UsageReportDays }) => Promise<WebsiteCounts>;
};

/** The period `?days=` asks for; 30 when it names none of the report's periods. */
export const parseUsageDays = (search: string): UsageReportDays => {
  const asked = Number(new URLSearchParams(search).get("days"));
  return USAGE_REPORT_DAYS.find((days) => days === asked) ?? 30;
};

export const loadUsage = async (url: URL, api: UsageApi) => {
  const days = parseUsageDays(url.search);
  const [summary, website] = await Promise.all([api.summary({ days }), api.website({ days })]);
  return { days, summary, website };
};

export type UsageData = Awaited<ReturnType<typeof loadUsage>>;
