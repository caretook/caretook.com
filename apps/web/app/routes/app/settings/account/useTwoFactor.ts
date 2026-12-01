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
import { NO_PASSWORD_YET } from "./PasswordCard";

/** A password that doesn't match. */
export const WRONG_PASSWORD = "That's not your password.";

/** An empty password. */
export const PASSWORD_REQUIRED = "Enter your password.";

/** A setup code the server doesn't take. */
export const WRONG_CODE = "That code didn't work. Type the code the app shows now.";

/** A setup code that isn't 6 digits. */
export const CODE_REQUIRED = "Enter the 6-digit code from your authenticator app.";

/** What turning it off says once it's done. */
export const TURNED_OFF = "Two-factor sign-in is off.";

/** What a step behind the password is for. */
export type PasswordAction = "enable" | "codes" | "disable";

/** Where the card is: off or on, a password asked for, setup, or backup codes shown once. */
export type TwoFactorStep =
  | { kind: "off" | "on" }
  | { kind: "password"; action: PasswordAction }
  | { kind: "setup"; uri: string; key: string; backupCodes: string[] }
  | { kind: "codes"; backupCodes: string[] };

type Refusal = { status?: number; code?: string; message?: string };

/** Better Auth's refusal of a two-factor request, as the card says it. */
const failure = (error: Refusal) => {
  if (error.code === "INVALID_PASSWORD") return WRONG_PASSWORD;
  if (error.code === "CREDENTIAL_ACCOUNT_NOT_FOUND") return NO_PASSWORD_YET;
  if (error.code === "INVALID_CODE") return WRONG_CODE;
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
 * once. Verifying needs no password, so it names the user. One request at a time: a second submit while one is out is ignored.
 */
export function useTwoFactor(userId: string, enabled: boolean) {
  const [step, setStep] = useState<TwoFactorStep>({ kind: enabled ? "on" : "off" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const oneAtATime = useOnce();

  const go = (next: TwoFactorStep) => {
    setError(undefined);
    setNotice(undefined);
    setStep(next);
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
      go({ kind: "off" });
      setNotice(TURNED_OFF);
      updateSessionUser({ twoFactorEnabled: false });
      await checkSessionNow(userId);
    });

  const verify = (code: string, backupCodes: string[]) => {
    if (!isCodeShaped(code)) return void setError(CODE_REQUIRED);
    return once(async () => {
      const { error } = await authClient.twoFactor
        .verifyTotp({ code: normalizeCode(code), fetchOptions: forUser(userId) })
        .catch(unreached);
      if (error) return setError(failure(error));
      go({ kind: "codes", backupCodes });
      updateSessionUser({ twoFactorEnabled: true });
      await checkSessionNow(userId);
    });
  };

  const submitPassword = (action: PasswordAction, password: string) => {
    if (!password) return void setError(PASSWORD_REQUIRED);
    const request = { enable, codes: newCodes, disable }[action];
    return request(password);
  };

  return { step, busy, error, notice, go, submitPassword, verify };
}
