import type { Route } from "./+types/route";

import { isStaff } from "@caretook/data/schema";
import { settings } from "@caretook/data/i18n";
import { SettingsPage } from "~/components/settings";
import { sessionContext } from "~/lib/auth/session";
import { useText } from "~/lib/i18n/useText";
import { PasskeysCard } from "../account/PasskeysCard";
import { PasswordCard } from "../account/PasswordCard";
import { TwoFactorCard } from "../account/TwoFactorCard";
import { settingsMeta } from "../settingsTitle";

// `/app/settings/sign-in`, Account's Sign-in tab: your password, two-factor sign-in and your passkeys. The security
// emails, the two-factor notice and /admin's door link here. Shared by web + native.

export const meta = () => settingsMeta("sign-in");

export function clientLoader({ context }: Route.ClientLoaderArgs) {
  const { user } = context.get(sessionContext);
  return {
    userId: user.id,
    twoFactorEnabled: user.twoFactorEnabled === true,
    staff: isStaff([user.role ?? ""]),
  };
}

export default function SignInSettings({ loaderData }: Route.ComponentProps) {
  const { userId, twoFactorEnabled, staff } = loaderData;
  const t = useText(settings);
  return (
    // Another user is another page: nothing typed or loaded for the last one is left in it.
    <SettingsPage key={userId} tabbed title={t("accountTabs.sign-in")}>
      <PasswordCard userId={userId} />
      <TwoFactorCard userId={userId} enabled={twoFactorEnabled} />
      <PasskeysCard userId={userId} staff={staff} />
    </SettingsPage>
  );
}
