import type { PlainAuthMessage } from "~/lib/auth/authMessages";
import type { SignInMethod } from "~/lib/auth/accountUrls";
import type { TwoFactorIntent } from "./account/TwoFactorStep";
import type { DemoStartData } from "./marketing/home/DemoStart";
import type { Route } from "./+types/sign-in";

import { auth } from "@caretook/data/i18n";
import { Form, Link, redirect, useNavigation } from "react-router";
import { Button, Field, LINK, TabNav } from "~/components/ui/plain";
import { HELP_PAGES, HELP_SITE } from "~/lib/app-shell/helpSite";
import { preloadLanding } from "~/lib/app-shell/preloadRoutes";
import { accountUrls, parseSignInMethod, parseTwoFactorEnd } from "~/lib/auth/accountUrls";
import { authClient } from "~/lib/auth/auth-client";
import { expireKeptCopy } from "~/lib/auth/keptCopy";
import { finishPendingSignOut } from "~/lib/auth/pendingSignOut";
import { sessionChanged } from "~/lib/auth/sessionEpoch";
import {
  isCodeShaped,
  isUnverified,
  needsSecondFactor,
  normalizeCode,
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
import { AuthCard, EmailField, ErrorMessage, StatusMessage } from "./account/AuthCard";
import { TwoFactorStep } from "./account/TwoFactorStep";
import { DEMO_START, DemoStart, sendDemoStart } from "./marketing/home/DemoStart";
import { waitlistPath } from "./marketing/site/pages";

// Shared by web + native: client-only, like every /app route.
//
// Two ways in, chosen by `?with=`: a password (the default), or `email`: one
// email with a sign-in link and a 6-digit code (B-96), so the code works when
// the email is opened on another device. Every message about an
// address is the same whether or not it has an account (lib/auth/authMessages).
// Each submit button stays disabled while any navigation is busy, so nothing
// can be sent twice (B-1).
//
// With two-factor on, either way answers `twoFactorRedirect` instead of a
// session, and the page moves to its second step (`?step=two-factor`, where
// the server also sends an emailed link): the authenticator's code or a backup
// code. A step that has ended (10 minutes, or its tries) starts over here.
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
  // Offline (the request throws), there's no session to skip ahead with.
  const { data } =
    finished === "pending" || finished === "signedOut"
      ? { data: null }
      : await authClient.getSession().catch(() => ({ data: null }));
  if (data) throw redirect(redirectTo);
  return {
    redirectTo,
    app: await app,
    // The app sent them here signed out; signing out, and the account pages' links, name nowhere in it.
    sessionEnded: params.has("redirectTo") && !redirectTo.startsWith(accountUrls.invite("")),
    method: parseSignInMethod(params.get("with")),
    // Better Auth sends an expired or used magic link back here.
    linkExpired: params.has("expired") || params.has("error"),
    // The /app check sends a device offline for 3 days here (lib/auth/session).
    offlineTooLong: params.get("reason") === "offline",
    // A session check rate-limited twice, with nobody cached (lib/auth/session, B-130).
    rateLimited: params.get("reason") === "rate-limited",
    twoFactor: params.get("step") === "two-factor",
    twoFactorEnded: parseTwoFactorEnd(params.get("reason")),
  };
}

type ActionData = { intent: SignInMethod | TwoFactorIntent; sentTo?: string; error?: PlainAuthMessage };

const TWO_FACTOR_INTENTS: readonly string[] = [
  "two-factor-totp",
  "two-factor-backup",
] satisfies TwoFactorIntent[];
const isTwoFactorIntent = (intent: string): intent is TwoFactorIntent => TWO_FACTOR_INTENTS.includes(intent);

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
  const { error } = await (
    backup ? authClient.twoFactor.verifyBackupCode({ code }) : authClient.twoFactor.verifyTotp({ code })
  ).catch(unreached);
  const ended = twoFactorEnd(error);
  if (ended) throw redirect(accountUrls.twoFactorEnded(ended, redirectTo));
  if (error) return { intent, error: requestFailureKey(error) ?? wrong };
  sessionChanged();
  preloadLanding(redirectTo);
  throw redirect(redirectTo);
}

export async function clientAction({ request }: Route.ClientActionArgs): Promise<ActionData | DemoStartData> {
  const form = await request.formData();
  const intent = formString(form, "intent");
  const email = formString(form, "email").trim();
  const redirectTo = safeRedirect(formString(form, "redirectTo"));
  // An offline sign-out's server half goes first: while it's owed, the next
  // session check would end the new session too. It fails only offline.
  if ((await finishPendingSignOut()) === "pending") {
    if (isTwoFactorIntent(intent)) return { intent, error: "offline" };
    if (import.meta.env.DEMO_BUILD && intent === DEMO_START) return { refusal: { said: "offline" } };
    return {
      intent: intent === "send-email" || intent === "code" ? "email" : "password",
      error: "offline",
    };
  }

  if (isTwoFactorIntent(intent)) return finishTwoFactor(intent, formString(form, "code"), redirectTo);

  if (import.meta.env.DEMO_BUILD && intent === DEMO_START) return sendDemoStart(form);

  if (intent === "send-email") {
    // One request, one email: the server adds the code to the link's email.
    const { error } = await authClient.signIn
      .magicLink({
        email,
        callbackURL: redirectTo,
        errorCallbackURL: accountUrls.magicLinkError(),
      })
      .catch(unreached);
    const failure = requestFailureKey(error);
    return failure ? { intent: "email", error: failure } : { intent: "email", sentTo: email };
  }

  if (intent === "code") {
    const code = normalizeCode(formString(form, "code"));
    const failed = (error: PlainAuthMessage) => ({ intent: "email" as const, sentTo: email, error });
    if (!isCodeShaped(code)) return failed("wrongCode");
    const { data, error } = await authClient.signIn.emailOtp({ email, otp: code }).catch(unreached);
    if (error) return failed(requestFailureKey(error) ?? "wrongCode");
    if (needsSecondFactor(data)) throw redirect(accountUrls.twoFactor(redirectTo));
    sessionChanged();
    preloadLanding(redirectTo);
    throw redirect(redirectTo);
  }

  const { data, error } = await authClient.signIn
    .email({
      email,
      // No callbackURL: with one, Better Auth's client reloads the page itself,
      // which would undo the busy button (B-1). The router redirects instead.
      password: formString(form, "password"),
    })
    .catch(unreached);
  // The right password for an account that isn't verified yet: Better Auth
  // has just emailed a new link. Nobody gets here without the password.
  if (isUnverified(error)) throw redirect(accountUrls.verifyEmail(email, redirectTo));
  // One message for every other failure: don't reveal which emails have accounts.
  if (error) return { intent: "password", error: requestFailureKey(error) ?? "wrongPassword" };
  if (needsSecondFactor(data)) throw redirect(accountUrls.twoFactor(redirectTo));
  sessionChanged();
  // The screen it lands on loads its chunks together, not one round at a time (B-764).
  preloadLanding(redirectTo);
  throw redirect(redirectTo);
}

const METHODS: readonly SignInMethod[] = ["password", "email"];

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
  const result = actionData?.intent === method ? actionData : undefined;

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

  return (
    <AuthCard
      title={t("signIn.heading")}
      app={app ?? undefined}
      waitlist={!redirectTo.startsWith(accountUrls.invite(""))}
    >
      {offlineTooLong && <StatusMessage>{t("messages.offlineTooLong")}</StatusMessage>}
      {rateLimited && <StatusMessage>{t("messages.sessionRateLimited")}</StatusMessage>}
      {twoFactorEnded && <ErrorMessage>{t(`messages.${twoFactorEndKey[twoFactorEnded]}`)}</ErrorMessage>}
      <TabNav
        label={t("signIn.ways")}
        className="mx-auto"
        tabs={METHODS.map((m) => ({
          label: t(`signIn.${m}`),
          to: accountUrls.signIn(m, redirectTo),
          current: m === method,
          replace: true,
        }))}
      />

      {method === "password" && (
        <Form method="post" onSubmit={submitOnce} className="space-y-1">
          <input type="hidden" name="intent" value="password" />
          <input type="hidden" name="redirectTo" value={redirectTo} />
          <EmailField />
          <Field kind="input" label={t("signIn.password")} required>
            {(control) => (
              <input {...control} type="password" name="password" autoComplete="current-password" required />
            )}
          </Field>
          {result?.error && <ErrorMessage>{t(`messages.${result.error}`)}</ErrorMessage>}
          <Button
            type="submit"
            variant="primary"
            block
            className="mt-2"
            busy={busy}
            busyLabel={t("signIn.submitting")}
          >
            {t("signIn.submit")}
          </Button>
          <p className="pt-2 text-center text-sm">
            <Link to={accountUrls.resetPassword()} className={LINK}>
              {t("signIn.forgot")}
            </Link>
          </p>
        </Form>
      )}

      {method === "email" && !result?.sentTo && (
        <Form method="post" onSubmit={submitOnce} className="space-y-1">
          <input type="hidden" name="intent" value="send-email" />
          <input type="hidden" name="redirectTo" value={redirectTo} />
          {linkExpired && !result && <ErrorMessage>{t("messages.linkExpired")}</ErrorMessage>}
          <EmailField />
          {result?.error && <ErrorMessage>{t(`messages.${result.error}`)}</ErrorMessage>}
          <Button
            type="submit"
            variant="primary"
            block
            className="mt-2"
            busy={busy}
            busyLabel={t("signIn.sending")}
          >
            {t("signIn.sendEmail")}
          </Button>
        </Form>
      )}

      {method === "email" && result?.sentTo && (
        <div className="space-y-3">
          <StatusMessage>{t("messages.signInSent", { email: result.sentTo })}</StatusMessage>
          <Form method="post" onSubmit={submitOnce} className="space-y-1">
            <input type="hidden" name="intent" value="code" />
            <input type="hidden" name="email" value={result.sentTo} />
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
            {result.error && <ErrorMessage>{t(`messages.${result.error}`)}</ErrorMessage>}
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
          <Form method="post" onSubmit={submitOnce} className="text-center">
            <input type="hidden" name="intent" value="send-email" />
            <input type="hidden" name="email" value={result.sentTo} />
            <input type="hidden" name="redirectTo" value={redirectTo} />
            <Button
              type="submit"
              variant="ghost"
              size="sm"
              busy={busy && busyIntent === "send-email"}
              disabled={busy}
              busyLabel={t("signIn.sending")}
            >
              {t("signIn.resend")}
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
            // eslint-disable-next-line jsx-a11y/anchor-has-content -- RichText puts the sentence's words inside.
            parts={{ ask: <Link to={waitlistPath(language)} className={LINK} /> }}
          />
        </p>
      )}
      <SignInHelp />
    </AuthCard>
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
