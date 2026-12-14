import type { ShouldRevalidateFunctionArgs } from "react-router";
import type { Route } from "./+types/route";
import type { ReportActionResult } from "./reportData";

import { requireStaff } from "~/.server/admin";
import { loadReport, reportAction } from "./reportData";
import { ReportPage } from "./ReportPage";

// /admin/reports/:reportId: one problem report, where the team's email
// points. Opening it is recorded in the audit log, and so is opening its
// picture, which loads only when asked for. Support and admins
// (`problemReports.handle`).

export const meta = () => [{ title: "Report · Caretook admin" }, { name: "robots", content: "noindex" }];

export async function loader({ request, params }: Route.LoaderArgs) {
  const { api } = await requireStaff(request, "problemReports.handle");
  return loadReport(params.reportId, api.admin.problemReports);
}

export async function action({ request, params }: Route.ActionArgs): Promise<ReportActionResult> {
  const { api } = await requireStaff(request, "problemReports.handle");
  return reportAction(await request.formData(), params.reportId, api.admin.problemReports);
}

/** Only a navigation opens (and so records) the report again, never a post from the page. */
export const shouldRevalidate = ({ formMethod, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) =>
  formMethod && formMethod.toUpperCase() !== "GET" ? false : defaultShouldRevalidate;

export default function Report({ loaderData }: Route.ComponentProps) {
  return <ReportPage report={loaderData} />;
}
