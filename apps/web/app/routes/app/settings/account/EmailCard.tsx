import type { FormEvent } from "react";
import type { ActionResult } from "~/lib/core/api";

import { useRef, useState } from "react";
import { SaveRow, SettingsCard } from "~/components/settings";
import { Field } from "~/components/ui";
import { authClient } from "~/lib/auth/auth-client";
import { forUser } from "~/lib/auth/forUser";
import { saveFailure } from "./saveFailure";

/** What a save says: nothing changes until the links in both inboxes are opened. */
export const EMAIL_CHANGE_ASKED =
  "Check the inbox of your current email for a link to approve the change. We'll then send one to the new address to finish.";

/** The address the account already has. */
export const SAME_EMAIL = "That's already your email.";

/** An empty address, or one that isn't an email. */
export const EMAIL_REQUIRED = "Enter your new email address.";

/**
 * Your email, and asking to change it. Saving only asks: the address changes
 * once the current inbox approves and the new one confirms. The answer is the
 * same for an address another account has, so it says nothing about who's here.
 * The call names the user, so it's refused once the session is someone else's.
 */
export function EmailCard({ userId, email }: { userId: string; email: string }) {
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
        ? SAME_EMAIL
        : newEmail && input.current?.checkValidity()
          ? undefined
          : EMAIL_REQUIRED;
    setProblem(found);
    if (found) return;
    setBusy(true);
    try {
      const { error } = await authClient.changeEmail({ newEmail, fetchOptions: forUser(userId) });
      if (error?.code === "VALIDATION_ERROR") setProblem(EMAIL_REQUIRED);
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
    <SettingsCard id="email" title="Email">
      <form onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          <dt className="text-muted">Current email</dt>
          <dd data-field="email" className="break-all">
            {email}
          </dd>
        </dl>
        <Field kind="input" label="New email" error={problem} required>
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
        <SaveRow busy={busy} result={result} savedText={EMAIL_CHANGE_ASKED} />
      </form>
    </SettingsCard>
  );
}
