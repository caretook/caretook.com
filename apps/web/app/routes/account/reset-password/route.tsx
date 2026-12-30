import type { Route } from "./+types/route";

import { joining } from "@caretook/data/i18n";
import { Form, Link, useNavigation } from "react-router";
import { Button, Field, LINK } from "~/components/ui/plain";
import { accountUrls } from "~/lib/auth/accountUrls";
import { authClient } from "~/lib/auth/auth-client";
import {
  authMessages,
  isBadToken,
  MIN_PASSWORD_LENGTH,
  newPasswordProblem,
  requestFailure,
  unreached,
} from "~/lib/auth/authMessages";
import { useSubmitOnce } from "~/lib/auth/useSubmitOnce";
import { formString } from "~/lib/core/form";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { AuthCard, EmailField, ErrorMessage, StatusMessage } from "../AuthCard";

// Shared by web + native: client-only. "Forgot password?" on sign-in opens it
// without a token: it asks for the email and sends a link (the message is
// the same whether or not the address has an account). The emailed link
// opens it with `?token=`: choose a new password. The link works once, and
// the change signs the account out everywhere.

export function meta({}: Route.MetaArgs) {
  return [{ title: textOf(joining)("reset.title") }];
}

export function clientLoader({ request }: Route.ClientLoaderArgs) {
  const token = new URL(request.url).searchParams.get("token")?.trim();
  return { token: token || null };
}

type ActionData =
  | { intent: "request"; sentTo?: string; error?: string }
  | { intent: "set"; done?: true; expired?: true; error?: string };

export async function clientAction({ request }: Route.ClientActionArgs): Promise<ActionData> {
  const form = await request.formData();
  if (formString(form, "intent") === "set") {
    const newPassword = formString(form, "password");
    const problem = newPasswordProblem(newPassword, formString(form, "confirm"));
    if (problem) return { intent: "set", error: problem };
    const { error } = await authClient
      .resetPassword({ newPassword, token: formString(form, "token") })
      .catch(unreached);
    if (!error) return { intent: "set", done: true };
    if (isBadToken(error)) return { intent: "set", expired: true };
    return { intent: "set", error: requestFailure(error) ?? error.message ?? authMessages.failed };
  }

  const email = formString(form, "email").trim();
  const { error } = await authClient
    .requestPasswordReset({ email, redirectTo: accountUrls.resetPassword() })
    .catch(unreached);
  const failure = requestFailure(error);
  return failure ? { intent: "request", error: failure } : { intent: "request", sentTo: email };
}

export default function ResetPassword({ loaderData, actionData }: Route.ComponentProps) {
  const { token } = loaderData;
  const t = useText(joining);
  const busy = useNavigation().state !== "idle";
  const submitOnce = useSubmitOnce();
  const result = actionData?.intent === (token ? "set" : "request") ? actionData : undefined;

  // The same for everyone: nothing here says whether an account has a passkey (B-67).
  const passkeyLine = <p className="text-sm">{t("reset.passkey")}</p>;

  if (token && result && "done" in result && result.done) {
    return (
      <AuthCard title={t("reset.changedHeading")}>
        <StatusMessage>{authMessages.passwordChanged}</StatusMessage>
        {passkeyLine}
        <Button to={accountUrls.signIn()} variant="primary" block>
          {t("form.signIn")}
        </Button>
      </AuthCard>
    );
  }

  if (token && !(result && "expired" in result && result.expired)) {
    return (
      <AuthCard title={t("reset.chooseHeading")}>
        {passkeyLine}
        <Form method="post" onSubmit={submitOnce} className="space-y-1">
          <input type="hidden" name="intent" value="set" />
          <input type="hidden" name="token" value={token} />
          <Field
            kind="input"
            label={t("reset.newPassword")}
            required
            help={t("reset.newPasswordHelp", { min: MIN_PASSWORD_LENGTH })}
          >
            {(control) => (
              <input
                {...control}
                type="password"
                name="password"
                autoComplete="new-password"
                minLength={MIN_PASSWORD_LENGTH}
                required
              />
            )}
          </Field>
          <Field kind="input" label={t("reset.again")} required>
            {(control) => (
              <input {...control} type="password" name="confirm" autoComplete="new-password" required />
            )}
          </Field>
          {result && "error" in result && result.error && <ErrorMessage>{result.error}</ErrorMessage>}
          <Button
            type="submit"
            variant="primary"
            block
            className="mt-2"
            busy={busy}
            busyLabel={t("reset.saving")}
          >
            {t("reset.save")}
          </Button>
        </Form>
      </AuthCard>
    );
  }

  const expired = Boolean(token);
  const sentTo = result && "sentTo" in result ? result.sentTo : undefined;
  const error = result && "error" in result ? result.error : undefined;
  return (
    <AuthCard title={t("reset.heading")}>
      {expired && !sentTo && <ErrorMessage>{authMessages.resetExpired}</ErrorMessage>}
      {sentTo ? (
        <StatusMessage>{authMessages.resetSent(sentTo)}</StatusMessage>
      ) : (
        <p className="text-sm">{t("reset.ask")}</p>
      )}
      {passkeyLine}
      <Form method="post" onSubmit={submitOnce} action={accountUrls.resetPassword()} className="space-y-1">
        <input type="hidden" name="intent" value="request" />
        <EmailField defaultValue={sentTo} />
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <Button
          type="submit"
          variant="primary"
          block
          className="mt-2"
          busy={busy}
          busyLabel={t("form.sending")}
        >
          {sentTo ? t("reset.sendAnother") : t("reset.send")}
        </Button>
      </Form>
      <p className="text-center text-sm">
        <Link to={accountUrls.signIn()} className={LINK}>
          {t("form.backToSignIn")}
        </Link>
      </p>
    </AuthCard>
  );
}
