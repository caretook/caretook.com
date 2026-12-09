import type { ConditionProviders as Providers } from "~/lib/profiles/conditionProviders.sync";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { labelWords, shellText } from "@caretook/data/i18n";
import { conditionField } from "@caretook/data/labels/conditions";
import { Link } from "react-router";
import { LINK } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";

/** A provider's name: a link to their page, or greyed "Removed provider" text once deleted. */
function ProviderName({ groupId, provider }: { groupId: string; provider: LocalProvider }) {
  const t = useText(shellText);
  if (provider.deletedAt)
    return (
      <span className="text-faint" data-condition-provider={provider.id} data-removed="">
        {t("removedProvider")}
      </span>
    );
  return (
    <Link
      to={appUrls.provider(groupId, provider.id)}
      className={`${LINK} font-medium`}
      data-condition-provider={provider.id}
    >
      {provider.name}
    </Link>
  );
}

/**
 * Who diagnosed a condition and who manages it, each
 * opening the provider's page; a deleted provider stays, greyed
 * "Removed provider" and not a link. Each line is left out when nobody is named.
 */
export function ConditionProviders({ groupId, providers }: { groupId: string; providers: Providers }) {
  const words = useWords();
  const { diagnosedBy, managers } = providers;
  if (!diagnosedBy && !managers.length) return null;
  return (
    <dl className="grid grid-cols-2 gap-3" data-condition-providers="">
      {diagnosedBy && (
        <div data-condition-line="diagnosedBy">
          <dt className="text-muted text-sm">{labelWords({ conditionField }, "diagnosedBy", words)}</dt>
          <dd>
            <ProviderName groupId={groupId} provider={diagnosedBy} />
          </dd>
        </div>
      )}
      {managers.length > 0 && (
        <div data-condition-line="managedBy">
          <dt className="text-muted text-sm">{labelWords({ conditionField }, "managedBy", words)}</dt>
          <dd>
            <ul className="space-y-0.5">
              {managers.map((m) => (
                <li key={m.id}>
                  <ProviderName groupId={groupId} provider={m} />
                </li>
              ))}
            </ul>
          </dd>
        </div>
      )}
    </dl>
  );
}
