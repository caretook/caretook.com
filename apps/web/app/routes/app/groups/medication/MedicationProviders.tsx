import type { GroupTagRow } from "~/lib/tags/tags.sync";
import type { ProviderRow } from "~/lib/providers/providers.sync";

import { Plus } from "lucide-react";
import { useMemo } from "react";
import { medicationPrint } from "@caretook/data/i18n";
import { ContactActions, ProviderCard } from "~/components/providers";
import { useGroupRecordTags } from "~/components/tags";
import { EmptyState, List, Section } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { quickActions } from "~/lib/providers/contactActions";
import { medicationSheetStateAt } from "~/lib/medications/medicationSheets";
import { useLiveQuery } from "~/lib/sync";
import { providerQuery, toProvider } from "~/lib/providers/providers.sync";

const NO_ROWS: ProviderRow[] = [];
const NO_TAGS: GroupTagRow[] = [];

/**
 * One of the medication's providers: the shared `ProviderCard` (condensed)
 * under its label, its name linking to its page, its badges and tags, and
 * all its quick contact actions. A provider deleted since is greyed
 * "Removed provider", with no link or actions. Live: edits on another device show
 * at once.
 */
function ProviderRowItem({
  groupId,
  providerId,
  kind,
  label,
  loaded,
  tags,
}: {
  groupId: string;
  providerId: string;
  /** Which of the two it is: the page's machine name for it (`data-medication-provider`). */
  kind: "prescriber" | "pharmacy";
  label: string;
  /** The loader's rows for this provider (stable), or none. */
  loaded: ProviderRow[];
  tags: readonly GroupTagRow[];
}) {
  const query = providerQuery(providerId);
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, loaded);
  const provider = rows[0] ? toProvider(rows[0]) : null;
  if (!provider || provider.groupId !== groupId) return null;
  return (
    <ProviderCard
      provider={provider}
      look="condensed"
      label={label}
      removed={!!provider.deletedAt}
      actions={<ContactActions actions={quickActions(provider)} />}
      tags={tags}
      data-medication-provider={kind}
    />
  );
}

/**
 * The prescriber and the pharmacy, when they're set. With neither, writers
 * get Add, which opens the edit sheet at them and comes back here.
 */
export function MedicationProviders({
  groupId,
  prescriberId,
  pharmacyId,
  initialRows,
  medicationId,
  canWrite,
}: {
  groupId: string;
  prescriberId: string | null;
  pharmacyId: string | null;
  /** The loader's provider rows (a stable array), for the first render. */
  initialRows: ProviderRow[];
  medicationId: string;
  canWrite: boolean;
}) {
  // Stable per provider: the loader's row when it has this provider, else a constant.
  const [prescriberRows, pharmacyRows] = useMemo(
    () =>
      [prescriberId, pharmacyId].map((id) => {
        const row = initialRows.find((r) => r.id === id);
        return row ? [row] : NO_ROWS;
      }),
    [initialRows, prescriberId, pharmacyId],
  );
  // One live query for both rows' tags, never one per row.
  const tagsOf = useGroupRecordTags(groupId, "provider");
  const t = useText(medicationPrint);
  return (
    <Section title={t("page.providers.title")} id="providers">
      {!prescriberId && !pharmacyId ? (
        <EmptyState
          action={
            canWrite
              ? {
                  label: t("page.add"),
                  name: t("page.providers.add"),
                  icon: Plus,
                  to: appUrls.editMedication(groupId, medicationId, "list"),
                  state: medicationSheetStateAt("providers"),
                }
              : undefined
          }
        >
          {t("page.providers.none")}
        </EmptyState>
      ) : (
        <List>
          {prescriberId && (
            <ProviderRowItem
              groupId={groupId}
              providerId={prescriberId}
              kind="prescriber"
              label={t("page.providers.prescriber")}
              loaded={prescriberRows ?? NO_ROWS}
              tags={tagsOf.get(prescriberId) ?? NO_TAGS}
            />
          )}
          {pharmacyId && (
            <ProviderRowItem
              groupId={groupId}
              providerId={pharmacyId}
              kind="pharmacy"
              label={t("page.providers.pharmacy")}
              loaded={pharmacyRows ?? NO_ROWS}
              tags={tagsOf.get(pharmacyId) ?? NO_TAGS}
            />
          )}
        </List>
      )}
    </Section>
  );
}
