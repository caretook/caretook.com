import type { Route } from "./+types/route";

import { requireStaff } from "~/.server/admin";
import { loadUsage } from "./usageData";
import { UsagePage } from "./UsagePage";

// /admin/usage: how Caretook is used over the last 7, 30 or 90 days (in the
// URL). Every staff member reads it (`usage.read`): counts only, never one
// person's activity.

export const meta = () => [{ title: "Usage · Caretook admin" }, { name: "robots", content: "noindex" }];

export async function loader({ request }: Route.LoaderArgs) {
  const { api, capabilities } = await requireStaff(request, "usage.read");
  return loadUsage(new URL(request.url), api.admin.usage, capabilities);
}

export default function Usage({ loaderData }: Route.ComponentProps) {
  return <UsagePage data={loaderData} />;
}
