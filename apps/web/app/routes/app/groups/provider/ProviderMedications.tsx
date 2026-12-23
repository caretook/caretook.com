import type { MedicationRow } from "~/lib/medications/medications.sync";
import type { GroupTagRow } from "~/lib/tags/tags.sync";

import { providers } from "@caretook/data/i18n";
import { useMemo } from "react";
import { MedicationCard } from "~/components/medications";
import { QuickTags, useGroupRecordTags } from "~/components/tags";
import { List, Section } from "~/components/ui";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";
import { useSchedulePasses } from "~/lib/medications/medicationPasses.sync";
import { providerMedicationsQuery, toMedications } from "~/lib/medications/medications.sync";
import { ROW_CHIPS } from "~/lib/tags/tagPicker";
import { medicationSummaryLine, medicationTitle } from "@caretook/data/schema";

const NO_ROWS: MedicationRow[] = [];
const NO_TAGS: readonly GroupTagRow[] = [];

/** What this provider does for it: "Prescribes", "Fills", or "Prescribes and fills" (the words' key). */
const roleOf = (m: { prescriberId: string | null; pharmacyId: string | null }, ids: readonly string[]) => {
  const prescribes = !!m.prescriberId && ids.includes(m.prescriberId);
  const fills = !!m.pharmacyId && ids.includes(m.pharmacyId);
  return prescribes && fills ? "both" : prescribes ? "prescribes" : fills ? "fills" : null;
};

/**
 * The current medications this provider prescribes or fills, by name, live
 * (a medication added or stopped on another device shows without a
 * reload), each its `MedicationCard` opening its page: what the provider
 * does for it above the name, its dose and schedule under it, and its tags
 * (one live query for the region, never one per row). Nothing shows for a
 * provider with none.
 */
export function ProviderMedications({
  groupId,
  providerIds,
}: {
  groupId: string;
  providerIds: readonly string[];
}) {
  const t = useText(providers);
  const words = useWords();
  const query = providerMedicationsQuery(groupId, providerIds);
  const rows = useLiveQuery<MedicationRow>(query.sql, query.params, NO_ROWS);
  const medications = useMemo(() => toMedications(rows), [rows]);
  const passes = useSchedulePasses(groupId);
  const tags = useGroupRecordTags(groupId, "medication");
  if (medications.length === 0) return null;

  return (
    <Section title={t("medications.title")} id="medications" data-provider-medications="">
      <List>
        {medications.map((m) => {
          const role = roleOf(m, providerIds);
          return (
            <MedicationCard
              key={m.id}
              medication={m}
              groupId={groupId}
              label={<span data-medication-role>{role && t(`medications.${role}`)}</span>}
              data-medication-id={m.id}
            >
              <p className="text-muted text-sm" data-medication-summary>
                {keepUnits(medicationSummaryLine(m, passes, words))}
              </p>
              <QuickTags
                target="medication"
                recordId={m.id}
                label={medicationTitle(m)}
                createdBy={m.createdBy}
                max={ROW_CHIPS}
                tags={tags.get(m.id) ?? NO_TAGS}
                readOnly
                className="mt-1"
              />
            </MedicationCard>
          );
        })}
      </List>
    </Section>
  );
}
