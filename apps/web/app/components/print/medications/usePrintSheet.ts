import type { PrintRecipient } from "./printSheet";
import type { PassRow } from "~/lib/medications/medicationPasses.sync";
import type { MedicationRow, RecipientRow } from "~/lib/medications/medications.sync";
import type { ProviderRow } from "~/lib/providers/providers.sync";

import { useMemo, useState } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";
import { useSchedulePasses } from "~/lib/medications/medicationPasses.sync";
import { medicationsQuery, recipientQuery, toMedications } from "~/lib/medications/medications.sync";
import { providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { printSheet } from "./printSheet";

/** The sheet, live from the device: other members' changes show before it's printed. */
export function usePrintSheet(
  groupId: string,
  initial: {
    medicationRows: MedicationRow[];
    providerRows: ProviderRow[];
    recipientRows: RecipientRow[];
    passRows: PassRow[];
  },
) {
  const group = useGroup();
  const words = useWords();
  // The day printed is the day the page opened.
  const [now] = useState(() => new Date());

  const meds = medicationsQuery(groupId);
  const medicationRows = useLiveQuery<MedicationRow>(meds.sql, meds.params, initial.medicationRows);
  const provs = providersQuery(groupId, { includeDeleted: true });
  const providerRows = useLiveQuery<ProviderRow>(provs.sql, provs.params, initial.providerRows);
  const rec = recipientQuery(groupId);
  const recipientRows = useLiveQuery<RecipientRow>(rec.sql, rec.params, initial.recipientRows);
  const passes = useSchedulePasses(groupId, initial.passRows);

  return useMemo(() => {
    const row = recipientRows[0];
    const recipient: PrintRecipient | null = row
      ? {
          name: row.name ?? "",
          preferredName: row.preferred_name,
          dateOfBirth: row.date_of_birth,
          timeZone: row.time_zone,
        }
      : null;
    return printSheet({
      recipient,
      groupName: group.name,
      medications: toMedications(medicationRows),
      providers: toProviders(providerRows),
      passes,
      now,
      words,
    });
  }, [recipientRows, medicationRows, providerRows, passes, group.name, now, words]);
}
