import type { PasskeyRow, usePasskeys } from "./usePasskeys";

import {
  dateTimeFormat,
  onlyPasskeySignsIn,
  passwordAloneSignsIn,
  passwordRefused,
} from "@caretook/data/domain";
import { accountSettings, auth, common } from "@caretook/data/i18n";
import { Fingerprint, KeyRound } from "lucide-react";
import { useState } from "react";
import { SettingsCard } from "~/components/settings";
import { Button, ConfirmDialog, EmptyState, List, ListRow, Message } from "~/components/ui";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";

/**
 * A few authenticators' names by their model's id (AAGUID), from the
 * community list (github.com/passkeydeveloper/passkey-authenticator-aaguids),
 * as the plugin's `getAuthenticatorName` has them (its module is server-side).
 * Most phones report all zeros: those passkeys are just "Passkey".
 */
const AUTHENTICATORS: Readonly<Record<string, string>> = {
  "ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4": "Google Password Manager",
  "fbfc3007-154e-4ecc-8c0b-6e020557d7bd": "Apple Passwords",
  "dd4ec289-e01d-41c9-bb89-70fa845d4bf2": "iCloud Keychain (Managed)",
  "08987058-cadc-4b81-b6e1-30de50dcbe96": "Windows Hello",
  "9ddd1817-af5a-4672-a2b9-3e3dd95000a9": "Windows Hello",
  "6028b017-b1d4-4c02-b4b3-afcdafc96bb2": "Windows Hello",
  "bada5566-a7aa-401f-bd96-45619a55120d": "1Password",
  "d548826e-79b4-db40-a3d8-11116f7e8349": "Bitwarden",
  "531126d6-e717-415c-9320-3d9aa6981239": "Dashlane",
  "53414d53-554e-4700-0000-000000000000": "Samsung Pass",
};

/** What signs this account in, or null while its passkeys aren't known. */
const signInLine = (facts: {
  hasPasskey: boolean | undefined;
  twoFactorEnabled: boolean;
  passkeyOnly: boolean;
}) => {
  if (facts.hasPasskey === undefined) return null;
  if (onlyPasskeySignsIn(facts)) return "passkeys.onlyPasskey";
  if (passwordRefused(facts)) return "passkeys.signsIn";
  if (facts.hasPasskey) return "passkeys.signsInWithCode";
  return null;
};

/**
 * Account settings' passkeys: what signs this account in with or without one,
 * each passkey by its authenticator's name (most
 * read "Passkey") and the day it was added, with the time where two would
 * read the same (B-4753), Add a passkey (this device's
 * Face ID, Touch ID or screen lock, or another it offers), and Remove behind
 * a confirm, as removing a device is: the row is gone from the server, and
 * the device can't add the same one back. Adding or removing emails the
 * account (the server's). Staff with none are told /admin needs one (B-3116;
 * by role alone, from the session). Needs a connection.
 */
export function PasskeysCard({
  passkeys,
  twoFactorEnabled,
  staff = false,
}: {
  passkeys: ReturnType<typeof usePasskeys>;
  twoFactorEnabled: boolean;
  staff?: boolean;
}) {
  const t = useText(accountSettings);
  const authText = useText(auth);
  const c = useText(common);
  const format = useFormat();
  const { rows, hasPasskey, passkeyOnly, busy, error, notice, add, remove } = passkeys;
  const [removing, setRemoving] = useState<PasskeyRow | null>(null);
  const line = signInLine({ hasPasskey, twoFactorEnabled, passkeyOnly });
  // Before the first: what adding it changes. With two-factor on, the password alone doesn't sign in now either.
  const changes =
    hasPasskey === false && (passkeyOnly || passwordAloneSignsIn({ hasPasskey, twoFactorEnabled }));
  // What removing the last one brings back: every other way in, or the password, on its own only without two-factor.
  const lastOne =
    hasPasskey &&
    rows?.length === 1 &&
    (passkeyOnly || passwordAloneSignsIn({ hasPasskey: false, twoFactorEnabled }));
  const removeLast = passkeyOnly ? "passkeys.removeLastOnly" : "passkeys.removeLast";

  const nameOf = (row: PasskeyRow) =>
    row.name?.trim() || AUTHENTICATORS[row.aaguid?.trim().toLowerCase() ?? ""] || t("passkeys.fallbackName");
  /** The day inside a sentence: "today", "Saturday, March 14". */
  const dayOf = (row: PasskeyRow) => {
    const day = format.day(row.createdAt);
    return day === c("time.today") || day === c("time.yesterday") ? day.toLocaleLowerCase() : day;
  };
  const addedOn = (row: PasskeyRow) => {
    const date = dayOf(row);
    const alike = (rows ?? []).filter(
      (r) => r.id !== row.id && nameOf(r) === nameOf(row) && dayOf(r) === date,
    );
    if (!alike.length) return date;
    const minute = format.time(row.createdAt);
    if (!alike.some((r) => format.time(r.createdAt) === minute))
      return t("passkeys.dateTime", { date, time: minute });
    // Two of one minute say their seconds too, and two of one second a number, the first added first: the wrong
    // one is never removed for want of a mark.
    const seconds = dateTimeFormat(format.locale, { timeStyle: "medium" });
    const time = seconds.format(new Date(row.createdAt));
    const same = [row, ...alike]
      .filter((r) => seconds.format(new Date(r.createdAt)) === time)
      .sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt) || (a.id < b.id ? -1 : 1));
    const said = t("passkeys.dateTime", { date, time });
    return same.length > 1 ? `${said} (${same.indexOf(row) + 1})` : said;
  };
  const removeMessage = (row: PasskeyRow) =>
    [
      t("passkeys.removeWhich", { name: nameOf(row), date: addedOn(row) }),
      t("passkeys.removeMessage"),
      ...(lastOne ? [t(removeLast)] : []),
    ].join(" ");

  return (
    <SettingsCard id="passkeys" title={t("passkeys.title")}>
      <div className="space-y-4" data-passkeys="">
        <p>{t("passkeys.intro")}</p>
        {line && <p>{t(line)}</p>}
        {changes && (
          <p>{authText(passkeyOnly ? "passkeyOffer.onlyPasskey" : "passkeyOffer.stopsPassword")}</p>
        )}
        {rows === null && !error && <Message>{t("passkeys.loading")}</Message>}
        {rows && rows.length === 0 && <EmptyState>{t("passkeys.none")}</EmptyState>}
        {staff && rows?.length === 0 && <Message tone="warning">{t("passkeys.staffNeeded")}</Message>}
        {rows && rows.length > 0 && (
          <List>
            {rows.map((row) => {
              const name = nameOf(row);
              const date = addedOn(row);
              return (
                <ListRow
                  key={row.id}
                  data-passkey={row.id}
                  trailing={
                    <Button
                      size="sm"
                      disabled={busy !== null}
                      aria-label={t("passkeys.removeLabel", { name, date })}
                      onClick={() => setRemoving(row)}
                    >
                      {t("passkeys.remove")}
                    </Button>
                  }
                >
                  <div className="flex items-center gap-3">
                    <KeyRound aria-hidden="true" className="text-muted size-5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{name}</p>
                      <p className="text-muted text-sm">{t("passkeys.added", { date })}</p>
                    </div>
                  </div>
                </ListRow>
              );
            })}
          </List>
        )}
        <Button
          icon={Fingerprint}
          busy={busy === "adding"}
          busyLabel={t("passkeys.adding")}
          disabled={busy !== null}
          onClick={() => void add()}
        >
          {t("passkeys.add")}
        </Button>
        <Message>{busy === "removing" ? t("passkeys.removing") : (notice ?? "")}</Message>
        <Message tone="error">{error}</Message>
      </div>
      <ConfirmDialog
        open={!!removing}
        title={t("passkeys.removeTitle")}
        message={removing ? removeMessage(removing) : ""}
        confirmLabel={t("passkeys.remove")}
        onConfirm={() => {
          if (removing) void remove(removing);
          setRemoving(null);
        }}
        onClose={() => setRemoving(null)}
      />
    </SettingsCard>
  );
}
