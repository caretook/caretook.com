import type { Route } from "./+types/route";

import { accountSettings, consents, settings } from "@caretook/data/i18n";
import { ExternalLink } from "lucide-react";
import { StorageUsage } from "~/components/documents/StorageUsage";
import { ExportCard } from "~/components/export";
import { SettingsCard, SettingsPage } from "~/components/settings";
import { LINK } from "~/components/ui";
import { legalLinks } from "~/lib/auth/legalLinks";
import { sessionContext } from "~/lib/auth/session";
import { useText } from "~/lib/i18n/useText";
import { DeleteAccountCard } from "../account/DeleteAccountCard";
import { settingsMeta } from "../settingsTitle";

// `/app/settings/data`, Account's Data tab: the download of your data, your storage, the legal pages, and deleting
// the account. Shared by web + native.

export const meta = () => settingsMeta("data");

export function clientLoader({ context }: Route.ClientLoaderArgs) {
  const { user } = context.get(sessionContext);
  return { userId: user.id, email: user.email };
}

export default function DataSettings({ loaderData }: Route.ComponentProps) {
  const { userId, email } = loaderData;
  const t = useText(accountSettings);
  const ts = useText(settings);
  const tc = useText(consents);
  return (
    // Another user is another page: nothing typed or loaded for the last one is left in it.
    <SettingsPage key={userId} tabbed title={ts("accountTabs.data")}>
      <ExportCard scope="person" userId={userId} />
      <StorageUsage scope="person" />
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
        {/* What the lists of medicine and supplement names ask to be said of them. */}
        <div className="text-muted mt-2 max-w-prose space-y-2 text-sm">
          <p>{t("legal.medicineNames")}</p>
          <p>{t("legal.listsAge")}</p>
        </div>
      </SettingsCard>
      <DeleteAccountCard userId={userId} email={email} />
    </SettingsPage>
  );
}
