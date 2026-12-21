import type { Route } from "./+types/route";

import { isStaff } from "@caretook/data/schema";
import { accountSettings, consents, settings } from "@caretook/data/i18n";
import { ExternalLink, LogOut } from "lucide-react";
import { StorageUsage } from "~/components/documents/StorageUsage";
import { useSignOut } from "~/components/shell";
import { SettingsCard, SettingsPage } from "~/components/settings";
import { Button, LINK } from "~/components/ui";
import { legalLinks } from "~/lib/auth/legalLinks";
import { sessionContext } from "~/lib/auth/session";
import { useText } from "~/lib/i18n/useText";
import { settingsMeta } from "../settingsTitle";
import { AvatarCard } from "./AvatarCard";
import { DeleteAccountCard } from "./DeleteAccountCard";
import { EmailCard } from "./EmailCard";
import { ExportCard } from "~/components/export";
import { NameCard } from "./NameCard";
import { PasskeysCard } from "./PasskeysCard";
import { PasswordCard } from "./PasswordCard";
import { TwoFactorCard } from "./TwoFactorCard";

// `/app/settings/account`: your avatar and name, the download of your data, your password, two-factor sign-in, your passkeys, your email
// and changing it, Sign out (`useSignOut`, the account menu's own: it asks first when changes wait), the legal pages, and deleting the account.
// Shared by web + native.

export const meta = () => settingsMeta("account");

export function clientLoader({ context }: Route.ClientLoaderArgs) {
  const { user } = context.get(sessionContext);
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    twoFactorEnabled: user.twoFactorEnabled === true,
    staff: isStaff([user.role ?? ""]),
  };
}

export default function AccountSettings({ loaderData }: Route.ComponentProps) {
  const { userId, name, email, twoFactorEnabled, staff } = loaderData;
  const t = useText(accountSettings);
  const ts = useText(settings);
  const tc = useText(consents);
  const signOut = useSignOut(userId);
  return (
    // Another user is another page: nothing typed or loaded for the last one is left in it.
    <SettingsPage key={userId} title={ts("pages.account.label")}>
      <AvatarCard userId={userId} name={name} email={email} />
      <NameCard userId={userId} name={name} />
      <ExportCard scope="person" userId={userId} />
      <StorageUsage scope="person" />
      <PasswordCard userId={userId} />
      <TwoFactorCard userId={userId} enabled={twoFactorEnabled} />
      <PasskeysCard userId={userId} staff={staff} />
      <EmailCard userId={userId} email={email} />
      <SettingsCard id="sign-out">
        <Button icon={LogOut} onClick={signOut.start}>
          {t("signOut")}
        </Button>
        {signOut.dialog}
      </SettingsCard>
      <SettingsCard id="legal" title={t("legal.title")}>
        <ul className="space-y-2">
          {legalLinks(import.meta.env.VITE_API_ORIGIN, tc).map(({ label, href }) => (
            <li key={href}>
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className={`${LINK} inline-flex items-center gap-1`}
              >
                {label}
                <ExternalLink aria-hidden="true" className="size-3.5" />
              </a>
            </li>
          ))}
        </ul>
      </SettingsCard>
      <DeleteAccountCard userId={userId} email={email} />
    </SettingsPage>
  );
}
