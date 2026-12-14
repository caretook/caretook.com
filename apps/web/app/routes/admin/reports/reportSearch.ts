import type { ProblemReportStatus } from "@caretook/data/domain";

import { problemReportListZSchema } from "@caretook/data/domain";

// /admin/reports's list lives in the URL (?status=&page=), so a view can be
// reloaded and shared. New is the default and stays out of the address; a
// status or page that isn't one is the default. Pure, tested.

/** How each status reads. */
export const REPORT_STATUS_LABEL: Record<ProblemReportStatus, string> = {
  new: "New",
  looking: "Looking",
  done: "Done",
};

/** The status the list opens at. */
const DEFAULT_STATUS: ProblemReportStatus = "new";

const { status: statusZSchema, page: pageZSchema } = problemReportListZSchema.shape;

/** The status and page in `search`. */
export const parseReportsSearch = (
  search: string | URLSearchParams,
): { status: ProblemReportStatus; page: number } => {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  return {
    status: statusZSchema.catch(DEFAULT_STATUS).parse(params.get("status")),
    page: pageZSchema.catch(1).parse(Number(params.get("page"))),
  };
};

/** The query string for `status` and `page` ("" for New's first page). */
export const reportsSearch = (status: ProblemReportStatus, page = 1) => {
  const params = new URLSearchParams();
  if (status !== DEFAULT_STATUS) params.set("status", status);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `?${text}` : "";
};
