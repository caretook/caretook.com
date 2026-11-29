import type { FormEvent, ReactNode } from "react";
import type { PasswordAction, TwoFactorStep } from "./useTwoFactor";

import { KeyRound, ShieldCheck, ShieldOff } from "lucide-react";
import { useState } from "react";
import { SettingsCard } from "~/components/settings";
import { Button, Field, FormFooter, Message } from "~/components/ui";
import { useTwoFactor } from "./useTwoFactor";

/** What the card says while two-factor sign-in is off. */
export const TWO_FACTOR_OFF =
  "Turn it on to ask for a code from an authenticator app each time you sign in, so your password alone can't open your account.";

/** What the card says while it's on. */
export const TWO_FACTOR_ON = "On. Signing in asks for the 6-digit code from your authenticator app.";

/** What the backup codes are for, said once with them. */
export const BACKUP_CODES_HELP =
  "Keep these backup codes somewhere safe. Each one signs you in once if you lose your phone. They won't be shown again.";

/** Each password step's submit button. */
const PASSWORD_SUBMIT: Record<PasswordAction, string> = {
  enable: "Continue",
  codes: "Make new codes",
  disable: "Turn off",
};

/**
 * Two-factor sign-in: an authenticator app's code after the password or the
 * email. Off, "Turn on" asks for the password, then shows the setup key, a
 * link that opens the app and a code box; a right code turns it on and shows
 * the 10 backup codes once, as selectable text. On, new backup codes and
 * turning it off each ask for the password. Needs a connection.
 */
export function TwoFactorCard({ userId, enabled }: { userId: string; enabled: boolean }) {
  const twoFactor = useTwoFactor(userId, enabled);
  const { step, busy, error, notice, go } = twoFactor;
  const status = <Message tone="error">{error}</Message>;
  return (
    <SettingsCard id="two-factor" title="Two-factor sign-in">
      <div data-two-factor={step.kind} className="space-y-4">
        {step.kind === "off" && (
          <>
            <p>{TWO_FACTOR_OFF}</p>
            <Button icon={ShieldCheck} onClick={() => go({ kind: "password", action: "enable" })}>
              Turn on
            </Button>
            <Message tone="success">{notice}</Message>
          </>
        )}
        {step.kind === "on" && (
          <>
            <p>{TWO_FACTOR_ON}</p>
            <div className="flex flex-wrap gap-2">
              <Button icon={KeyRound} onClick={() => go({ kind: "password", action: "codes" })}>
                New backup codes
              </Button>
              <Button icon={ShieldOff} onClick={() => go({ kind: "password", action: "disable" })}>
                Turn off
              </Button>
            </div>
          </>
        )}
        {step.kind === "password" && (
          <PasswordStep
            action={step.action}
            busy={busy}
            status={status}
            onCancel={() => go({ kind: step.action === "enable" ? "off" : "on" })}
            onSubmit={(password) => void twoFactor.submitPassword(step.action, password)}
          />
        )}
        {step.kind === "setup" && (
          <SetupStep
            step={step}
            busy={busy}
            status={status}
            onCancel={() => go({ kind: "off" })}
            onSubmit={(code) => void twoFactor.verify(code, step.backupCodes)}
          />
        )}
        {step.kind === "codes" && (
          <>
            <p>{BACKUP_CODES_HELP}</p>
            <ol data-backup-codes="" className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono select-text">
              {step.backupCodes.map((code) => (
                <li key={code}>{code}</li>
              ))}
            </ol>
            <Button variant="primary" onClick={() => go({ kind: "on" })}>
              Done
            </Button>
          </>
        )}
      </div>
    </SettingsCard>
  );
}

/** One password box, its submit, Cancel and what went wrong. */
function PasswordStep({
  action,
  busy,
  status,
  onCancel,
  onSubmit,
}: {
  action: PasswordAction;
  busy: boolean;
  status: ReactNode;
  onCancel: () => void;
  onSubmit: (password: string) => void;
}) {
  const [password, setPassword] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(password);
  };
  return (
    <form onSubmit={submit} noValidate>
      <Field kind="input" label="Your password" required>
        {(control) => (
          <input
            {...control}
            type="password"
            name="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        )}
      </Field>
      <FormFooter
        align="start"
        submitLabel={PASSWORD_SUBMIT[action]}
        danger={action === "disable"}
        busy={busy}
        cancel={{ label: "Cancel", onCancel }}
        status={status}
      />
    </form>
  );
}

/** The setup key, the link that opens the app, and the code box that turns it on. */
function SetupStep({
  step,
  busy,
  status,
  onCancel,
  onSubmit,
}: {
  step: Extract<TwoFactorStep, { kind: "setup" }>;
  busy: boolean;
  status: ReactNode;
  onCancel: () => void;
  onSubmit: (code: string) => void;
}) {
  const [code, setCode] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(code);
  };
  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <p>
        Add Caretook to your authenticator app: on this phone,{" "}
        <a href={step.uri} data-otpauth="" className="link link-primary">
          open it in your authenticator app
        </a>
        ; on another device, type this setup key.
      </p>
      <p data-setup-key="" className="bg-base-200 rounded-box px-3 py-2 font-mono break-all select-all">
        {step.key}
      </p>
      <Field kind="input" label="The 6-digit code from the app" required>
        {(control) => (
          <input
            {...control}
            name="code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
          />
        )}
      </Field>
      <FormFooter
        align="start"
        submitLabel="Turn on"
        busy={busy}
        cancel={{ label: "Cancel", onCancel }}
        status={status}
      />
    </form>
  );
}
