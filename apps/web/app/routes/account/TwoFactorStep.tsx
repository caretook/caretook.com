import type { FormEvent } from "react";

import { useState } from "react";
import { Form, Link } from "react-router";
import { Button, Field, LINK } from "~/components/ui/plain";
import { accountUrls } from "~/lib/auth/accountUrls";
import { ErrorMessage } from "./AuthCard";

/** What the second step asks for, above its code box. */
export const TWO_FACTOR_ASK =
  "Your account asks for a second step. Type the 6-digit code from your authenticator app.";

/** What the step asks for instead, with a backup code. */
export const BACKUP_CODE_ASK =
  "Type one of the backup codes you saved when you turned on two-factor sign-in.";

/** The two ways to finish: the authenticator's code, or a backup code. */
export type TwoFactorIntent = "two-factor-totp" | "two-factor-backup";

/**
 * Sign-in's second step, for an account with two-factor on: one code box for
 * the authenticator's code, and a switch to a backup code instead. The route's
 * action finishes the sign-in. An error shows only under the way it was for.
 */
export function TwoFactorStep({
  redirectTo,
  error,
  busy,
  onSubmit,
}: {
  redirectTo: string;
  /** The last try's failure, and which way it was. */
  error?: { intent: TwoFactorIntent; message: string };
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [intent, setIntent] = useState<TwoFactorIntent>(error?.intent ?? "two-factor-totp");
  const backup = intent === "two-factor-backup";
  return (
    <div className="space-y-3" data-two-factor-step={backup ? "backup" : "totp"}>
      <p>{backup ? BACKUP_CODE_ASK : TWO_FACTOR_ASK}</p>
      {/* A new key per way, so each starts with an empty box. */}
      <Form key={intent} method="post" onSubmit={onSubmit} className="space-y-1">
        <input type="hidden" name="intent" value={intent} />
        <input type="hidden" name="redirectTo" value={redirectTo} />
        <Field kind="input" label={backup ? "Backup code" : "Authenticator code"} required>
          {(control) =>
            backup ? (
              <input
                {...control}
                className={`${control.className} font-mono`}
                name="code"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                // The code is the one thing to type next.
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus
                required
              />
            ) : (
              <input
                {...control}
                className={`${control.className} text-center font-mono text-2xl tracking-[0.4em]`}
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\s*(\d\s*){6}"
                maxLength={11}
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus
                required
              />
            )
          }
        </Field>
        {error?.intent === intent && <ErrorMessage>{error.message}</ErrorMessage>}
        <Button type="submit" variant="primary" block className="mt-2" busy={busy} busyLabel="Signing in…">
          Sign in
        </Button>
      </Form>
      <div className="flex flex-col items-center gap-1 text-sm">
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => setIntent(backup ? "two-factor-totp" : "two-factor-backup")}
        >
          {backup ? "Use the authenticator app" : "Use a backup code"}
        </Button>
        <Link to={accountUrls.signIn("password", redirectTo)} className={LINK}>
          Start over
        </Link>
      </div>
    </div>
  );
}
