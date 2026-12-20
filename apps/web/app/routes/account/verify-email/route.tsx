import type { ShouldRevalidateFunctionArgs } from "react-router";
import type { Route } from "./+types/route";

import { joining } from "@caretook/data/i18n";
import { Form, Link, redirect, useNavigation } from "react-router";
import { Button, LINK } from "~/components/ui/plain";
import { accountUrls } from "~/lib/auth/accountUrls";
import { authClient } from "~/lib/auth/auth-client";
import { authMessages, needsSecondFactor, requestFailure, unreached } from "~/lib/auth/authMessages";
import { NETWORK_ANSWER_MS, withTimeout } from "~/lib/auth/sessionRules";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { formString } from "~/lib/core/form";
import { safeRedirect } from "~/lib/core/redirect";
import { RichText } from "~/lib/i18n/RichText";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { onDemo } from "~/lib/marketing/noindex";
import { AuthCard, EmailField, ErrorMessage, StatusMessage } from "../AuthCard";
import { EmailChangeResult } from "./EmailChangeResult";
import { checkChange, parseChange } from "./emailChangeLink";

// Shared by web + native: client-only. Three ways in:
// - from the emailed link (`?token=`): the token is checked at once, which
//   confirms the address and signs the user in. With two-factor on it makes
//   no session: the page goes on to sign-in's code step. A link whose address
//   was confirmed already (opened twice, or by a mail scanner first) gets the
//   same answer and makes no session, so the page asks the server whether
//   there is one, and without one offers sign-in. On the demo, with a
//   session it goes straight on to `next` (B-3038);
// - from sign-in, when the password was right but the address isn't
//   confirmed yet (`?email=`): Better Auth has just sent a link, and the
//   page offers to send another;
// - from an email change's two links (`?token=&change=approve|confirm`): the
//   current inbox's approves it (nothing changes yet, and a second link goes
//   to the new address), the new inbox's confirms it, and the address moves.
//   Neither link can be sent again from here: the change starts in settings.
// An unverified account never reaches /app: Better Auth refuses its
// password sign-in, and lib/auth/session.ts sends any such session here.

export function meta({}: Route.MetaArgs) {
  return [{ title: textOf(joining)("verify.title") }];
}

/**
 * Whether the server says this browser has a session: the live one, never the
 * cached user or Better Auth's cookie cache. No answer (offline, rate-limited,
 * an error, or none in time) counts as none.
 */
const hasSession = async () => {
  const answer = await withTimeout(
    authClient.getSession({ query: { disableCookieCache: true } }).catch(() => null),
    NETWORK_ANSWER_MS,
    () => null,
  );
  return Boolean(answer?.data);
};

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const params = new URL(request.url).searchParams;
  const next = safeRedirect(params.get("next"));
  const token = params.get("token");
  const change = parseChange(params.get("change"));
  if (token && change) return checkChange(change, token);
  if (token) {
    const { data, error } = await authClient.verifyEmail({ query: { token } }).catch(unreached);
    // Offline or rate-limited, the link wasn't checked: say that, not that it expired.
    const failure = requestFailure(error);
    if (failure) return { state: "unchecked" as const, next, email: "", failure };
    if (error) return { state: "expired" as const, next, email: "", failure: null };
    if (needsSecondFactor(data)) throw redirect(accountUrls.twoFactor(next));
    const signedIn = await hasSession();
    if (signedIn && onDemo()) throw redirect(next);
    const state = signedIn ? ("verified" as const) : ("verifiedSignedOut" as const);
    return { state, next, email: "", failure: null };
  }
  return { state: "pending" as const, next, email: params.get("email")?.trim() ?? "", failure: null };
}

// Sending a new link mustn't check the token again.
export function shouldRevalidate({ formMethod, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  return formMethod ? false : defaultShouldRevalidate;
}

export async function clientAction({ request }: Route.ClientActionArgs) {
  const form = await request.formData();
  const email = formString(form, "email").trim();
  const { error } = await authClient
    .sendVerificationEmail({
      email,
      callbackURL: safeRedirect(formString(form, "next")),
    })
    .catch(unreached);
  const failure = requestFailure(error);
  return failure ? { error: failure } : { sentTo: email };
}

export default function VerifyEmail({ loaderData, actionData }: Route.ComponentProps) {
  return "next" in loaderData ? (
    <Verification loaderData={loaderData} actionData={actionData} />
  ) : (
    <EmailChangeResult result={loaderData} />
  );
}

type VerificationProps = {
  loaderData: Extract<Route.ComponentProps["loaderData"], { next: string }>;
  actionData: Route.ComponentProps["actionData"];
};

/** A plain verification's page: confirmed, or the form that sends another link. */
function Verification({ loaderData, actionData }: VerificationProps) {
  const { state, next, email, failure } = loaderData;
  const t = useText(joining);
  const busy = useNavigation().state !== "idle";
  const submitOnce = useSubmitOnce();

  if (state === "verified") {
    return (
      <AuthCard title={t("verify.confirmedHeading")}>
        <StatusMessage>
          <RichText
            of={joining}
            k="verify.confirmedSignedIn"
            parts={{ signedIn: <span data-signed-in="" /> }}
          />
        </StatusMessage>
        <Button to={next} variant="primary" block>
          {t("form.continueHome")}
        </Button>
      </AuthCard>
    );
  }

  if (state === "verifiedSignedOut") {
    return (
      <AuthCard title={t("verify.confirmedHeading")}>
        <StatusMessage>{t("verify.confirmedSignedOut")}</StatusMessage>
        <Button to={accountUrls.signIn("password", next)} variant="primary" block>
          {t("form.signIn")}
        </Button>
      </AuthCard>
    );
  }

  const sentTo = actionData && "sentTo" in actionData ? actionData.sentTo : undefined;
  const error = actionData && "error" in actionData ? actionData.error : failure;

  return (
    <AuthCard title={t("verify.heading")}>
      {state === "expired" ? (
        <ErrorMessage>{authMessages.verifyExpired}</ErrorMessage>
      ) : state === "unchecked" ? null : (
        <p className="text-sm">
          {email ? (
            <RichText of={joining} k="verify.pending" parts={{ strong: <strong /> }} values={{ email }} />
          ) : (
            t("verify.pendingNoEmail")
          )}
        </p>
      )}
      {sentTo && <StatusMessage>{authMessages.verifySent(sentTo)}</StatusMessage>}
      <Form method="post" onSubmit={submitOnce} className="space-y-1">
        <input type="hidden" name="next" value={next} />
        {email ? <input type="hidden" name="email" value={email} /> : <EmailField defaultValue={sentTo} />}
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <Button
          type="submit"
          variant="primary"
          block
          className="mt-2"
          busy={busy}
          busyLabel={t("form.sending")}
        >
          {t("verify.sendNew")}
        </Button>
      </Form>
      <p className="text-center text-sm">
        <Link to={accountUrls.signIn("password", next)} className={LINK}>
          {t("form.backToSignIn")}
        </Link>
      </p>
    </AuthCard>
  );
}
