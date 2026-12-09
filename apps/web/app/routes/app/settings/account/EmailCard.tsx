import type { FormEvent } from "react";
import type { ActionResult } from "~/lib/core/api";

import { accountSettings } from "@caretook/data/i18n";
import { useRef, useState } from "react";
import { SaveRow, SettingsCard } from "~/components/settings";
import { Field } from "~/components/ui";
import { authClient } from "~/lib/auth/auth-client";
import { forUser } from "~/lib/auth/forUser";
import { useText } from "~/lib/i18n/useText";
import { saveFailure } from "./saveFailure";

// The English words of what the card says, which the tests read; the card says them in the language in use.

/** What a save says: nothing changes until the links in both inboxes are opened. */
export const EMAIL_CHANGE_ASKED = accountSettings.text.email.asked;

/** The address the account already has. */
export const SAME_EMAIL = accountSettings.text.email.same;

/** An empty address, or one that isn't an email. */
export const EMAIL_REQUIRED = accountSettings.text.email.required;

/**
 * Your email, and asking to change it. Saving only asks: the address changes
 * once the current inbox approves and the new one confirms. The answer is the
 * same for an address another account has, so it says nothing about who's here.
 * The call names the user, so it's refused once the session is someone else's.
 */
export function EmailCard({ userId, email }: { userId: string; email: string }) {
  const t = useText(accountSettings);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ActionResult>();
  const [problem, setProblem] = useState<string>();
  const input = useRef<HTMLInputElement>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setResult(undefined);
    const newEmail = value.trim();
    const found =
      newEmail.toLowerCase() === email.toLowerCase()
        ? t("email.same")
        : newEmail && input.current?.checkValidity()
          ? undefined
          : t("email.required");
    setProblem(found);
    if (found) return;
    setBusy(true);
    try {
      const { error } = await authClient.changeEmail({ newEmail, fetchOptions: forUser(userId) });
      if (error?.code === "VALIDATION_ERROR") setProblem(t("email.required"));
      else if (error) setResult(saveFailure(error));
      else {
        setValue("");
        setResult({ ok: true });
      }
    } catch (e) {
      setResult(saveFailure(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsCard id="email" title={t("email.title")}>
      <form onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          <dt className="text-muted">{t("email.current")}</dt>
          <dd data-field="email" className="break-all">
            {email}
          </dd>
        </dl>
        <Field kind="input" label={t("email.new")} error={problem} required>
          {(control) => (
            <input
              {...control}
              ref={input}
              type="email"
              name="newEmail"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setProblem(undefined);
                setResult(undefined);
              }}
              autoComplete="email"
            />
          )}
        </Field>
        <SaveRow busy={busy} result={result} savedText={t("email.asked")} />
      </form>
    </SettingsCard>
  );
}
