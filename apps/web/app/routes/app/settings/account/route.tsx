import type { Route } from "./+types/route";

import { accountSettings, settings } from "@caretook/data/i18n";
import { LogOut } from "lucide-react";
import { useSignOut } from "~/components/shell";
import { SettingsCard, SettingsPage } from "~/components/settings";
import { Button } from "~/components/ui";
import { sessionContext } from "~/lib/auth/session";
import { useText } from "~/lib/i18n/useText";
import { settingsMeta } from "../settingsTitle";
import { AvatarCard } from "./AvatarCard";
import { EmailCard } from "./EmailCard";
import { NameCard } from "./NameCard";

// `/app/settings/account`, Account's Profile tab: your avatar and name, your email and changing it, and Sign out
// (`useSignOut`, the account menu's own: it asks first when changes wait). Shared by web + native.

export const meta = () => settingsMeta("account");

export function clientLoader({ context }: Route.ClientLoaderArgs) {
  const { user } = context.get(sessionContext);
  return { userId: user.id, name: user.name, email: user.email };
}

export default function ProfileSettings({ loaderData }: Route.ComponentProps) {
  const { userId, name, email } = loaderData;
  const t = useText(accountSettings);
  const ts = useText(settings);
  const signOut = useSignOut(userId);
  return (
    // Another user is another page: nothing typed or loaded for the last one is left in it.
    <SettingsPage key={userId} tabbed title={ts("accountTabs.account")}>
      <AvatarCard userId={userId} name={name} email={email} />
      <NameCard userId={userId} name={name} />
      <EmailCard userId={userId} email={email} />
      <SettingsCard id="sign-out">
        <Button icon={LogOut} onClick={signOut.start}>
          {t("signOut")}
        </Button>
        {signOut.dialog}
      </SettingsCard>
    </SettingsPage>
  );
}
