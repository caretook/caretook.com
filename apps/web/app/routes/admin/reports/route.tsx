import type { Route } from "./+types/route";

import { requireStaff } from "~/.server/admin";
import { loadReports } from "./reportsData";
import { ReportsPage } from "./ReportsPage";

// /admin/reports: the problem reports people send from inside the app, by
// status (New by default), newest first. A row says who sent it and when,
// never its words. Support and admins (`problemReports.handle`).

export const meta = () => [{ title: "Reports · Caretook admin" }, { name: "robots", content: "noindex" }];

export async function loader({ request }: Route.LoaderArgs) {
  const { api } = await requireStaff(request, "problemReports.handle");
  return loadReports(new URL(request.url), api.admin.problemReports);
}

export default function Reports({ loaderData }: Route.ComponentProps) {
  return <ReportsPage data={loaderData} />;
}
