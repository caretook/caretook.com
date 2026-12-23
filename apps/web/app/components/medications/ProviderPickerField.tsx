import type { ProviderRole } from "~/lib/medications/medicationProviders";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { medications } from "@caretook/data/i18n";
import { ProviderPickerField as Picker } from "~/components/providers";
import { useText } from "~/lib/i18n/useText";
import { fitsRole } from "~/lib/medications/medicationProviders";
import { FIELD } from "~/lib/medications/medicationFormData";

const ROLES = {
  prescriber: {
    name: FIELD.prescriberId,
    newName: FIELD.newPrescriber,
    noun: "prescriber" as const,
    fits: (type: string) => fitsRole("prescriber", type),
  },
  pharmacy: {
    name: FIELD.pharmacyId,
    newName: FIELD.newPharmacy,
    noun: "pharmacy" as const,
    fits: (type: string) => fitsRole("pharmacy", type),
  },
} satisfies Record<ProviderRole, object>;

/**
 * The prescriber or the pharmacy (the shared `ProviderPickerField`):
 * clinicians and practices prescribe, pharmacies fill. Posts `prescriberId`
 * or `newPrescriber` (and the pharmacy's).
 */
export function ProviderPickerField({
  kind: role,
  providers,
  initialId,
  initialNew,
  error,
}: {
  /** Which one this is (not `role`, an ARIA attribute name). */
  kind: ProviderRole;
  providers: readonly LocalProvider[];
  initialId: string | null;
  /** A new contact's name to start with (a scan's), written only on Save. */
  initialNew?: string;
  error?: string;
}) {
  const t = useText(medications);
  return (
    <Picker
      pickerId={role}
      {...ROLES[role]}
      legend={t(`providers.${role}.title`)}
      chipsLabel={t(`providers.${role}.title`)}
      placeholder={t(`providers.${role}.hint`)}
      emptyText={t(`providers.${role}.none`)}
      providers={providers}
      initialId={initialId}
      initialNew={initialNew}
      error={error}
    />
  );
}
