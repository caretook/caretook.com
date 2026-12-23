import type { ReactNode } from "react";
import type { LocalProvider, ProviderRow } from "~/lib/providers/providers.sync";

import { labelWords, providerParts, providerShell } from "@caretook/data/i18n";
import { providerType } from "@caretook/data/labels/providers";
import { RecordLink } from "~/components/links";
import { PROVIDER_TYPE_ICONS, ProviderTypeIcon } from "~/components/providers";
import { Badge, DetailHeader, STATUS_TONE } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";
import { placesOfQuery, toProviders } from "~/lib/providers/providers.sync";

const NO_ROWS: ProviderRow[] = [];

/**
 * The provider's header (`DetailHeader`): its type's icon (Primary its
 * star), its name with a Past badge, and its type and specialty with each of its places (a link) under them.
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
          {[labelWords({ providerType }, provider.type, words), provider.specialty]
            .filter(Boolean)
            .join(" · ")}
          <PlaceLinks groupId={provider.groupId} providerId={provider.id} />
          {tags}
        </>
      }
      editors={editors}
      actions={actions}
    />
  );
}

/** The live places they work at, A to Z, each on its own line: a `RecordLink` to its page. */
function PlaceLinks({ groupId, providerId }: { groupId: string; providerId: string }) {
  const query = placesOfQuery(groupId, providerId);
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, NO_ROWS);
  return toProviders(rows).map((place) => (
    <div key={place.id} className="mt-1">
      <RecordLink
        to={appUrls.provider(groupId, place.id)}
        icon={PROVIDER_TYPE_ICONS[place.type]}
        data-place-link=""
      >
        {place.name}
      </RecordLink>
    </div>
  ));
}
