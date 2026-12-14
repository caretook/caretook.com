import type { ProblemReportStatus } from "@caretook/data/domain";
import type { AdminApi } from "~/.server/admin";
import type { AdminActionResult } from "../adminForms";

import { PROBLEM_REPORT_STATUSES } from "@caretook/data/domain";
import { ORPCError } from "@orpc/client";
import { formString } from "../../../lib/core/form";
import { adminFailure } from "../adminForms";

// What /admin/reports/:reportId's loader and action do, given the API (the
// route passes `api.admin.problemReports` as the signed-in staff member; the
// component tests pass a stub). No server imports at run time.

export type ReportApi = Pick<AdminApi["admin"]["problemReports"], "open" | "picture" | "setStatus">;

/** The report, opened (which the audit log records). A report that isn't there, or an id that isn't one, is the plain 404. */
export const loadReport = async (id: string, api: ReportApi) => {
  try {
    return await api.open({ id });
  } catch (e) {
    if (e instanceof ORPCError && (e.code === "NOT_FOUND" || e.code === "BAD_REQUEST"))
      throw new Response("Not found", { status: 404 });
    throw e;
  }
};

export type ReportData = Awaited<ReturnType<typeof loadReport>>;

/** What a post answers: a refusal, the picture (a JPEG's base64), or the report's new status. */
export type ReportActionResult =
  | AdminActionResult
  | { ok: true; message: string; picture: string }
  | { ok: true; message: string; status: ProblemReportStatus };

/** Run the posted intent: `picture` opens the picture, `setStatus` moves the report. */
export const reportAction = async (
  form: FormData,
  id: string,
  api: ReportApi,
): Promise<ReportActionResult> => {
  try {
    const intent = formString(form, "intent").trim();
    if (intent === "picture") {
      const { picture } = await api.picture({ id });
      return { ok: true, message: "", picture };
    }
    const status = PROBLEM_REPORT_STATUSES.find((s) => s === formString(form, "status").trim());
    if (intent === "setStatus" && status) {
      await api.setStatus({ id, status });
      return { ok: true, message: "", status };
    }
    return { ok: false, error: "Something went wrong. Reload and try again.", issues: [] };
  } catch (e) {
    return adminFailure(e);
  }
};

/** The picture an answer holds, if it is one. */
export const pictureOf = (result: ReportActionResult | undefined) =>
  result?.ok && "picture" in result && typeof result.picture === "string" ? result.picture : undefined;

/** The status an answer holds, if it is one. */
export const statusOf = (result: ReportActionResult | undefined) =>
  result?.ok && "status" in result ? (result.status as ProblemReportStatus) : undefined;
