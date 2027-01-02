import type { PlainAuthMessage } from "~/lib/auth/authMessages";
import type { SignInMethod } from "~/lib/auth/accountUrls";
import type { TwoFactorIntent } from "./account/TwoFactorStep";
import type { DemoStartData } from "./marketing/home/DemoStart";
import type { Route } from "./+types/sign-in";

import { auth } from "@caretook/data/i18n";
import { useEffect } from "react";
import { Form, Link, redirect, useLocation, useNavigate, useNavigation } from "react-router";
import { Button, Field, LINK, Message } from "~/components/ui/plain";
import { appUrls } from "~/lib/app-shell/appUrls";
import { HELP_PAGES, HELP_SITE } from "~/lib/app-shell/helpSite";
import { preloadLanding } from "~/lib/app-shell/preloadRoutes";
import { accountUrls, parseSignInMethod, parseTwoFactorEnd, isInvited } from "~/lib/auth/accountUrls";
import { authClient } from "~/lib/auth/auth-client";
import { expireKeptCopy } from "~/lib/auth/keptCopy";
import { passkeyAutofillSupported } from "~/lib/auth/passkeyDevice";
import { finishPendingSignOut, signInRefusal } from "~/lib/auth/pendingSignOut";
import { sessionChanged } from "~/lib/auth/sessionEpoch";
import { NETWORK_ANSWER_MS, withTimeout } from "~/lib/auth/sessionRules";
import { answerOf } from "~/lib/auth/signInLimit";
import { onSignedOut } from "~/lib/auth/signedOutTabs";
import { passkeyOffered, signInWithPasskey } from "~/lib/auth/signInWithPasskey";
import {
  isCodeShaped,
  isUnverified,
  needsSecondFactor,
  normalizeCode,
  passkeyUserId,
  requestFailureKey,
  twoFactorEnd,
  twoFactorEndKey,
  unreached,
} from "~/lib/auth/authMessages";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { formString } from "~/lib/core/form";
import { RichText } from "~/lib/i18n/RichText";
import { textOf } from "~/lib/i18n/text";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { safeRedirect } from "~/lib/core/redirect";
import { rpc } from "~/lib/core/rpc";
import { handbackRefused } from "~/lib/native/passkeyHandback";
import { isNativeApp } from "~/lib/native/platform";
import { AuthCard, EmailField, ErrorMessage, StatusMessage } from "./account/AuthCard";
import { TwoFactorStep } from "./account/TwoFactorStep";
import { WaysIn } from "./account/WaysIn";
import { DEMO_START, DemoStart, sendDemoStart } from "./marketing/home/DemoStart";
import { waitlistPath } from "./marketing/site/pages";

// Shared by web + native: client-only, like every /app route.
//
// Email first (B-3115). Step one is the email box, which offers this device's
// passkeys as it fills (the browser's passkey autofill, `username webauthn`),
// beside a "Sign in with a passkey" button: either signs in with no email and
// no code. Continue goes to step two, the same for every address (B-67; it
// asks the server nothing): the password, with "Email me a sign-in link" and
// the passkey button under it, since an account with a passkey and no
// two-factor refuses its password (packages/auth's refuseSignIn). The email
// has a link and a 6-digit code (B-96), so the code works when it is opened on
// another device. The code's screen leads back to the email box and to the
// password: the steps have no address of their own, so the browser's Back
// leaves the page, and the app has no Back.
// `?with=email` (older links, an expired link's return) makes step one's
// button send that email at once, with the password under it.
// Every message about an address is the same whether or not it has an
// account (lib/auth/authMessages). Each submit button stays disabled while
// any navigation is busy, so nothing can be sent twice (B-1).
//
// A passkey sign-in is two-factor itself: it is never asked for a code (the
// server leaves its session alone). With two-factor on, a password or code answers `twoFactorRedirect` instead of a
// session, and the page moves to its second step (`?step=two-factor`, where
// the server also sends an emailed link): the authenticator's code or a backup
// code. A step that has ended (10 minutes, or its tries) starts over here.
//
// In the app, step one also offers the ways in without an account (`WaysIn`):
// the website has them in its header. The email box takes no focus by itself,
// so the phone's keyboard doesn't cover them.
//
// The demo build shows the start page's form instead of both ways in: a
// visitor has no password, and after a reset no account, which only
// `demo.start` makes. Staff get their sign-in link from it too. `DEMO_BUILD` is
// a literal at build, so every other build's page holds none of it.

export function meta({}: Route.MetaArgs) {
  return [{ title: textOf(auth)("signIn.title") }];
}

/**
 * A demo link that failed comes back as /app's error (`startDemo` names no page for it), so it
 * reaches this page inside `redirectTo`.
 */
const demoLinkFailed = (redirectTo: string) =>
  new URL(redirectTo, "https://caretook.invalid").searchParams.has("error");

/** The slug of the app a `redirectTo` under `/accounts/<slug>/` belongs to, or null. */
const appSlugOf = (redirectTo: string) => /^\/accounts\/([^/?#]+)\//.exec(redirectTo)?.[1] ?? null;

/** The app the page is for: null when there is none, it's turned off, or it can't be read. */
async function readApp(redirectTo: string) {
  const slug = appSlugOf(redirectTo);
  if (!slug) return null;
  const found = await rpc.app.bySlug({ slug }).catch((e: unknown) => {
    console.error("Couldn't read the app for sign-in", e);
    return null;
  });
  return found?.enabled ? { slug: found.slug, name: found.name, hasLogo: found.hasLogo } : null;
}

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const params = new URL(request.url).searchParams;
  const redirectTo = safeRedirect(params.get("redirectTo"));
  // Read alongside the session checks; it never throws.
  const app = readApp(redirectTo);
  // A copy kept for its owner past its limit goes, even if nobody signs in (B-290).
  await expireKeptCopy().catch((e: unknown) => console.error("Couldn't expire the kept copy", e));
  // A sign-out made offline is finished first: its session must not skip ahead
  // (a newer session, from a magic link or an invite, is kept: B-730).
  const finished = await finishPendingSignOut();
  // Offline (the request throws), or with no answer in time, there's no session to skip ahead with.
  const { data } =
    finished === "pending" || finished === "signedOut"
      ? { data: null }
      : await withTimeout(
          authClient.getSession().catch(() => ({ data: null })),
          NETWORK_ANSWER_MS,
          () => ({ data: null }),
        );
  // The passkey step is for someone signed in already (/admin sends staff
  // here to sign in again with theirs): skipping ahead would loop with /admin.
  const passkeyStep = params.get("step") === "passkey";
  if (data && !passkeyStep) throw redirect(redirectTo);
  return {
    redirectTo,
    app: await withTimeout(app, NETWORK_ANSWER_MS, () => null),
    // The app sent them here signed out; signing out, and the account pages' links, name nowhere in it.
    sessionEnded: params.has("redirectTo") && !isInvited(redirectTo),
    method: parseSignInMethod(params.get("with")),
    // Better Auth sends an expired or used magic link back here.
    linkExpired: params.has("expired") || params.has("error"),
    // The /app check sends a device offline for 3 days here (lib/auth/session).
    offlineTooLong: params.get("reason") === "offline",
    // A session check rate-limited twice, with nobody cached (lib/auth/session, B-130).
    rateLimited: params.get("reason") === "rate-limited",
    twoFactor: params.get("step") === "two-factor",
    passkeyStep,
    passkeyOffered: await passkeyOffered(),
    twoFactorEnded: parseTwoFactorEnd(params.get("reason")),
  };
}

/** Where sign-in is: the email box, or the password (and the link) for the address in it. */
type Step = "email" | "password";

type ActionData = {
  intent: SignInMethod | TwoFactorIntent | "passkey";
  /** The step the answer belongs on, and its address. */
  step?: Step;
  email?: string;
  sentTo?: string;
  error?: PlainAuthMessage;
  /** A passkey handback that came back refused (lib/native). */
  refused?: boolean;
};

const TWO_FACTOR_INTENTS: readonly string[] = [
  "two-factor-totp",
  "two-factor-backup",
] satisfies TwoFactorIntent[];
const isTwoFactorIntent = (intent: string): intent is TwoFactorIntent => TWO_FACTOR_INTENTS.includes(intent);

/**
 * This page's autofill sign-in, from its passkey's pick (its verify request)
 * on: the account it signed in, or null. A press of the button before it lands
 * would sign in a second time (B-3137), so the button never sends its own
 * verify once one is on its way: it takes the autofill's answer, or, the
 * autofill having failed, goes on alone.
 */
let autofillSignIn: Promise<string | null> | undefined;
/** Autofill verifies on their way: `autofillSignIn` holds the answer until they land (B-3139). */
let autofillVerifying = 0;

/** The button's verify request: answered by the autofill's sign-in, if that signed in. */
const unlessAutofillSignedIn = async (input: RequestInfo | URL, init?: RequestInit) => {
  const userId = await autofillSignIn;
  return userId ? Response.json({ user: { id: userId } }) : fetch(input, init);
};

/**
 * The passkey button: on to `redirectTo`, or why not (lib/auth/signInWithPasskey).
 * An app window the person closed says nothing.
 */
async function pressedPasskey(redirectTo: string): Promise<ActionData> {
  // Signed in by the autofill already (which goes on itself): no second ceremony.
  if (await autofillSignIn) throw redirect(redirectTo);
  const signedIn = await signInWithPasskey(redirectTo, { fetch: unlessAutofillSignedIn });
  if (signedIn.ok) {
    preloadLanding(signedIn.redirectTo);
    throw redirect(signedIn.redirectTo);
  }
  return { intent: "passkey", error: signedIn.error, refused: signedIn.refused };
}

/** Finishes the second step with the authenticator's code or a backup code. */
async function finishTwoFactor(
  intent: TwoFactorIntent,
  raw: string,
  redirectTo: string,
): Promise<ActionData> {
  const backup = intent === "two-factor-backup";
  const wrong = backup ? "backupCodeWrong" : "twoFactorWrongCode";
  const code = backup ? raw.trim() : normalizeCode(raw);
  if (backup ? !code : !isCodeShaped(code)) return { intent, error: wrong };
  const { error } = await answerOf(async (fetchOptions) =>
    backup
      ? authClient.twoFactor.verifyBackupCode({ code, fetchOptions })
      : authClient.twoFactor.verifyTotp({ code, fetchOptions }),
  );
  const ended = twoFactorEnd(error);
  if (ended) throw redirect(accountUrls.twoFactorEnded(ended, redirectTo));
  if (error) return { intent, error: requestFailureKey(error) ?? wrong };
  sessionChanged();
  preloadLanding(redirectTo);
  throw redirect(accountUrls.passkeyOffer(redirectTo));
}

export async function clientAction({ request }: Route.ClientActionArgs): Promise<ActionData | DemoStartData> {
  const form = await request.formData();
  const intent = formString(form, "intent");
  const email = formString(form, "email").trim();
  const redirectTo = safeRedirect(formString(form, "redirectTo"));
  const step: Step = formString(form, "step") === "password" ? "password" : "email";
  // Step one's Continue: on to the password, asking the server nothing, so
  // every address gets the same next step (B-67).
  if (intent === "continue") return { intent: "password", step: "password", email };
  // An earlier sign-out is finished first: while its server half is owed, the next
  // session check would end the new session too, and while the device's wipe is,
  // the last account's data is still here. Each try does both again.
  const refused = await signInRefusal(isNativeApp());
  if (refused) {
    if (isTwoFactorIntent(intent)) return { intent, error: refused };
    if (import.meta.env.DEMO_BUILD && intent === DEMO_START) return { refusal: { said: refused } };
    if (intent === "passkey") return { intent, step, email, error: refused };
    if (intent === "code") return { intent: "email", sentTo: email, error: refused };
    return { intent: intent === "send-email" ? "email" : "password", step, email, error: refused };
  }

  if (isTwoFactorIntent(intent)) return finishTwoFactor(intent, formString(form, "code"), redirectTo);

  // The button is on both steps: a failure shows on the one it was pressed on.
  if (intent === "passkey") return { ...(await pressedPasskey(redirectTo)), step, email };

  if (import.meta.env.DEMO_BUILD && intent === DEMO_START) return sendDemoStart(form);

  if (intent === "send-email") {
    // One request, one email: the server adds the code to the link's email.
    const { error } = await answerOf((fetchOptions) =>
      authClient.signIn.magicLink({
        email,
        // Through the passkey offer, like every sign-in without a passkey (B-3117).
        callbackURL: accountUrls.passkeyOffer(redirectTo),
        errorCallbackURL: accountUrls.magicLinkError(),
        fetchOptions,
      }),
    );
    const failure = requestFailureKey(error);
    return failure ? { intent: "email", step, email, error: failure } : { intent: "email", sentTo: email };
  }

  if (intent === "code") {
    const code = normalizeCode(formString(form, "code"));
    const failed = (error: PlainAuthMessage) => ({ intent: "email" as const, sentTo: email, error });
    if (!isCodeShaped(code)) return failed("wrongCode");
    const { data, error } = await answerOf((fetchOptions) =>
      authClient.signIn.emailOtp({ email, otp: code, fetchOptions }),
    );
    if (error) return failed(requestFailureKey(error) ?? "wrongCode");
    if (needsSecondFactor(data)) throw redirect(accountUrls.twoFactor(redirectTo));
    sessionChanged();
    preloadLanding(redirectTo);
    throw redirect(accountUrls.passkeyOffer(redirectTo));
  }

  const { data, error } = await answerOf((fetchOptions) =>
    authClient.signIn.email({
      email,
      // No callbackURL: with one, Better Auth's client reloads the page itself,
      // which would undo the busy button (B-1). The router redirects instead.
      password: formString(form, "password"),
      fetchOptions,
    }),
  );
  // The right password for an account that isn't verified yet: Better Auth
  // has just emailed a new link. Nobody gets here without the password.
  if (isUnverified(error)) throw redirect(accountUrls.verifyEmail(email, redirectTo));
  // One message for every other failure: don't reveal which emails have accounts.
  if (error)
    return {
      intent: "password",
      step: "password",
      email,
      error: requestFailureKey(error) ?? "wrongPassword",
    };
  if (needsSecondFactor(data)) throw redirect(accountUrls.twoFactor(redirectTo));
  sessionChanged();
  // The screen it lands on loads its chunks together, not one round at a time (B-764).
  preloadLanding(redirectTo);
  // Through the passkey offer, which goes straight on where there's nothing to offer (B-3117).
  throw redirect(accountUrls.passkeyOffer(redirectTo));
}

/**
 * The email box's passkey autofill: while step one shows, the browser offers
 * this device's passkeys as the box fills (no request it can't make: a
 * browser without it does nothing). A passkey picked there signs in and goes
 * on, wherever the page has moved since; a cancel or an abort (the button
 * starts its own ceremony) is nothing.
 */
function usePasskeyAutofill(active: boolean, restart: unknown, redirectTo: string) {
  const navigate = useNavigate();
  useEffect(() => {
    // A new page, or a new try after an answer: no sign-in of this one's yet. A
    // verify still on its way stays, or the button would sign in a second time (B-3139).
    if (autofillVerifying === 0) autofillSignIn = undefined;
    if (!active) return;
    void (async () => {
      if (!(await passkeyAutofillSupported())) return;
      let ended: (userId: string | null) => void = () => undefined;
      let userId: string | null = null;
      let verifying = false;
      const signedOut = new AbortController();
      let stopListening: () => void = () => undefined;
      try {
        const { data } = await authClient.signIn
          .passkey({
            autoFill: true,
            fetchOptions: {
              // A sign-out in another tab ends the verify on its way: its late answer would sign the person in
              // again. It takes no device's turn: the button's verify waits for this one while holding its own.
              signal: signedOut.signal,
              onRequest: () => {
                stopListening = onSignedOut(undefined, () => signedOut.abort());
                verifying = true;
                autofillVerifying++;
                autofillSignIn = new Promise((resolve) => (ended = resolve));
              },
            },
          })
          .catch(unreached);
        if (!signedOut.signal.aborted) userId = passkeyUserId(data);
      } finally {
        stopListening();
        if (verifying) autofillVerifying--;
        ended(userId);
      }
      if (!userId) return;
      sessionChanged();
      preloadLanding(redirectTo);
      await navigate(redirectTo, { replace: true });
    })();
  }, [active, restart, redirectTo, navigate]);
}

export default function SignIn({ loaderData, actionData: answer }: Route.ComponentProps) {
  // The start form reads its own answer.
  const actionData = answer && "intent" in answer ? answer : undefined;
  const {
    redirectTo,
    app,
    sessionEnded,
    method,
    linkExpired,
    offlineTooLong,
    rateLimited,
    twoFactor,
    twoFactorEnded,
    passkeyStep,
    passkeyOffered,
  } = loaderData;
  const t = useText(auth);
  const language = useLanguage();
  // Busy from submit until the navigation it starts is idle: a successful sign-in
  // redirects, and the state is "loading" while /app's loaders run (up to the first
  // sync), so checking only "submitting" would re-enable the button for a second
  // sign-in. An error returns to idle, which re-enables the form.
  const navigation = useNavigation();
  const submitOnce = useSubmitOnce();
  const busy = navigation.state !== "idle";
  const busyIntent = busy ? formString(navigation.formData ?? new FormData(), "intent") : "";
  const sent = actionData?.intent === "email" && actionData.sentTo ? actionData : undefined;
  const typed = !sent && actionData?.step === "password" ? actionData.email : undefined;
  const step: Step | "code" = sent ? "code" : typed ? "password" : "email";
  // A passkey handback the app was sent back from, refused (lib/native).
  const sentBackRefused = handbackRefused(useLocation().state);
  const refusedHandback = actionData ? actionData.refused === true : sentBackRefused;
  const errorFor = (intent: ActionData["intent"]) =>
    actionData?.intent === intent && actionData.error
      ? t(`messages.${actionData.error}`)
      : intent === "passkey" && refusedHandback
        ? t("nativePasskey.refused")
        : null;

  // Not in the app: its WebView can't use passkeys, so they offer none as the box fills.
  usePasskeyAutofill(
    !import.meta.env.DEMO_BUILD && !twoFactor && !passkeyStep && step === "email" && !isNativeApp(),
    actionData,
    redirectTo,
  );

  if (twoFactor)
    return (
      <AuthCard title={t("signIn.heading")} app={app ?? undefined}>
        <TwoFactorStep
          redirectTo={redirectTo}
          error={
            actionData?.error && isTwoFactorIntent(actionData.intent)
              ? { intent: actionData.intent, message: t(`messages.${actionData.error}`) }
              : undefined
          }
          busy={busy}
          onSubmit={submitOnce}
        />
        <SignInHelp />
      </AuthCard>
    );

  // The passkey alone, then on to where it was asked for (never through the offer).
  if (passkeyStep)
    return (
      <AuthCard title={t("signIn.heading")} app={app ?? undefined}>
        <p className="text-center">{t("signIn.passkeyStep")}</p>
        {passkeyOffered ? (
          <Form method="post" onSubmit={submitOnce} className="space-y-1">
            <input type="hidden" name="intent" value="passkey" />
            <input type="hidden" name="redirectTo" value={redirectTo} />
            {errorFor("passkey") && <ErrorMessage>{errorFor("passkey")}</ErrorMessage>}
            <Button type="submit" variant="primary" block busy={busy} busyLabel={t("signIn.submitting")}>
              {t("signIn.passkey")}
            </Button>
          </Form>
        ) : (
          <ErrorMessage>{t("messages.passkeyUnsupported")}</ErrorMessage>
        )}
        <p className="text-center text-sm">
          <Link to={appUrls.home()} className={LINK}>
            {t("signIn.backToApp")}
          </Link>
        </p>
      </AuthCard>
    );

  if (import.meta.env.DEMO_BUILD) {
    const failed = twoFactorEnded
      ? twoFactorEndKey[twoFactorEnded]
      : linkExpired || demoLinkFailed(redirectTo)
        ? "linkExpired"
        : undefined;
    const status = offlineTooLong ? "offlineTooLong" : rateLimited ? "sessionRateLimited" : undefined;
    return (
      <DemoStart framed={false} ended={sessionEnded && !failed && !status}>
        {failed && <ErrorMessage>{t(`messages.${failed}`)}</ErrorMessage>}
        {status && <StatusMessage>{t(`messages.${status}`)}</StatusMessage>}
      </DemoStart>
    );
  }

  const hidden = (s: Step) => (
    <>
      <input type="hidden" name="redirectTo" value={redirectTo} />
      <input type="hidden" name="step" value={s} />
    </>
  );

  // Both steps' passkey button. Neither knows whether the address has a passkey.
  const passkeyForm = (s: Step, email?: string) => (
    <Form method="post" onSubmit={submitOnce} className="space-y-1">
      <input type="hidden" name="intent" value="passkey" />
      {hidden(s)}
      {email && <input type="hidden" name="email" value={email} />}
      {errorFor("passkey") && <ErrorMessage>{errorFor("passkey")}</ErrorMessage>}
      <Button
        type="submit"
        variant="outlined"
        block
        busy={busy && busyIntent === "passkey"}
        disabled={busy}
        busyLabel={t("signIn.submitting")}
      >
        {t("signIn.passkey")}
      </Button>
    </Form>
  );

  return (
    <AuthCard title={t("signIn.heading")} app={app ?? undefined} waitlist={!isInvited(redirectTo)}>
      {offlineTooLong && <StatusMessage>{t("messages.offlineTooLong")}</StatusMessage>}
      {rateLimited && <StatusMessage>{t("messages.sessionRateLimited")}</StatusMessage>}
      {twoFactorEnded && <ErrorMessage>{t(`messages.${twoFactorEndKey[twoFactorEnded]}`)}</ErrorMessage>}

      {step === "email" && (
        <div className="space-y-3">
          <Form method="post" onSubmit={submitOnce} className="space-y-1">
            {hidden("email")}
            {method === "email" && linkExpired && !actionData && (
              <ErrorMessage>{t("messages.linkExpired")}</ErrorMessage>
            )}
            <EmailField defaultValue={actionData?.email} autoComplete="username webauthn" />
            {errorFor("email") && <ErrorMessage>{errorFor("email")}</ErrorMessage>}
            <Button
              type="submit"
              name="intent"
              value={method === "email" ? "send-email" : "continue"}
              variant="primary"
              block
              className="mt-2"
              busy={busy && busyIntent === (method === "email" ? "send-email" : "continue")}
              disabled={busy}
              busyLabel={method === "email" ? t("signIn.sending") : undefined}
            >
              {method === "email" ? t("signIn.sendEmail") : t("signIn.continue")}
            </Button>
            {method === "email" && (
              <Button
                type="submit"
                name="intent"
                value="continue"
                variant="outlined"
                block
                className="mt-2"
                busy={busy && busyIntent === "continue"}
                disabled={busy}
              >
                {t("signIn.usePassword")}
              </Button>
            )}
          </Form>
          {passkeyOffered && passkeyForm("email")}
          {/* An invited person has a way in already; the website's is in its header. */}
          {import.meta.env.BUILD_TARGET === "native" && !isInvited(redirectTo) && <WaysIn />}
        </div>
      )}

      {step === "password" && typed && (
        // Close together: after a wrong password the ways in its hint names stay in view on the smallest phone,
        // in Spanish too, where their words take two lines.
        <div className="space-y-2">
          <SigningInAs email={typed} startOver={accountUrls.signIn(method, redirectTo)} />
          {/* No gap above: the link over it is a full tap target, with room of its own. */}
          <Form method="post" onSubmit={submitOnce} className="-mt-2 space-y-1">
            <input type="hidden" name="intent" value="password" />
            {hidden("password")}
            {/* The address, for the form and for password managers. */}
            <input type="email" name="email" value={typed} autoComplete="username" readOnly hidden />
            <Field kind="input" label={t("signIn.password")} required>
              {(control) => (
                <input
                  {...control}
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  // The password is the one thing to type next.
                  // eslint-disable-next-line jsx-a11y/no-autofocus
                  autoFocus
                  required
                />
              )}
            </Field>
            {errorFor("password") && <ErrorMessage>{errorFor("password")}</ErrorMessage>}
            {/* The same for every address (B-67). Mounted empty, so it's read out when it comes. */}
            <Message className="-mt-1">
              {actionData?.intent === "password" &&
                actionData.error === "wrongPassword" &&
                t(passkeyOffered ? "messages.wrongPasswordHint" : "messages.wrongPasswordHintEmailOnly")}
            </Message>
            <Button
              type="submit"
              variant="primary"
              block
              className="mt-2"
              busy={busy && busyIntent === "password"}
              disabled={busy}
              busyLabel={t("signIn.submitting")}
            >
              {t("signIn.submit")}
            </Button>
          </Form>
          <Form method="post" onSubmit={submitOnce} className="space-y-1 text-center">
            <input type="hidden" name="intent" value="send-email" />
            {hidden("password")}
            <input type="hidden" name="email" value={typed} />
            {errorFor("email") && <ErrorMessage>{errorFor("email")}</ErrorMessage>}
            <Button
              type="submit"
              variant="outlined"
              block
              busy={busy && busyIntent === "send-email"}
              disabled={busy}
              busyLabel={t("signIn.sending")}
            >
              {t("signIn.sendEmail")}
            </Button>
          </Form>
          {passkeyOffered && passkeyForm("password", typed)}
          <p className="text-center text-sm">
            <Link to={accountUrls.resetPassword()} className={LINK}>
              {t("signIn.forgot")}
            </Link>
          </p>
        </div>
      )}

      {step === "code" && sent?.sentTo && (
        <div className="space-y-3">
          <SigningInAs email={sent.sentTo} startOver={accountUrls.signIn(method, redirectTo)} />
          <StatusMessage>{t("messages.signInSent", { email: sent.sentTo })}</StatusMessage>
          <Form method="post" onSubmit={submitOnce} className="space-y-1">
            <input type="hidden" name="intent" value="code" />
            <input type="hidden" name="email" value={sent.sentTo} />
            <input type="hidden" name="redirectTo" value={redirectTo} />
            <Field kind="input" label={t("signIn.code")} required>
              {(control) => (
                <input
                  {...control}
                  className={`${control.className} text-center font-mono text-2xl tracking-[0.4em]`}
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\s*(\d\s*){6}"
                  maxLength={11}
                  // The code is the one thing to type next.
                  // eslint-disable-next-line jsx-a11y/no-autofocus
                  autoFocus
                  required
                />
              )}
            </Field>
            {sent.error && <ErrorMessage>{t(`messages.${sent.error}`)}</ErrorMessage>}
            <Button
              type="submit"
              variant="primary"
              block
              className="mt-2"
              busy={busy && busyIntent === "code"}
              disabled={busy}
              busyLabel={t("signIn.submitting")}
            >
              {t("signIn.submit")}
            </Button>
          </Form>
          <Form method="post" onSubmit={submitOnce}>
            <input type="hidden" name="intent" value="send-email" />
            <input type="hidden" name="email" value={sent.sentTo} />
            <input type="hidden" name="redirectTo" value={redirectTo} />
            <Button
              type="submit"
              variant="outlined"
              block
              busy={busy && busyIntent === "send-email"}
              disabled={busy}
              busyLabel={t("signIn.sending")}
            >
              {t("signIn.resend")}
            </Button>
          </Form>
          {/* Asks the server nothing, like step one's Continue: the same for every address. */}
          <Form method="post" onSubmit={submitOnce}>
            <input type="hidden" name="intent" value="continue" />
            <input type="hidden" name="email" value={sent.sentTo} />
            <input type="hidden" name="redirectTo" value={redirectTo} />
            <Button
              type="submit"
              variant="outlined"
              block
              busy={busy && busyIntent === "continue"}
              disabled={busy}
            >
              {t("signIn.usePassword")}
            </Button>
          </Form>
        </div>
      )}

      {/* Someone sent here by their AI assistant to connect it may have no account yet. */}
      {redirectTo.startsWith("/connect?") && (
        <p className="text-center text-sm" data-invite-only>
          <RichText
            of={auth}
            k="signIn.inviteOnly"
            parts={{ ask: <Link to={waitlistPath(language)} className={LINK} /> }}
          />
        </p>
      )}
      <SignInHelp />
    </AuthCard>
  );
}

/** Whose sign-in the password or the emailed code finishes, and the way back to the email box. */
function SigningInAs({ email, startOver }: { email: string; startOver: string }) {
  const t = useText(auth);
  return (
    <div className="text-sm">
      <p className="wrap-anywhere">{t("signIn.signingInAs", { email })}</p>
      <Link to={startOver} replace className={`${LINK} inline-flex min-h-11 items-center`}>
        {t("signIn.otherEmail")}
      </Link>
    </div>
  );
}

/**
 * The help site's sign-in trouble page, on both ways in and the two-factor step. A
 * light page, so a plain link, not `HelpPageLink`, which loads the full UI kit.
 */
function SignInHelp() {
  const t = useText(auth);
  return (
    <p className="text-center text-sm">
      <a
        href={`${HELP_SITE}${HELP_PAGES.signIn}`}
        target="_blank"
        rel="noreferrer"
        className={LINK}
        data-sign-in-help=""
      >
        {t("signIn.help")}
      </a>
    </p>
  );
}
