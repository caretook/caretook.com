import type { FormEvent } from "react";
import type { ActionResult } from "~/lib/core/api";

import { onlyPasskeySignsIn, passwordRefused } from "@caretook/data/domain";
import { accountSettings } from "@caretook/data/i18n";
import { useState } from "react";
import { Link } from "react-router";
import { SaveRow, SettingsCard } from "~/components/settings";
import { Field, LINK } from "~/components/ui";
import { accountUrls } from "~/lib/auth/accountUrls";
import { authClient } from "~/lib/auth/auth-client";
import { authMessages, MIN_PASSWORD_LENGTH, requestFailure, unreached } from "~/lib/auth/authMessages";
import { checkSessionNow } from "~/lib/auth/session";
import { RichText } from "~/lib/i18n/RichText";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";

// The English words of what the card says, which the tests read; the card says them in the language in use.

/** What a save says once the password is changed. */
export const PASSWORD_CHANGED = accountSettings.text.password.changed;

/** A current password that doesn't match. */
export const WRONG_CURRENT_PASSWORD = accountSettings.text.password.wrongCurrent;

/** An account that signs in by email only and has no password to change. */
export const NO_PASSWORD_YET = accountSettings.text.password.none;

const refusal = (error: string): ActionResult => ({ ok: false, error, issues: [] });

/** Better Auth's refusal of a password change, as the card says it. */
const changeFailure = (error: { status?: number; code?: string; message?: string }) => {
  const t = textOf(accountSettings);
  if (error.code === "INVALID_PASSWORD") return t("password.wrongCurrent");
  if (error.code === "CREDENTIAL_ACCOUNT_NOT_FOUND") return t("password.none");
  if (error.code === "PASSWORD_TOO_SHORT") return authMessages.passwordTooShort;
  return requestFailure(error) ?? authMessages.failed;
};

/**
 * Change your password with your current one. The change signs out every
 * other device and every connected assistant; this device stays signed in on
 * the new session the server sets, and checks it at once so the session it
 * remembers is the new one. A link goes to the emailed reset, for anyone who
 * doesn't know their password. With a passkey on the account it says what the
 * password still does; nothing while that isn't known (`hasPasskey` undefined).
 */
export function PasswordCard({
  userId,
  hasPasskey,
  passkeyOnly = false,
  twoFactorEnabled,
}: {
  userId: string;
  hasPasskey: boolean | undefined;
  passkeyOnly?: boolean;
  twoFactorEnabled: boolean;
}) {
  const t = useText(accountSettings);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ActionResult>();
  const [problems, setProblems] = useState<{ current?: string; next?: string }>({});

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setResult(undefined);
    const found = {
      current: current ? undefined : t("password.currentRequired"),
      next: next.length < MIN_PASSWORD_LENGTH ? authMessages.passwordTooShort : undefined,
    };
    setProblems(found);
    if (found.current || found.next) return;
    setBusy(true);
    try {
      const { error } = await authClient
        .changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true })
        .catch(unreached);
      if (error) {
        setResult(refusal(changeFailure(error)));
        return;
      }
      setCurrent("");
      setNext("");
      setResult({ ok: true });
      await checkSessionNow(userId);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsCard id="password" title={t("password.title")}>
      <form onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
        {onlyPasskeySignsIn({ hasPasskey, passkeyOnly }) && <p>{t("passkeys.onlyPasskey")}</p>}
        {hasPasskey && !passkeyOnly && (
          <p>
            {t("password.withPasskey")}
            {!passwordRefused({ hasPasskey, twoFactorEnabled }) && ` ${t("password.withCode")}`}
          </p>
        )}
        <Field kind="input" label={t("password.current")} error={problems.current} required>
          {(control) => (
            <input
              {...control}
              type="password"
              name="currentPassword"
              value={current}
              onChange={(e) => {
                setCurrent(e.target.value);
                setProblems((p) => ({ ...p, current: undefined }));
                setResult(undefined);
              }}
              autoComplete="current-password"
            />
          )}
        </Field>
        <Field
          kind="input"
          label={t("password.new")}
          help={t("password.help", { min: MIN_PASSWORD_LENGTH })}
          error={problems.next}
          required
        >
          {(control) => (
            <input
              {...control}
              type="password"
              name="newPassword"
              value={next}
              onChange={(e) => {
                setNext(e.target.value);
                setProblems((p) => ({ ...p, next: undefined }));
                setResult(undefined);
              }}
              autoComplete="new-password"
            />
          )}
        </Field>
        <SaveRow busy={busy} result={result} savedText={t("password.changed")} />
        <p className="text-sm">
          <RichText
            of={accountSettings}
            k="password.forgot"
            parts={{ reset: <Link to={accountUrls.resetPassword()} className={LINK} /> }}
          />
        </p>
      </form>
    </SettingsCard>
  );
}
