import type { Route } from "./+types/route";
import type { AppGroupsItem, AppGroupsResult } from "~/.server/accounts";

import { auth } from "@caretook/data/i18n";
import { Link, useFetcher } from "react-router";
import { loadAccountGroups, submitAccountGroups } from "~/.server/accounts";
import { Button, EmptyState, LINK, Message, ToggleField } from "~/components/ui/plain";
import { appUrls } from "~/lib/app-shell/appUrls";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { RichText } from "~/lib/i18n/RichText";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { AuthCard } from "../../account/AuthCard";

// /accounts/<slug>/groups (web only): turn a registered app on or off for
// the care groups the person owns or administers, in the app's name and logo.
// One switch per group, saved as it moves; a line says what turning it on
// shows the app. Turning on can wait for two-factor sign-in (the refusal
// links to the account settings); turning off never does. Signed out, the
// app's sign-in page and back here; an unknown or turned-off app is a 404.
// Done goes to the app's home address.

export const meta = () => [
  { title: pageTitle(textOf(auth)("appGroups.title")) },
  { name: "robots", content: "noindex" },
];

export const loader = ({ request, params }: Route.LoaderArgs) =>
  loadAccountGroups(request, params.slug ?? "");

export const action = async ({ request, params }: Route.ActionArgs) =>
  submitAccountGroups(request, params.slug ?? "", await request.formData());

export default function AppGroups({ loaderData }: Route.ComponentProps) {
  const t = useText(auth);
  const { app, groups, userId } = loaderData;
  return (
    <AuthCard title={t("appGroups.heading", { app: app.name })} app={app}>
      {groups.length ? (
        <>
          <p className="text-sm">{t("appGroups.shows", { app: app.name })}</p>
          <ul className="space-y-3" data-app-groups="">
            {groups.map((group) => (
              <GroupSwitch key={group.id} group={group} userId={userId} />
            ))}
          </ul>
        </>
      ) : (
        <EmptyState>{t("appGroups.none")}</EmptyState>
      )}
      <Button href={app.homeUrl} variant="primary" block>
        {t("appGroups.done")}
      </Button>
    </AuthCard>
  );
}

/**
 * One group's switch: it moves at once and posts; a refusal puts it back
 * and says why under it. The form names `userId`, whom the page was loaded
 * for: under anyone else's session nothing changes.
 */
function GroupSwitch({ group, userId }: { group: AppGroupsItem; userId: string }) {
  const t = useText(auth);
  const fetcher = useFetcher<AppGroupsResult>();
  const pending = fetcher.formData?.get("intent");
  const on = pending ? pending === "on" : group.on;
  const refused = fetcher.state === "idle" && fetcher.data && !fetcher.data.ok ? fetcher.data.error : null;
  const turn = (next: boolean) =>
    void fetcher.submit(
      { groupId: group.id, intent: next ? "on" : "off", forUser: userId },
      { method: "post" },
    );
  return (
    <li data-app-group={group.id}>
      <ToggleField
        name="on"
        checked={on}
        onChange={(e) => turn(e.currentTarget.checked)}
        label={group.name}
        error={refused && refused !== "twoFactor" ? t(`appGroups.refused.${refused}`) : undefined}
      />
      {refused === "twoFactor" && (
        <Message tone="error" className="mt-1">
          <RichText
            of={auth}
            k="appGroups.refused.twoFactor"
            parts={{ settings: <Link to={appUrls.settings("account")} className={LINK} /> }}
          />
        </Message>
      )}
    </li>
  );
}
