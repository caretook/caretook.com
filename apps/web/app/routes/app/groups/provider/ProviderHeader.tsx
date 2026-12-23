import type { ReactNode } from "react";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { labelWords, providerParts, providerShell } from "@caretook/data/i18n";
import { providerType } from "@caretook/data/labels/providers";
import { ProviderTypeIcon } from "~/components/providers";
import { Badge, DetailHeader, STATUS_TONE } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { kindSet, saysRelationship } from "~/lib/providers/providerText";
import { useWords } from "~/lib/i18n/useWords";

/**
 * The provider's header (`DetailHeader`): its type's icon (Primary its
 * star), its name with a Past badge, and its kind (none when it isn't set) and specialty under them
 * (a relationship is one of the details).
 *
 * - `editors`: who is editing the notes now (avatars).
 * - `actions`: Edit and a ⋯ menu (`ProviderActions`), for writers.
 * - `tags`: its tags (`QuickTags`), under the details (chips for every role).
 */
export function ProviderHeader({
  provider,
  editors,
  actions,
  tags,
}: {
  provider: LocalProvider;
  editors?: ReactNode;
  actions?: ReactNode;
  tags?: ReactNode;
}) {
  const parts = useText(providerParts);
  const shell = useText(providerShell);
  const words = useWords();
  const past = provider.status === "past";
  return (
    <DetailHeader
      media={<ProviderTypeIcon type={provider.type} past={past} primary={provider.isPrimary} />}
      title={provider.name}
      titleProps={{ "data-provider-name": "" }}
      badges={
        // Primary is the icon's star (B-2510); the media region is hidden, so its word is here.
        provider.isPrimary && !past ? (
          <span className="sr-only" data-primary-word="">
            {parts("primary")}
          </span>
        ) : (
          past && <Badge tone={STATUS_TONE.past}>{shell("past")}</Badge>
        )
      }
      details={
        <>
          {[
            kindSet(provider.type) && labelWords({ providerType }, provider.type, words),
            !saysRelationship(provider.type) && provider.specialty,
          ]
            .filter(Boolean)
            .join(" · ")}
          {tags}
        </>
      }
      editors={editors}
      actions={actions}
    />
  );
}
