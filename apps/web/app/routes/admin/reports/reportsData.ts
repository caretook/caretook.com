import type { AdminApi } from "~/.server/admin";

import { parseReportsSearch } from "./reportSearch";

// What /admin/reports's loader does, given the API (the route passes
// `api.admin` as the signed-in staff member). No server imports at run time.

export type ReportsApi = Pick<AdminApi["admin"]["problemReports"], "list">;

/** The page's data: the status and one page of reports at it, with how many pages there are. */
export const loadReports = async (url: URL, api: ReportsApi) => {
  const { status, page } = parseReportsSearch(url.search);
  const result = await api.list({ status, page });
  return { ...result, status, pages: Math.max(1, Math.ceil(result.count / result.pageSize)) };
};

export type ReportsData = Awaited<ReturnType<typeof loadReports>>;
