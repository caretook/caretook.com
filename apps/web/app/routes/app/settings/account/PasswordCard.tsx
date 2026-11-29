import type { FormEvent } from "react";
import type { ActionResult } from "~/lib/core/api";

import { useState } from "react";
import { Link } from "react-router";
import { SaveRow, SettingsCard } from "~/components/settings";
import { Field } from "~/components/ui";
import { accountUrls } from "~/lib/auth/accountUrls";
import { authClient } from "~/lib/auth/auth-client";
import { authMessages, MIN_PASSWORD_LENGTH, requestFailure, unreached } from "~/lib/auth/authMessages";
import { checkSessionNow } from "~/lib/auth/session";

/** What a save says once the password is changed. */
export const PASSWORD_CHANGED =
  "Your password is changed. Your other devices and connected assistants are signed out.";

/** A current password that doesn't match. */
export const WRONG_CURRENT_PASSWORD = "That's not your current password.";

/** An account that signs in by email only and has no password to change. */
export const NO_PASSWORD_YET = "Your account has no password yet. Set one with a reset link.";

/** An empty current password. */
export const CURRENT_REQUIRED = "Enter your current password.";

const refusal = (error: string): ActionResult => ({ ok: false, error, issues: [] });

/** Better Auth's refusal of a password change, as the card says it. */
const changeFailure = (error: { status?: number; code?: string; message?: string }) => {
  if (error.code === "INVALID_PASSWORD") return WRONG_CURRENT_PASSWORD;
  if (error.code === "CREDENTIAL_ACCOUNT_NOT_FOUND") return NO_PASSWORD_YET;
  if (error.code === "PASSWORD_TOO_SHORT") return authMessages.passwordTooShort;
  return requestFailure(error) ?? authMessages.failed;
};

/**
 * Change your password with your current one. The change signs out every
 * other device and every connected assistant; this device stays signed in on
 * the new session the server sets, and checks it at once so the session it
 * remembers is the new one. A link goes to the emailed reset, for anyone who
 * doesn't know their password.
 */
export function PasswordCard({ userId }: { userId: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ActionResult>();
  const [problems, setProblems] = useState<{ current?: string; next?: string }>({});

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setResult(undefined);
    const found = {
      current: current ? undefined : CURRENT_REQUIRED,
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
    <SettingsCard id="password" title="Password">
      <form onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
        <Field kind="input" label="Current password" error={problems.current} required>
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
          label="New password"
          help={`At least ${MIN_PASSWORD_LENGTH} characters. Your other devices and connected assistants are signed out.`}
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
        <SaveRow busy={busy} result={result} savedText={PASSWORD_CHANGED} />
        <p className="text-sm">
          Don&apos;t know your password?{" "}
          <Link to={accountUrls.resetPassword()} className="link link-primary">
            Reset it by email
          </Link>
        </p>
      </form>
    </SettingsCard>
  );
}
