import type { Route } from "./+types/route";
import type { CreateResult } from "~/lib/core/api";
import type { ProviderRow } from "~/lib/providers/providers.sync";

import { setup } from "@caretook/data/i18n";
import { isPracticeType } from "@caretook/data/schema";
import { useCallback, useId, useMemo, useState } from "react";
import { ProviderForm, ProviderListItem } from "~/components/providers";
import { useGroupRecordTags } from "~/components/tags";
import { Card, List, TITLE_SUB } from "~/components/ui";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { saveHeldTags } from "~/lib/tags/saveHeldTags";
import { useText } from "~/lib/i18n/useText";
import { issuesForRows, providerFromForm } from "~/lib/providers/providerFormData";
import { createProvider, providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { useLiveQuery } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";

// Shared by web + native. The setup flow's providers step: the provider form
// on the page, posting here, written on the device as the directory's add
// sheet writes it (offline too), then a fresh form; above it, what's added,
// live, as the directory lists it (with each one's tags).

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
  const practices = useMemo(() => providers.filter((p) => isPracticeType(p.type)), [providers]);
  const practiceNames = useMemo(() => new Map(providers.map((p) => [p.id, p.name])), [providers]);
  const recordTags = useGroupRecordTags(groupId, "provider");
  // Each save starts a new, empty form.
  const [formKey, setFormKey] = useState(0);
  const added = useCallback(() => setFormKey((k) => k + 1), []);
  const addedId = useId();
  return (
    <>
      {providers.length > 0 && (
        <section aria-labelledby={addedId} className="space-y-2" data-setup-added="">
          <h2 id={addedId} className={TITLE_SUB}>
            {t("added.title")}
          </h2>
          <List label={t("added.providers")}>
            {providers.map((p) => (
              <ProviderListItem
                key={p.id}
                provider={p}
                practiceName={p.practiceId ? (practiceNames.get(p.practiceId) ?? null) : null}
                tags={recordTags.get(p.id)}
                condensed
              />
            ))}
          </List>
        </section>
      )}
      <Card title={t("add.provider")}>
        {/* Starts on Practice, so clinicians added next have theirs to pick (B-2630). */}
        <ProviderForm key={formKey} initialType="practice" practices={practices} onDone={added} />
      </Card>
    </>
  );
}
