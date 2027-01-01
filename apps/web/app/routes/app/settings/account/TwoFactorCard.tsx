import type { FormEvent, ReactNode } from "react";
import type { PasswordAction, TwoFactorStep, useTwoFactor } from "./useTwoFactor";

import { onlyPasskeySignsIn } from "@caretook/data/domain";
import { accountSettings } from "@caretook/data/i18n";
import { KeyRound, ShieldCheck, ShieldOff } from "lucide-react";
import { useState } from "react";
import { SettingsCard } from "~/components/settings";
import { Button, Field, FormFooter, LINK, Message } from "~/components/ui";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";
import { qrSrc, useQrSvg } from "~/lib/app-shell/useQrSvg";

// The English words of what the card says, which the tests read; the card says them in the language in use.

/** What the backup codes are for, said once with them. */
export const BACKUP_CODES_HELP = accountSettings.text.twoFactor.backupCodes;

/** The setup sentence's other way to add the key, only while there's a QR code to scan. */
export const SCAN_QR = "scan the QR code or ";

/** Each password step's submit button, by its key. */
const PASSWORD_SUBMIT = {
  enable: "twoFactor.continue",
  codes: "twoFactor.makeCodes",
  disable: "twoFactor.turnOff",
} as const satisfies Record<PasswordAction, string>;

/**
 * Two-factor sign-in: an authenticator app's code after the password or the
 * email. Off, "Turn on" asks for the password, then shows a QR code,
 * a link that opens the app, the setup key and a code box; a right code turns it on and shows
 * the 10 backup codes once, as selectable text. On, new backup codes and
 * turning it off each ask for the password. With a passkey on the account it
 * says so in its own words, a passkey asking for no code, and what the code and the
 * backup codes are for where nothing but a passkey signs in; what the code is for isn't said while that isn't known. Needs a connection.
 */
export function TwoFactorCard({
  twoFactor,
  hasPasskey,
  passkeyOnly = false,
}: {
  twoFactor: ReturnType<typeof useTwoFactor>;
  hasPasskey: boolean | undefined;
  passkeyOnly?: boolean;
}) {
  const t = useText(accountSettings);
  const { step, busy, error, notice, go } = twoFactor;
  const words = onlyPasskeySignsIn({ hasPasskey, passkeyOnly }) ? "OnlyPasskey" : hasPasskey ? "Passkey" : "";
  const known = hasPasskey !== undefined;
  // Unknown, they say nothing of what a code does: it could be wrong.
  const codesHelp = !known
    ? "backupCodesKeep"
    : words === "OnlyPasskey"
      ? "backupCodesOnlyPasskey"
      : "backupCodes";
  const status = <Message tone="error">{error}</Message>;
  return (
    <SettingsCard id="two-factor" title={t("twoFactor.title")}>
      <div data-two-factor={step.kind} className="space-y-4">
        {step.kind === "off" && (
          <>
            {known && <p>{t(`twoFactor.off${words}`)}</p>}
            <Button icon={ShieldCheck} onClick={() => go({ kind: "password", action: "enable" })}>
              {t("twoFactor.turnOn")}
            </Button>
            <Message tone="success">{notice}</Message>
          </>
        )}
        {step.kind === "on" && (
          <>
            {known && <p>{t(`twoFactor.on${words}`)}</p>}
            <div className="flex flex-wrap gap-2">
              <Button icon={KeyRound} onClick={() => go({ kind: "password", action: "codes" })}>
                {t("twoFactor.newCodes")}
              </Button>
              <Button icon={ShieldOff} onClick={() => go({ kind: "password", action: "disable" })}>
                {t("twoFactor.turnOff")}
              </Button>
            </div>
          </>
        )}
        {step.kind === "password" && (
          <PasswordStep
            action={step.action}
            note={
              words === "Passkey" && step.action === "disable" ? t("twoFactor.turnOffPasskey") : undefined
            }
            busy={busy}
            status={status}
            onCancel={() => go(null)}
            onSubmit={(password) => void twoFactor.submitPassword(step.action, password)}
          />
        )}
        {step.kind === "setup" && (
          <SetupStep
            step={step}
            busy={busy}
            status={status}
            onCancel={() => go(null)}
            onSubmit={(code) => void twoFactor.verify(code, step.backupCodes)}
          />
        )}
        {step.kind === "codes" && (
          <>
            <p>{t(`twoFactor.${codesHelp}`)}</p>
            <ol data-backup-codes="" className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono select-text">
              {step.backupCodes.map((code) => (
                <li key={code}>{code}</li>
              ))}
            </ol>
            {/* Outlined: the password card's Save, on screen with it, is the one solid. */}
            <Button variant="outlined" onClick={() => go(null)}>
              {t("twoFactor.done")}
            </Button>
          </>
        )}
      </div>
    </SettingsCard>
  );
}

/** What the step does first, if it needs saying; one password box, its submit, Cancel and what went wrong. */
function PasswordStep({
  action,
  note,
  busy,
  status,
  onCancel,
  onSubmit,
}: {
  action: PasswordAction;
  note?: string;
  busy: boolean;
  status: ReactNode;
  onCancel: () => void;
  onSubmit: (password: string) => void;
}) {
  const t = useText(accountSettings);
  const [password, setPassword] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(password);
  };
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {note && <p>{note}</p>}
      <Field kind="input" label={t("twoFactor.password")} required>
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
        submitLabel={t(PASSWORD_SUBMIT[action])}
        danger={action === "disable"}
        busy={busy}
        cancel={{ label: t("twoFactor.cancel"), onCancel }}
        status={status}
      />
    </form>
  );
}

/** The QR code's image: its place is kept while it loads, and nothing shows if it can't. */
function QrCode({ svg }: { svg: string | null | undefined }) {
  const t = useText(accountSettings);
  if (svg === null) return null;
  if (svg === undefined) return <div className="size-48" />;
  return (
    <img data-two-factor-qr="" src={qrSrc(svg)} alt={t("twoFactor.qrCode")} className="rounded-box size-48" />
  );
}

/** The QR code, the setup key, the link that opens the app, and the code box that turns it on. */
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
  const t = useText(accountSettings);
  const [code, setCode] = useState("");
  const svg = useQrSvg(step.uri);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(code);
  };
  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <QrCode svg={svg} />
      <p>
        <RichText
          of={accountSettings}
          k={svg !== null ? "twoFactor.setupWithQr" : "twoFactor.setupWithoutQr"}
          parts={{
            // eslint-disable-next-line jsx-a11y/anchor-has-content -- RichText puts the sentence's words inside.
            open: <a href={step.uri} data-otpauth="" className={LINK} />,
          }}
        />
      </p>
      <p data-setup-key="" className="bg-base-200 rounded-box px-3 py-2 font-mono break-all select-all">
        {step.key}
      </p>
      <Field kind="input" label={t("twoFactor.codeLabel")} required>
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
        submitLabel={t("twoFactor.turnOn")}
        busy={busy}
        cancel={{ label: t("twoFactor.cancel"), onCancel }}
        status={status}
      />
    </form>
  );
}
