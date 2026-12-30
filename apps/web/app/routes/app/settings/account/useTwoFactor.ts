import { accountSettings } from "@caretook/data/i18n";
import { useState } from "react";
import { authClient } from "~/lib/auth/auth-client";
import {
  authMessages,
  isCodeShaped,
  normalizeCode,
  requestFailure,
  unreached,
} from "~/lib/auth/authMessages";
import { forUser } from "~/lib/auth/forUser";
import { checkSessionNow, updateSessionUser } from "~/lib/auth/session";
import { useOnce } from "~/lib/auth/useOnce";
import { textOf } from "~/lib/i18n/text";

// The English words of what the card says, which the tests read; the card says them in the language in use.

/** A password that doesn't match. */
export const WRONG_PASSWORD = accountSettings.text.twoFactor.wrongPassword;

/** A setup code the server doesn't take. */
export const WRONG_CODE = accountSettings.text.twoFactor.wrongCode;

/** A setup code that isn't 6 digits. */
export const CODE_REQUIRED = accountSettings.text.twoFactor.codeRequired;

/** What turning it off says once it's done. */
export const TURNED_OFF = accountSettings.text.twoFactor.turnedOff;

/** What a step behind the password is for. */
export type PasswordAction = "enable" | "codes" | "disable";

/** Where the card is: off or on, a password asked for, setup, or backup codes shown once. */
export type TwoFactorStep = { kind: "off" | "on" } | OpenStep;

/** A step begun from there; none is where it rests, off or on. */
type OpenStep =
  | { kind: "password"; action: PasswordAction }
  | { kind: "setup"; uri: string; key: string; backupCodes: string[] }
  | { kind: "codes"; backupCodes: string[] };

type Refusal = { status?: number; code?: string; message?: string };

/** Better Auth's refusal of a two-factor request, as the card says it. */
const failure = (error: Refusal) => {
  const t = textOf(accountSettings);
  if (error.code === "INVALID_PASSWORD") return t("twoFactor.wrongPassword");
  if (error.code === "CREDENTIAL_ACCOUNT_NOT_FOUND") return t("password.none");
  if (error.code === "INVALID_CODE") return t("twoFactor.wrongCode");
  return requestFailure(error) ?? authMessages.failed;
};

/** The setup key: the `otpauth://` link's secret, for typing into an app on another device. */
export const setupKey = (uri: string) => new URL(uri).searchParams.get("secret") ?? "";

/**
 * The two-factor card's state and requests. Turning it on asks for the
 * password, then holds the enable answer's link and backup codes until a code
 * from the app verifies (only then is it on); new backup codes and turning it
 * off each ask for the password too. Verifying and turning off replace this
 * device's session, so the known user is updated and the session checked at
 * once. `on` is the one answer to whether it's on, for the page's other cards
 * too. Verifying needs no password, so it names the user. One request at a time: a second submit while one is out is ignored.
 */
export function useTwoFactor(userId: string, enabled: boolean) {
  const [on, setOn] = useState(enabled);
  // The session's own answer, when it changes, wins (another tab or device).
  const [told, setTold] = useState(enabled);
  if (told !== enabled) {
    setTold(enabled);
    setOn(enabled);
  }
  const [open, setOpen] = useState<OpenStep | null>(null);
  const step: TwoFactorStep = open ?? { kind: on ? "on" : "off" };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const oneAtATime = useOnce();

  /** To a step, or back to rest (null). */
  const go = (next: OpenStep | null) => {
    setError(undefined);
    setNotice(undefined);
    setOpen(next);
  };

  const once = (request: () => Promise<void>) =>
    oneAtATime(async () => {
      setBusy(true);
      setError(undefined);
      try {
        await request();
      } finally {
        setBusy(false);
      }
    });

  const enable = (password: string) =>
    once(async () => {
      const { data, error } = await authClient.twoFactor.enable({ password }).catch(unreached);
      if (error || !data || !("totpURI" in data) || !data.totpURI) return setError(failure(error ?? {}));
      go({
        kind: "setup",
        uri: data.totpURI,
        key: setupKey(data.totpURI),
        backupCodes: data.backupCodes ?? [],
      });
    });

  const newCodes = (password: string) =>
    once(async () => {
      const { data, error } = await authClient.twoFactor.generateBackupCodes({ password }).catch(unreached);
      if (error || !data) return setError(failure(error ?? {}));
      go({ kind: "codes", backupCodes: data.backupCodes });
    });

  const disable = (password: string) =>
    once(async () => {
      const { error } = await authClient.twoFactor.disable({ password }).catch(unreached);
      if (error) return setError(failure(error));
      setOn(false);
      go(null);
      setNotice(textOf(accountSettings)("twoFactor.turnedOff"));
      updateSessionUser({ twoFactorEnabled: false });
      await checkSessionNow(userId);
    });

  const verify = (code: string, backupCodes: string[]) => {
    if (!isCodeShaped(code)) return void setError(textOf(accountSettings)("twoFactor.codeRequired"));
    return once(async () => {
      const { error } = await authClient.twoFactor
        .verifyTotp({ code: normalizeCode(code), fetchOptions: forUser(userId) })
        .catch(unreached);
      if (error) return setError(failure(error));
      setOn(true);
      go({ kind: "codes", backupCodes });
      updateSessionUser({ twoFactorEnabled: true });
      await checkSessionNow(userId);
    });
  };

  const submitPassword = (action: PasswordAction, password: string) => {
    if (!password) return void setError(textOf(accountSettings)("twoFactor.passwordRequired"));
    const request = { enable, codes: newCodes, disable }[action];
    return request(password);
  };

  return { on, step, busy, error, notice, go, submitPassword, verify };
}
