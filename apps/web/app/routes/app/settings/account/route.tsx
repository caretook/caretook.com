import type { Route } from "./+types/route";

import { ExternalLink, LogOut } from "lucide-react";
import { Form } from "react-router";
import { SettingsCard, SettingsPage } from "~/components/settings";
import { Button, LINK } from "~/components/ui";
import { legalLinks } from "~/lib/auth/legalLinks";
import { sessionContext } from "~/lib/auth/session";
import { AvatarCard } from "./AvatarCard";
import { DeleteAccountCard } from "./DeleteAccountCard";
import { EmailCard } from "./EmailCard";
import { ExportCard } from "./ExportCard";
import { NameCard } from "./NameCard";
import { PasswordCard } from "./PasswordCard";
import { TwoFactorCard } from "./TwoFactorCard";

// `/app/settings/account`: your avatar and name, the download of your data, your password, two-factor sign-in, your email
// and changing it, Sign out (POST to /sign-out, as the account menu does), the legal pages, and deleting the account.
// Shared by web + native.

export const meta = () => [{ title: "Account · Settings · Caretook" }];

export function clientLoader({ context }: Route.ClientLoaderArgs) {
  const { user } = context.get(sessionContext);
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    twoFactorEnabled: user.twoFactorEnabled === true,
  };
}

export default function AccountSettings({ loaderData }: Route.ComponentProps) {
  const { userId, name, email, twoFactorEnabled } = loaderData;
  return (
    // Another user is another page: nothing typed or loaded for the last one is left in it.
    <SettingsPage key={userId} title="Account">
      <AvatarCard userId={userId} name={name} email={email} />
      <NameCard userId={userId} name={name} />
      <ExportCard userId={userId} />
      <PasswordCard userId={userId} />
      <TwoFactorCard userId={userId} enabled={twoFactorEnabled} />
      <EmailCard userId={userId} email={email} />
      <SettingsCard id="sign-out">
        <Form method="post" action="/sign-out">
          <input type="hidden" name="userId" value={userId} />
          <Button type="submit" icon={LogOut}>
            Sign out
          </Button>
        </Form>
      </SettingsCard>
      <SettingsCard id="legal" title="Legal">
        <ul className="space-y-2">
          {legalLinks(import.meta.env.VITE_API_ORIGIN).map(({ label, href }) => (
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
