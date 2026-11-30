import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";

import { groupPages } from "@caretook/data/i18n";
import { newCareGroupZSchema } from "@caretook/data/schema";
import { redirect, useFetcher, useLocation, useNavigate } from "react-router";
import { NewGroupFields, newGroupFromForm } from "~/components/groups";
import { Button, Message, Page, Sheet } from "~/components/ui";
import { toActionResult } from "~/lib/core/api";
import { appUrls } from "~/lib/app-shell/appUrls";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { rpc } from "~/lib/core/rpc";
import { sessionContext } from "~/lib/auth/session";
import { waitForMembership } from "~/lib/care-groups/members.sync";
import { openedNewGroupFromApp } from "~/lib/care-groups/newGroupLink";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";

// Shared by web + native. `/app/groups/new`: start another care group. The
// sheet asks who you care for; the API creates the group, its recipient and
// you as its owner (online only). Once the new membership has synced to
// this device, its empty timeline opens.

export function meta() {
  return [{ title: pageTitle(textOf(groupPages)("new.title")) }];
}

export async function clientAction({ request, context }: Route.ClientActionArgs): Promise<ActionResult> {
  const { db } = context.get(sessionContext);
  const parsed = newCareGroupZSchema.safeParse(newGroupFromForm(await request.formData()));
  if (!parsed.success) {
    return {
      ok: false,
      error: "",
      issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    };
  }
  let groupId: string;
  try {
    ({ groupId } = await rpc.careGroup.create(parsed.data));
  } catch (e) {
    if (e instanceof TypeError) return { ok: false, error: textOf(groupPages)("new.offline"), issues: [] };
    return toActionResult(e);
  }
  // Open it once it's on this device; on a slow sync, the group list (it
  // shows up there when it arrives).
  const here = await waitForMembership(db, { groupId, userId: db.userId });
  throw redirect(here ? appUrls.timeline(groupId) : appUrls.home());
}

export default function NewGroupSheet() {
  const t = useText(groupPages);
  const navigate = useNavigate();
  const location = useLocation();
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const result = busy ? undefined : fetcher.data;
  const close = () => {
    if (openedNewGroupFromApp(location.state)) void navigate(-1);
    else void navigate(appUrls.home(), { replace: true });
  };
  return (
    <Page>
      <Sheet guardChanges isOpen onOpenChange={(open) => !open && close()} title={t("new.title")}>
        <fetcher.Form method="post" className="space-y-2" data-new-group-form="">
          <p className="text-muted text-sm">{t("new.intro")}</p>
          <NewGroupFields issues={result && !result.ok ? result.issues : []} />
          {result && !result.ok && result.error && <Message tone="error">{result.error}</Message>}
          <Button type="submit" variant="primary" block busy={busy} busyLabel={t("new.creating")}>
            {t("new.create")}
          </Button>
        </fetcher.Form>
      </Sheet>
    </Page>
  );
}
