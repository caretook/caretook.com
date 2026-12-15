import type { FormEvent } from "react";

import { auth } from "@caretook/data/i18n";
import { useState } from "react";
import { Form, Link } from "react-router";
import { Button, Field, LINK } from "~/components/ui/plain";
import { accountUrls } from "~/lib/auth/accountUrls";
import { useText } from "~/lib/i18n/useText";
import { ErrorMessage } from "./AuthCard";

/** What the second step asks for, above its code box: the English text. */
export const TWO_FACTOR_ASK = auth.text.twoFactor.ask;

/** What the step asks for instead, with a backup code. */
export const BACKUP_CODE_ASK = auth.text.twoFactor.askBackup;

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
  const t = useText(auth);
  const [intent, setIntent] = useState<TwoFactorIntent>(error?.intent ?? "two-factor-totp");
  const backup = intent === "two-factor-backup";
  return (
    <div className="space-y-3" data-two-factor-step={backup ? "backup" : "totp"}>
      <p>{backup ? t("twoFactor.askBackup") : t("twoFactor.ask")}</p>
      {/* A new key per way, so each starts with an empty box. */}
      <Form key={intent} method="post" onSubmit={onSubmit} className="space-y-1">
        <input type="hidden" name="intent" value={intent} />
        <input type="hidden" name="redirectTo" value={redirectTo} />
        <Field kind="input" label={backup ? t("twoFactor.backupCode") : t("twoFactor.code")} required>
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
      </Form>
      <div className="flex flex-col items-center gap-1 text-sm">
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => setIntent(backup ? "two-factor-totp" : "two-factor-backup")}
        >
          {backup ? t("twoFactor.useApp") : t("twoFactor.useBackup")}
        </Button>
        <Link to={accountUrls.signIn("password", redirectTo)} className={LINK}>
          {t("twoFactor.startOver")}
        </Link>
      </div>
    </div>
  );
}
