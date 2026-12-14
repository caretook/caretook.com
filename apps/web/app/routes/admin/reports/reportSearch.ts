import type { ProblemReportStatus } from "@caretook/data/domain";

import { PROBLEM_REPORT_STATUSES } from "@caretook/data/domain";

// /admin/reports's list lives in the URL (?status=&page=), so a view can be
// reloaded and shared. New is the default and stays out of the address; a
// status or page that isn't one is the default. Pure, tested.

/** How each status reads. */
export const REPORT_STATUS_LABEL: Record<ProblemReportStatus, string> = {
  new: "New",
  looking: "Looking",
  done: "Done",
};

/** The status and page in `search`. */
export const parseReportsSearch = (
  search: string | URLSearchParams,
): { status: ProblemReportStatus; page: number } => {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  const status = PROBLEM_REPORT_STATUSES.find((s) => s === params.get("status")) ?? "new";
  const page = Number(params.get("page"));
  return { status, page: Number.isInteger(page) && page > 1 && page <= 100_000 ? page : 1 };
};

/** The query string for `status` and `page` ("" for New's first page). */
export const reportsSearch = (status: ProblemReportStatus, page = 1) => {
  const params = new URLSearchParams();
  if (status !== "new") params.set("status", status);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `?${text}` : "";
};
