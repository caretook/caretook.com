import type { Route } from "./+types/route";
import type { PushAnswer } from "./notificationsData";

import { requireStaff } from "~/.server/admin";
import { pushAction } from "./notificationsData";
import { NotificationsPage } from "./NotificationsPage";

// /admin/notifications: notifications on the staff member's own device
// (`problemReports.handle`: support and admins). Turning one on or off isn't
// audited: it is their own device and touches no one's data.

export const meta = () => [
  { title: "Notifications · Caretook admin" },
  { name: "robots", content: "noindex" },
];

export async function loader({ request }: Route.LoaderArgs) {
  const { api } = await requireStaff(request, "problemReports.handle");
  return api.admin.push.setup();
}

export async function action({ request }: Route.ActionArgs): Promise<PushAnswer> {
  const { api } = await requireStaff(request, "problemReports.handle");
  return pushAction(await request.formData(), api.admin.push);
}

// A post changes nothing the loader reads.
export { shouldRevalidate } from "~/lib/core/revalidate";

export default function Notifications({ loaderData }: Route.ComponentProps) {
  return <NotificationsPage publicKey={loaderData.publicKey} />;
}
