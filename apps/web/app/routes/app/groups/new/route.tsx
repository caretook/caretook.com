import type { Route } from "./+types/route";
import type { ActionResult } from "~/lib/core/api";
import type { Answered } from "~/lib/auth/refusedFor";

import { groupPages } from "@caretook/data/i18n";
import { newCareGroupZSchema } from "@caretook/data/schema";
import { redirect, useFetcher, useLocation, useNavigate } from "react-router";
import { NewGroupFields, newGroupFromForm } from "~/components/groups";
import { Button, Message, Page, Sheet } from "~/components/ui";
import { toActionResult } from "~/lib/core/api";
import { formString } from "~/lib/core/form";
import { appUrls } from "~/lib/app-shell/appUrls";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { feltSave } from "~/lib/core/savedTap";
import { rpc } from "~/lib/core/rpc";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { sessionContext } from "~/lib/auth/session";
import { waitForMembership } from "~/lib/care-groups/members.sync";
import { openedNewGroupFromApp } from "~/lib/care-groups/newGroupLink";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { FOR_USER_FIELD, refusedFor } from "~/lib/auth/refusedFor";

// Shared by web + native. `/app/groups/new`: start another care group. The
// sheet asks who you care for; the API creates the group, its recipient and
// you as its owner (online only). Once the new membership has synced to
// this device, its empty timeline opens.

export function meta() {
  return [{ title: pageTitle(textOf(groupPages)("new.title")) }];
}

/** Whom the sheet is shown to: the group it starts is theirs, never someone's who has signed in since. */
export const clientLoader = ({ context }: Route.ClientLoaderArgs) => ({
  userId: context.get(sessionContext).user.id,
});

export async function clientAction({ request, context }: Route.ClientActionArgs): Promise<Answered> {
  const { db } = context.get(sessionContext);
  const form = await request.formData();
  const forUser = formString(form, FOR_USER_FIELD);
  const parsed = newCareGroupZSchema.safeParse(newGroupFromForm(form));
  if (!parsed.success) {
    return {
      ok: false,
      error: "",
      issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    };
  }
  let groupId: string;
  try {
    ({ groupId } = await rpc.careGroup.create(parsed.data, { context: { forUser } }));
  } catch (e) {
    if (e instanceof TypeError) return { ok: false, error: textOf(groupPages)("new.offline"), issues: [] };
    return refusedFor(e, forUser, toActionResult(e));
  }
  // The redirect gives the form no answer to feel.
  feltSave("form");
  // Open it once it's on this device; on a slow sync, the group list (it
  // shows up there when it arrives).
  const here = await waitForMembership(db, { groupId, userId: forUser });
  throw redirect(here ? appUrls.timeline(groupId) : appUrls.home());
}

// Another user is another sheet: nothing typed for the last one is left in it.
export default function NewGroup({ loaderData: { userId } }: Route.ComponentProps) {
  return <NewGroupSheet key={userId} userId={userId} />;
}

function NewGroupSheet({ userId }: { userId: string }) {
  const t = useText(groupPages);
  const navigate = useNavigate();
  const location = useLocation();
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const { submitOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const result = busy ? undefined : fetcher.data;
  const close = () => {
    if (openedNewGroupFromApp(location.state)) void navigate(-1);
    else void navigate(appUrls.home(), { replace: true });
  };
  return (
    <Page>
      <Sheet guardChanges isOpen onOpenChange={(open) => !open && close()} title={t("new.title")}>
        <fetcher.Form method="post" className="space-y-2" data-new-group-form="" onSubmit={submitOnce()}>
          <input type="hidden" name={FOR_USER_FIELD} value={userId} />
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
