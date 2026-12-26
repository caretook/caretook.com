import type { Route } from "./+types/route";
import type { CreateResult } from "~/lib/core/api";
import type { ProviderRow } from "~/lib/providers/providers.sync";

import { setup } from "@caretook/data/i18n";
import { useCallback, useMemo, useState } from "react";
import { ProviderForm, ProviderListItem } from "~/components/providers";
import { useGroupRecordTags } from "~/components/tags";
import { Card } from "~/components/ui";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { saveHeldTags } from "~/lib/tags/saveHeldTags";
import { useText } from "~/lib/i18n/useText";
import { issuesForRows, providerFromForm } from "~/lib/providers/providerFormData";
import { placeNameMap, placeNames } from "~/lib/providers/providerPlaces";
import { createProvider, providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { useLiveQuery } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { AddedList } from "../AddedList";

// Shared by web + native. The setup flow's providers step: the provider form
// on the page, posting here, written on the device as the directory's add
// sheet writes it (offline too), then a fresh form; above it, what's added,
// live, as the directory lists it (with each one's tags), past five folded (`AddedList`).

export async function clientLoader({ context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  return { rows: await readRows<ProviderRow>(db, providersQuery(group.id)) };
}

export async function clientAction({ request, context }: Route.ClientActionArgs): Promise<CreateResult> {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  const form = await request.formData();
  const { input, phoneRows } = providerFromForm(form);
  const result = await createProvider(db, group.id, input);
  if (!result.ok) return { ...result, issues: issuesForRows(result.issues, phoneRows) };
  await saveHeldTags(db, group.id, "provider", [result.id], form);
  return { ok: true, id: result.id };
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function SetupProviders({ loaderData }: Route.ComponentProps) {
  const t = useText(setup);
  const { id: groupId } = useGroup();
  const query = providersQuery(groupId);
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, loaderData.rows);
  const providers = useMemo(() => toProviders(rows), [rows]);
  const names = useMemo(() => placeNameMap(providers), [providers]);
  const recordTags = useGroupRecordTags(groupId, "provider");
  // Each save starts a new, empty form.
  const [formKey, setFormKey] = useState(0);
  const added = useCallback(() => setFormKey((k) => k + 1), []);
  return (
    <>
      <AddedList label={t("added.providers")} items={providers}>
        {(p) => (
          <ProviderListItem
            key={p.id}
            provider={p}
            places={placeNames(p, names)}
            tags={recordTags.get(p.id)}
            condensed
          />
        )}
      </AddedList>
      <Card title={t("add.provider")}>
        {/* Starts on Person, as everywhere: a name is enough, and most of who helps is a person. */}
        <ProviderForm key={formKey} providers={providers} onDone={added} setup />
      </Card>
    </>
  );
}
