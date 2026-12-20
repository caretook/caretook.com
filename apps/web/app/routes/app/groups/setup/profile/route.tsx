import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";

import { profilePages } from "@caretook/data/i18n";
import { ConditionsSection } from "~/components/profiles";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { textOf } from "~/lib/i18n/text";
import { conditionActionFromForm } from "~/lib/profiles/conditionActions";
import { loadConditions, setNoKnownConditions, useConditions } from "~/lib/profiles/conditions.sync";

// Shared by web + native. The setup flow's profile step: the Profile's
// Conditions section, working as it does there. "No known conditions" posts
// here and writes on the device (offline too); Add and Edit open the
// Profile's sheets, which close back to this page.

export async function clientLoader({ context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  return { conditionRows: await loadConditions(db, group.id) };
}

/** The section's "No known conditions", as the Profile's action writes it. */
export async function clientAction({ request, context }: Route.ClientActionArgs): Promise<ActionResult> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const condition = conditionActionFromForm(await request.formData());
  if (condition?.intent === "noKnownConditions") return setNoKnownConditions(db, group.id, condition.on);
  return { ok: false, error: textOf(profilePages)("errors.nothingToDo"), issues: [] };
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function SetupProfile({ loaderData }: Route.ComponentProps) {
  const { id: groupId, canWrite } = useGroup();
  const conditions = useConditions(groupId, loaderData.conditionRows);
  return (
    <div data-setup-profile="">
      <ConditionsSection groupId={groupId} state={conditions.state} canWrite={canWrite} />
    </div>
  );
}
