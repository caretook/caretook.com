import type { AppInviteView, InviteApp } from "./appInviteView";

import { auth, joining } from "@caretook/data/i18n";
import { INVITE_TTL_DAYS } from "@caretook/data/schema";
import { Form, useNavigation } from "react-router";
import { Button } from "~/components/ui/plain";
import { accountUrls } from "~/lib/auth/accountUrls";
import { authMessages } from "~/lib/auth/authMessages";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";
import { AuthCard, ErrorMessage, StatusMessage } from "../../account/AuthCard";
import { AppInviteSignUp } from "./AppInviteSignUp";

type Action = { intent: string; error?: string; exists?: boolean; made?: boolean; going?: boolean };

/** The invite page's views, in the app's name and logo but when the invite can't be used. */
export function AppInvitePage({
  slug,
  token,
  view,
  user,
  action,
}: {
  slug: string;
  token: string;
  view: AppInviteView;
  user: { id: string; email: string } | null;
  action?: Action;
}) {
  const t = useText(auth);
  const tj = useText(joining);
  const here = accountUrls.appInvite(slug, token);
  const signIn = accountUrls.signIn("password", here);

  if (view.view === "unreached") {
    return (
      <AuthCard title={t("appInvite.title")}>
        <ErrorMessage>{authMessages.offline}</ErrorMessage>
        <Button to={here} variant="primary" block>
          {tj("form.tryAgain")}
        </Button>
      </AuthCard>
    );
  }

  if (view.view === "closed") {
    return (
      <AuthCard title={t(`appInvite.closed.${view.state}.title`)}>
        <p data-invite-state={view.state} className="text-sm">
          {t(`appInvite.closed.${view.state}.message`, { days: INVITE_TTL_DAYS })}
        </p>
      </AuthCard>
    );
  }

  if (view.view === "wrongAccount") {
    return (
      <AuthCard title={t("appInvite.wrongAccountHeading")} app={view.app}>
        <p className="text-sm">
          <RichText
            of={auth}
            k="appInvite.wrongAccount"
            parts={{ strong: <strong /> }}
            values={{ email: view.signedInAs }}
          />
        </p>
        <SignOutButton here={here} userId={user?.id} />
      </AuthCard>
    );
  }

  if (view.view === "made") {
    const { app } = view.made;
    return (
      <AuthCard title={t("appInvite.accountReadyHeading")} app={app}>
        {action?.made && action.error && <ErrorMessage>{action.error}</ErrorMessage>}
        {user ? (
          <Button href={app.homeUrl} variant="primary" block>
            {t("appInvite.goToApp", { app: app.name })}
          </Button>
        ) : (
          <>
            <p data-account-made="" className="text-sm">
              {t("appInvite.accountReady", { app: app.name })}
            </p>
            <Button to={signIn} variant="primary" block>
              {tj("form.signIn")}
            </Button>
          </>
        )}
      </AuthCard>
    );
  }

  const { invite } = view;
  const { app } = invite;
  const going = action?.going && <StatusMessage>{t("appInvite.going", { app: app.name })}</StatusMessage>;
  if (view.view === "continue") {
    return (
      <AuthCard title={t("appContinue.heading", { app: app.name })} app={app}>
        <Invited app={app} sender={invite.senderName} />
        <p className="text-muted text-sm">
          {t("appInvite.signedInAs", { email: user?.email ?? invite.email })}
        </p>
        {going || <ContinueForm userId={user?.id} error={action?.error} />}
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t("appInvite.heading", { app: app.name })} app={app}>
      <Invited app={app} sender={invite.senderName} />
      {going ||
        (action?.exists ? (
          <>
            <p data-account-exists="" className="text-sm">
              {t("appInvite.accountExists", { app: app.name })}
            </p>
            <Button to={signIn} variant="primary" block>
              {tj("form.signIn")}
            </Button>
          </>
        ) : (
          <AppInviteSignUp invite={invite} signIn={signIn} error={action?.error} />
        ))}
    </AuthCard>
  );
}

/** "Avery invited you to Harbor Notes." */
function Invited({ app, sender }: { app: InviteApp; sender: string | null }) {
  const t = useText(auth);
  const name = sender?.trim();
  return (
    <p className="text-sm">
      {name
        ? t("appInvite.invitedBy", { sender: name, app: app.name })
        : t("appInvite.invited", { app: app.name })}
    </p>
  );
}

/** Continue: accepts the invite as the person the page was shown to (`userId`), then goes to the app. */
function ContinueForm({ userId = "", error }: { userId?: string; error?: string }) {
  const submitOnce = useSubmitOnce();
  const t = useText(auth);
  const busy = useNavigation().state !== "idle";
  return (
    <Form method="post" onSubmit={submitOnce} className="space-y-3" data-invite-form="continue">
      <input type="hidden" name="intent" value="continue" />
      <input type="hidden" name="userId" value={userId} />
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button type="submit" variant="primary" block busy={busy} busyLabel={t("appContinue.continuing")}>
        {t("appContinue.continue")}
      </Button>
    </Form>
  );
}

/** Sign out, and back to this page; it names whom it was shown to, so it never ends a later session. */
function SignOutButton({ here, userId = "" }: { here: string; userId?: string }) {
  const submitOnce = useSubmitOnce();
  const tj = useText(joining);
  const busy = useNavigation().state !== "idle";
  return (
    <Form method="post" action="/sign-out" onSubmit={submitOnce}>
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="redirectTo" value={here} />
      <Button type="submit" variant="primary" block busy={busy} busyLabel={tj("invite.signingOut")}>
        {tj("invite.signOut")}
      </Button>
    </Form>
  );
}
