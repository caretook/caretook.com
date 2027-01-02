import type { ClientActionFunctionArgs } from "react-router";
import type { PlainAuthMessage } from "~/lib/auth/authMessages";

import { auth, joining } from "@caretook/data/i18n";
import { Form, replace, useNavigation } from "react-router";
import { Button } from "~/components/ui/plain";
import { appUrls } from "~/lib/app-shell/appUrls";
import { accountUrls } from "~/lib/auth/accountUrls";
import { expireKeptCopy } from "~/lib/auth/keptCopy";
import { cookieSession, finishPendingSignOut, signInRefusal } from "~/lib/auth/pendingSignOut";
import { signInWithLink } from "~/lib/auth/signInWithLink";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { safeRedirect } from "~/lib/core/redirect";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { AuthCard, ErrorMessage } from "../../AuthCard";

// Native build only (so no generated +types): the sign-in email's link, opened
// in the app at the website's path (../route.tsx is the website's page). It
// too uses the link only on a tap (B-3109), but asks the endpoint itself: the
// app's session is a bearer token, which a form's navigation can't bring back.
// It never replaces someone signed in: the link may be another person's on a
// shared phone, and whose it is can't be known without using it.

export const meta = () => [{ title: textOf(joining)("link.title") }, { name: "robots", content: "noindex" }];

/** Who is signed in to the app, or null for nobody; `email` is null when it isn't known. */
type SignedIn = { email: string | null } | null;

const whoIsSignedIn = async (): Promise<SignedIn> => {
  // A sign-out made offline goes first: its session is nobody's to name.
  const finished = await finishPendingSignOut();
  if (finished === "pending" || finished === "signedOut") return null;
  const session = await cookieSession();
  if (session !== "unknown") return session.id === null ? null : { email: session.email };
  // No answer: whoever the app would open as offline. With no one, the tap asks again.
  const user = (await import("~/lib/auth/session")).offlineSessionUser();
  return user && { email: user.email };
};

export async function clientLoader(): Promise<{ signedIn: SignedIn }> {
  // A copy kept for its owner past its limit goes, even if nobody signs in (B-290).
  await expireKeptCopy().catch((e: unknown) => console.error("Couldn't expire the kept copy", e));
  return { signedIn: await whoIsSignedIn() };
}

type ActionData = { error: PlainAuthMessage } | null;

/** The tap. Every way on replaces the link's history entry, so Back never returns to it. */
export async function clientAction({ request }: ClientActionFunctionArgs): Promise<ActionData> {
  const params = new URL(request.url).searchParams;
  const next = safeRedirect(params.get("next"));
  // An owed sign-out would end the new session at the next check, or has left the last account's data here.
  const refused = await signInRefusal(true);
  if (refused) return { error: refused };
  // Only a confirmed "nobody" goes on: no answer leaves the link unused.
  const session = await cookieSession();
  if (session === "unknown") return { error: "offline" };
  // Someone is signed in by now: the loader, which runs again after this, finds them.
  if (session.id !== null) return null;

  const result = await signInWithLink(params.get("token")?.trim() ?? "");
  // The loader names them; with nobody found after all, the error says to try again.
  if (result === "signedInAlready") return { error: "failed" };
  if (result === "twoFactor") throw replace(accountUrls.twoFactor(next));
  if (result === "expired") throw replace(accountUrls.magicLinkError());
  if (result !== "signedIn") return result;
  throw replace(next);
}

export default function AppSignInLink({
  loaderData: { signedIn },
  actionData,
}: {
  loaderData: { signedIn: SignedIn };
  actionData?: ActionData;
}) {
  const t = useText(joining);
  const tAuth = useText(auth);
  const busy = useNavigation().state !== "idle";
  const submitOnce = useSubmitOnce();

  if (signedIn)
    return (
      <AuthCard title={t("link.heading")}>
        {signedIn.email && <p className="text-sm">{t("invite.signedInAs", { email: signedIn.email })}</p>}
        <p className="text-muted text-sm">{t("link.signOutFirst")}</p>
        <Button to={appUrls.home()} variant="primary" block>
          {t("link.continue")}
        </Button>
      </AuthCard>
    );

  return (
    <AuthCard title={t("link.heading")}>
      <p className="text-sm">{t("link.tap")}</p>
      <Form method="post" onSubmit={submitOnce} className="space-y-3">
        {actionData && <ErrorMessage>{tAuth(`messages.${actionData.error}`)}</ErrorMessage>}
        <Button type="submit" variant="primary" block busy={busy}>
          {t("link.continue")}
        </Button>
      </Form>
    </AuthCard>
  );
}
