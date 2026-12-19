import type { ProviderRow } from "~/lib/providers/providers.sync";

import { providers } from "@caretook/data/i18n";
import { useMemo } from "react";
import { ProviderCard } from "~/components/providers";
import { useGroupRecordTags } from "~/components/tags";
import { List, Section } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { practiceProvidersQuery, toProviders } from "~/lib/providers/providers.sync";
import { useLiveQuery } from "~/lib/sync";

const NO_ROWS: ProviderRow[] = [];

/**
 * The providers who name this one as their practice, in the directory's
 * order, live (one added on another device shows without a reload), each its
 * condensed `ProviderCard` opening its page, with its tags (one live query
 * for the region, never one per row). Nothing shows for a provider nobody
 * names.
 */
export function ProviderColleagues({ groupId, providerId }: { groupId: string; providerId: string }) {
  const t = useText(providers);
  const query = practiceProvidersQuery(groupId, providerId);
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, NO_ROWS);
  const colleagues = useMemo(() => toProviders(rows), [rows]);
  const tags = useGroupRecordTags(groupId, "provider");
  if (colleagues.length === 0) return null;

  return (
    <Section title={t("title")} id="providers" data-provider-colleagues="">
      <List>
        {colleagues.map((p) => (
          <ProviderCard key={p.id} provider={p} look="condensed" tags={tags.get(p.id)} />
        ))}
      </List>
    </Section>
  );
}
